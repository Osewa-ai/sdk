import { OsewaError } from "./errors.ts";
import { Http } from "./http.ts";
import { PORTAL_REALTIME, Realtime, realClock, type Clock, type RealtimePaths, type WebSocketFactory } from "./realtime.ts";
import { defaultSessionStorage, identityExchangeStrategy, SessionManager, storageGrantCache } from "./session.ts";
import { createStore, Emitter, type ReadableStore } from "./store.ts";
import { Thread, type ThreadState } from "./thread.ts";
import type {
  ConnectionState,
  Conversation,
  Customer,
  FetchLike,
  ListConversationsInput,
  Message,
  Page,
  SessionGrant,
  SessionCacheOptions,
  SessionStrategy,
  StartConversationInput,
  UnreadSummary,
} from "./types.ts";
import {
  conversationStatus,
  senderType,
  toConversation,
  toMessage,
  viewForStatus,
  type WireAttachment,
  type WireEvent,
  type WireMessage,
  type WirePagination,
  type WireTicket,
} from "./wire.ts";

export interface OsewaMessagingOptions {
  baseUrl: string;
  getIdentityToken?: () => Promise<string> | string;
  locale?: string;
  session?: SessionStrategy;
  sessionTtlSeconds?: number;
  sessionCache?: SessionCacheOptions;
  fetch?: FetchLike;
  WebSocket?: new (url: string) => WebSocket;
  createSocket?: WebSocketFactory;
  clock?: Clock;
  random?: () => number;
  newId?: () => string;
  idleTimeoutMs?: number;
  maxBackoffMs?: number;
  realtime?: RealtimePaths;
}

export interface ConversationsState {
  items: Conversation[];
  loading: boolean;
  loaded: boolean;
  nextPageToken?: string;
  error?: Error;
}

export interface OsewaEvents extends Record<string, unknown> {
  message: Message;
  conversationUpdated: Conversation;
  connectionState: ConnectionState;
  resync: undefined;
  sessionChanged: Customer | null;
}

export interface StartedConversation {
  conversation: Conversation;
  message: Message;
}

export interface OsewaMessaging {
  readonly locale: string | undefined;
  readonly connection: ReadableStore<ConnectionState>;
  readonly customer: ReadableStore<Customer | null>;
  readonly conversations: ReadableStore<ConversationsState>;
  readonly unread: ReadableStore<UnreadSummary>;
  connect(): Promise<void>;
  refreshUnread(): Promise<UnreadSummary>;
  markRead(conversationId: string, messageId?: string): Promise<void>;
  listConversations(input?: ListConversationsInput): Promise<Page<Conversation>>;
  refreshConversations(input?: ListConversationsInput): Promise<void>;
  loadMoreConversations(): Promise<void>;
  getConversation(id: string): Promise<Conversation>;
  startConversation(input: StartConversationInput): Promise<StartedConversation>;
  closeConversation(id: string): Promise<Conversation>;
  reopenConversation(id: string): Promise<Conversation>;
  thread(conversationId: string): Thread;
  adoptSession(grant: SessionGrant): void;
  currentSessionToken(): string | null;
  conversationIdForThread(threadId: string): Promise<string | undefined>;
  isProtectedMedia(url: string): boolean;
  fetchMedia(url: string): Promise<Blob>;
  threadState(conversationId: string): ReadableStore<ThreadState>;
  on<K extends keyof OsewaEvents>(event: K, handler: (payload: OsewaEvents[K]) => void): () => void;
  shutdown(): void;
}

const DEFAULT_SESSION_TTL_SECONDS = 3600;
const DEFAULT_IDLE_TIMEOUT_MS = 75_000;
const DEFAULT_MAX_BACKOFF_MS = 30_000;
const CONVERSATION_PAGE_SIZE = 20;

export function createOsewaMessaging(options: OsewaMessagingOptions): OsewaMessaging {
  return new Client(options);
}

class Client implements OsewaMessaging {
  readonly connection = createStore<ConnectionState>("idle");
  readonly customer = createStore<Customer | null>(null);
  readonly conversations = createStore<ConversationsState>({ items: [], loading: false, loaded: false });
  readonly unread = createStore<UnreadSummary>({ total: 0, conversations: 0 });
  readonly locale: string | undefined;

  private readonly baseUrl: string;
  private readonly fetch: FetchLike;
  private readonly clock: Clock;
  private readonly newId: () => string;
  private readonly session: SessionManager;
  private readonly http: Http;
  private readonly realtime: Realtime;
  private readonly emitter = new Emitter<OsewaEvents>();
  private readonly threads = new Map<string, Thread>();
  private readonly threadIds = new Map<string, string>();
  private readonly ticketByThread = new Map<string, string>();
  private readonly threadIdLookups = new Map<string, Promise<string>>();
  private listInput: ListConversationsInput = {};
  private connecting: Promise<void> | null = null;
  private closed = false;
  private readonly detachOnline: () => void;

  constructor(opts: OsewaMessagingOptions) {
    if (!opts.baseUrl) throw new OsewaError("invalid_argument", "baseUrl is required");
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.locale = opts.locale?.trim() || undefined;
    const f = opts.fetch ?? globalThis.fetch;
    if (!f) throw new OsewaError("invalid_argument", "no fetch implementation available");
    this.fetch = f.bind(globalThis);
    this.clock = opts.clock ?? realClock;
    this.newId = opts.newId ?? defaultId;

    const strategy =
      opts.session ??
      (opts.getIdentityToken
        ? identityExchangeStrategy({
            baseUrl: this.baseUrl,
            getIdentityToken: opts.getIdentityToken,
            sessionTtlSeconds: opts.sessionTtlSeconds ?? DEFAULT_SESSION_TTL_SECONDS,
            fetch: this.fetch,
            now: () => this.clock.now(),
          })
        : null);
    if (!strategy) throw new OsewaError("invalid_argument", "pass getIdentityToken or a session strategy");

    this.session = new SessionManager(
      strategy,
      () => this.clock.now(),
      (c) => {
        this.customer.setState(c);
        this.emitter.emit("sessionChanged", c);
      },
      this.grantCache(opts.sessionCache),
    );
    this.http = new Http({ baseUrl: this.baseUrl, fetch: this.fetch, session: this.session });

    const WS = opts.WebSocket ?? (globalThis.WebSocket as (new (url: string) => WebSocket) | undefined);
    const createSocket: WebSocketFactory =
      opts.createSocket ??
      ((url) => {
        if (!WS) throw new OsewaError("invalid_argument", "no WebSocket implementation available");
        return new WS(url) as unknown as ReturnType<WebSocketFactory>;
      });

    this.realtime = new Realtime({
      baseUrl: this.baseUrl,
      paths: opts.realtime ?? PORTAL_REALTIME,
      http: this.http,
      createSocket,
      clock: this.clock,
      random: opts.random ?? Math.random,
      idleTimeoutMs: opts.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
      maxBackoffMs: opts.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS,
      onEvent: (ev) => this.handleEvent(ev),
      onState: (s) => {
        this.connection.setState(s);
        this.emitter.emit("connectionState", s);
      },
      onReconnected: () => void this.resync(),
    });

    this.detachOnline = attachOnlineListeners(
      () => this.realtime.reconnectNow(),
      () => {
        if (this.connection.getState() !== "idle") this.connection.setState("offline");
      },
    );
  }

  private grantCache(cache: SessionCacheOptions | undefined) {
    if (!cache) return null;
    if (!cache.userKey) throw new OsewaError("invalid_argument", "sessionCache.userKey is required");
    const storage = cache.storage === undefined ? defaultSessionStorage() : cache.storage;
    return storage ? storageGrantCache(storage, this.baseUrl, cache.userKey) : null;
  }

  connect(): Promise<void> {
    if (this.closed) return Promise.reject(new OsewaError("shutdown", "client was shut down"));
    if (this.connecting) return this.connecting;
    this.connecting = this.session.token().then(
      () => {
        this.realtime.start();
        void this.refreshUnread().catch(() => undefined);
      },
      (err) => {
        this.connecting = null;
        throw err;
      },
    );
    return this.connecting;
  }

  async listConversations(input: ListConversationsInput = {}): Promise<Page<Conversation>> {
    const res = await this.http.get<{ tickets?: WireTicket[]; pagination?: WirePagination }>("/v1/portal/tickets", {
      pageSize: input.pageSize ?? CONVERSATION_PAGE_SIZE,
      pageToken: input.pageToken,
      view: viewForStatus(input.status),
      query: input.query,
    });
    for (const t of res.tickets ?? []) {
      if (t.id && t.conversationId) this.rememberThread(t.id, t.conversationId);
    }
    const page: Page<Conversation> = {
      items: (res.tickets ?? []).map((t) => toConversation(this.baseUrl, t)),
      totalCount: Number(res.pagination?.totalCount ?? 0),
    };
    if (res.pagination?.nextPageToken) page.nextPageToken = res.pagination.nextPageToken;
    return page;
  }

  async refreshConversations(input?: ListConversationsInput): Promise<void> {
    if (input) this.listInput = { ...input, pageToken: undefined };
    this.conversations.setState((s) => ({ ...s, loading: true }));
    try {
      const page = await this.listConversations(this.listInput);
      this.conversations.setState(() => {
        const next: ConversationsState = { items: page.items, loading: false, loaded: true };
        if (page.nextPageToken) next.nextPageToken = page.nextPageToken;
        return next;
      });
    } catch (err) {
      this.conversations.setState((s) => ({ ...s, loading: false, error: err as Error }));
      throw err;
    }
  }

  async loadMoreConversations(): Promise<void> {
    const s = this.conversations.getState();
    if (!s.nextPageToken || s.loading) return;
    this.conversations.setState((st) => ({ ...st, loading: true }));
    try {
      const page = await this.listConversations({ ...this.listInput, pageToken: s.nextPageToken });
      this.conversations.setState((st) => {
        const known = new Set(st.items.map((c) => c.id));
        const next: ConversationsState = {
          items: [...st.items, ...page.items.filter((c) => !known.has(c.id))],
          loading: false,
          loaded: true,
        };
        if (page.nextPageToken) next.nextPageToken = page.nextPageToken;
        return next;
      });
    } catch (err) {
      this.conversations.setState((st) => ({ ...st, loading: false, error: err as Error }));
      throw err;
    }
  }

  async getConversation(id: string): Promise<Conversation> {
    const res = await this.http.get<{ ticket?: WireTicket }>(`/v1/portal/tickets/${encodeURIComponent(id)}`);
    const c = toConversation(this.baseUrl, res.ticket ?? {});
    this.upsertConversation(c);
    return c;
  }

  async startConversation(input: StartConversationInput): Promise<StartedConversation> {
    const clientMessageId = input.clientMessageId ?? this.newId();
    let attachmentIds: string[] = [];
    if (input.attachments && input.attachments.length > 0) {
      const form = new FormData();
      input.attachments.forEach((f, i) => form.append("files", f, attachmentName(f, i)));
      const uploaded = await this.http.upload<WireAttachment[]>("/v1/portal/attachments", form);
      attachmentIds = (Array.isArray(uploaded) ? uploaded : []).map((a) => a.id ?? "").filter(Boolean);
    }
    const res = await this.http.post<{ ticket?: WireTicket; message?: WireMessage; conversationId?: string }>(
      "/v1/portal/tickets",
      {
        subject: input.subject,
        description: input.description ?? "",
        message: input.body,
        attachment_ids: attachmentIds,
        client_message_id: clientMessageId,
        context: input.context ?? {},
      },
    );
    const conversation = toConversation(this.baseUrl, res.ticket ?? {});
    if (res.conversationId) this.rememberThread(conversation.id, res.conversationId);
    const message = toMessage(this.baseUrl, conversation.id, { clientMessageId, ...res.message });
    this.upsertConversation(conversation);
    this.thread(conversation.id).seed([message]);
    return { conversation, message };
  }

  async refreshUnread(): Promise<UnreadSummary> {
    const res = await this.http.get<{ totalUnread?: number; conversationsWithUnread?: number }>(
      "/v1/portal/unread-count",
    );
    const summary = { total: res.totalUnread ?? 0, conversations: res.conversationsWithUnread ?? 0 };
    this.unread.setState(summary);
    return summary;
  }

  async markRead(conversationId: string, messageId?: string): Promise<void> {
    const threadId = await this.resolveThreadId(conversationId);
    const res = await this.http.post<{ totalUnread?: number }>(
      `/v1/portal/conversations/${encodeURIComponent(threadId)}:markRead`,
      messageId ? { message_id: messageId } : {},
    );
    this.clearConversationUnread(conversationId, res.totalUnread);
  }

  private clearConversationUnread(conversationId: string, serverTotal?: number): void {
    const current = this.conversations.getState().items.find((c) => c.id === conversationId);
    const had = current?.unreadCount ?? 0;
    if (current && had > 0) this.upsertConversation({ ...current, unreadCount: 0 }, false);
    this.unread.setState((u) => ({
      total: serverTotal ?? Math.max(0, u.total - had),
      conversations: Math.max(0, u.conversations - (had > 0 ? 1 : 0)),
    }));
  }

  private noteAgentRead(conversationId: string, lastReadAt: string | undefined): void {
    const at = lastReadAt ? Date.parse(lastReadAt) : NaN;
    if (Number.isNaN(at)) return;
    const current = this.conversations.getState().items.find((c) => c.id === conversationId);
    if (!current || (current.agentLastReadAt && current.agentLastReadAt.getTime() >= at)) return;
    this.upsertConversation({ ...current, agentLastReadAt: new Date(at) });
  }

  private bumpUnread(conversationId: string): void {
    const current = this.conversations.getState().items.find((c) => c.id === conversationId);
    const had = current?.unreadCount ?? 0;
    if (current) this.upsertConversation({ ...current, unreadCount: had + 1 }, false);
    this.unread.setState((u) => ({ total: u.total + 1, conversations: u.conversations + (had === 0 ? 1 : 0) }));
  }

  closeConversation(id: string): Promise<Conversation> {
    return this.updateStatus(id, "CUSTOMER_TICKET_ACTION_SOLVE");
  }

  reopenConversation(id: string): Promise<Conversation> {
    return this.updateStatus(id, "CUSTOMER_TICKET_ACTION_REOPEN");
  }

  private async updateStatus(id: string, action: string): Promise<Conversation> {
    const res = await this.http.post<{ ticket?: WireTicket }>(`/v1/portal/tickets/${encodeURIComponent(id)}/status`, {
      action,
    });
    const c = toConversation(this.baseUrl, res.ticket ?? { id });
    this.upsertConversation(c);
    return c;
  }

  thread(conversationId: string): Thread {
    let t = this.threads.get(conversationId);
    if (!t) {
      t = new Thread(conversationId, {
        baseUrl: this.baseUrl,
        http: this.http,
        clock: this.clock,
        newId: this.newId,
        resolveThreadId: (id) => this.resolveThreadId(id),
        onSent: (m) => {
          this.noteActivity(m);
          this.clearConversationUnread(m.conversationId);
        },
        customerName: () => this.customer.getState()?.name ?? "",
        markRead: (id, messageId) => this.markRead(id, messageId),
      });
      this.threads.set(conversationId, t);
    }
    return t;
  }

  threadState(conversationId: string): ReadableStore<ThreadState> {
    return this.thread(conversationId).state;
  }

  adoptSession(grant: SessionGrant): void {
    if (this.closed) return;
    this.session.adopt(grant);
    this.realtime.reconnectNow();
  }

  currentSessionToken(): string | null {
    return this.session.current()?.token ?? null;
  }

  async conversationIdForThread(threadId: string): Promise<string | undefined> {
    const known = this.ticketByThread.get(threadId);
    if (known) return known;
    await this.listConversations({ status: "any", pageSize: 50 });
    return this.ticketByThread.get(threadId);
  }

  isProtectedMedia(url: string): boolean {
    return url.startsWith(`${this.baseUrl}/`);
  }

  fetchMedia(url: string): Promise<Blob> {
    if (!this.isProtectedMedia(url)) {
      return Promise.reject(new OsewaError("invalid_argument", "only Osewa media URLs need fetchMedia"));
    }
    return this.http.blob(url);
  }

  on<K extends keyof OsewaEvents>(event: K, handler: (payload: OsewaEvents[K]) => void): () => void {
    return this.emitter.on(event, handler);
  }

  shutdown(): void {
    if (this.closed) return;
    this.closed = true;
    this.realtime.stop();
    this.detachOnline();
    for (const t of this.threads.values()) t.dispose();
    this.threads.clear();
    this.session.close();
    this.emitter.clear();
  }

  private resolveThreadId(conversationId: string): Promise<string> {
    const known = this.threadIds.get(conversationId);
    if (known) return Promise.resolve(known);
    let p = this.threadIdLookups.get(conversationId);
    if (!p) {
      p = this.http
        .get<{ conversations?: { id?: string }[] }>(
          `/v1/portal/tickets/${encodeURIComponent(conversationId)}/conversations`,
          { pageSize: 1 },
        )
        .then((res) => {
          const id = res.conversations?.[0]?.id;
          if (!id) throw new OsewaError("not_found", "conversation has no message thread yet");
          this.rememberThread(conversationId, id);
          return id;
        })
        .finally(() => this.threadIdLookups.delete(conversationId));
      this.threadIdLookups.set(conversationId, p);
    }
    return p;
  }

  private rememberThread(conversationId: string, threadId: string): void {
    if (!this.threadIds.has(conversationId)) this.threadIds.set(conversationId, threadId);
    this.ticketByThread.set(threadId, conversationId);
  }

  private handleEvent(ev: WireEvent): void {
    const threadId = ev.conversationId ?? ev.messageEvent?.conversationId ?? ev.typingEvent?.conversationId ?? "";
    const conversationId = ev.ticketId || (threadId ? this.ticketByThread.get(threadId) : undefined) || "";
    if (ev.ticketId && threadId) this.rememberThread(ev.ticketId, threadId);

    switch (ev.event) {
      case "message.new":
      case "conversation.new": {
        if (!conversationId || !ev.messageEvent) return;
        const message = toMessage(this.baseUrl, conversationId, ev.messageEvent as WireMessage);
        const known = this.thread(conversationId).has(message);
        this.thread(conversationId).receive(message);
        this.noteActivity(message, ev.event === "conversation.new");
        if (!known) {
          if (message.senderType === "customer") this.clearConversationUnread(conversationId);
          else this.bumpUnread(conversationId);
        }
        this.emitter.emit("message", message);
        return;
      }
      case "ticket.updated": {
        const t = ev.ticketEvent;
        const id = t?.id || conversationId;
        if (!id) return;
        const current = this.conversations.getState().items.find((c) => c.id === id);
        if (!current) {
          void this.refreshConversations().catch(() => undefined);
          return;
        }
        const next: Conversation = {
          ...current,
          subject: t?.subject || current.subject,
          rawStatus: t?.status || current.rawStatus,
          status: t?.status ? conversationStatus(t.status) : current.status,
        };
        this.upsertConversation(next);
        return;
      }
      case "conversation.read": {
        if (!conversationId) return;
        if (ev.conversationReadEvent?.readerType === "agent") {
          this.noteAgentRead(conversationId, ev.conversationReadEvent.lastReadAt);
          return;
        }
        if (ev.conversationReadEvent?.readerType !== "customer") return;
        this.clearConversationUnread(conversationId);
        void this.refreshUnread().catch(() => undefined);
        return;
      }
      case "typing.start":
      case "typing.stop": {
        const te = ev.typingEvent;
        if (!conversationId || !te) return;
        this.thread(conversationId).typingEvent(
          ev.event === "typing.start",
          senderType(te.senderType),
          te.senderName ?? "",
          te.ttlSeconds ?? 0,
        );
        return;
      }
      default:
        return;
    }
  }

  private noteActivity(message: Message, isNew = false): void {
    const items = this.conversations.getState().items;
    const current = items.find((c) => c.id === message.conversationId);
    if (!current) {
      if (isNew || this.conversations.getState().loaded) void this.refreshConversations().catch(() => undefined);
      return;
    }
    this.upsertConversation({
      ...current,
      lastMessage: { body: message.body, senderName: message.senderName, at: message.createdAt },
      lastActivityAt: message.createdAt,
    });
  }

  private upsertConversation(c: Conversation, emit = true): void {
    this.conversations.setState((s) => {
      const rest = s.items.filter((x) => x.id !== c.id);
      const items = [c, ...rest].sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
      return { ...s, items };
    });
    if (emit) this.emitter.emit("conversationUpdated", c);
  }

  private async resync(): Promise<void> {
    this.emitter.emit("resync", undefined);
    const tasks: Promise<unknown>[] = [...this.threads.values()].map((t) => t.resync().catch(() => undefined));
    if (this.conversations.getState().loaded) tasks.push(this.refreshConversations().catch(() => undefined));
    tasks.push(this.refreshUnread().catch(() => undefined));
    await Promise.all(tasks);
  }
}

function defaultId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function attachmentName(b: Blob, i: number): string {
  const named = (b as Blob & { name?: unknown }).name;
  return typeof named === "string" && named ? named : `attachment-${i + 1}`;
}

function attachOnlineListeners(onOnline: () => void, onOffline: () => void): () => void {
  const target = globalThis as unknown as {
    addEventListener?: (t: string, l: () => void) => void;
    removeEventListener?: (t: string, l: () => void) => void;
  };
  if (typeof target.addEventListener !== "function" || typeof target.removeEventListener !== "function") {
    return () => undefined;
  }
  target.addEventListener("online", onOnline);
  target.addEventListener("offline", onOffline);
  return () => {
    target.removeEventListener?.("online", onOnline);
    target.removeEventListener?.("offline", onOffline);
  };
}
