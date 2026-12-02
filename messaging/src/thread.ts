import { OsewaError } from "./errors.ts";
import type { Http } from "./http.ts";
import type { Clock } from "./realtime.ts";
import { createStore, type ReadableStore } from "./store.ts";
import type { Attachment, Message, SendInput, SenderType, Typist } from "./types.ts";
import { toAttachment, toMessage, type WireAttachment, type WireMessage, type WirePagination } from "./wire.ts";

export interface ThreadState {
  conversationId: string;
  messages: Message[];
  typing: Typist[];
  loading: boolean;
  loaded: boolean;
  loadingEarlier: boolean;
  hasEarlier: boolean;
  error?: Error;
}

export interface ThreadDeps {
  baseUrl: string;
  http: Http;
  clock: Clock;
  newId: () => string;
  resolveThreadId: (conversationId: string) => Promise<string>;
  onSent: (message: Message) => void;
  customerName: () => string;
  markRead: (conversationId: string, messageId?: string) => Promise<void>;
}

export const PAGE_SIZE = 50;
export const MAX_CATCH_UP_PAGES = 10;
export const TYPING_THROTTLE_MS = 3000;
export const TYPING_IDLE_MS = 5000;

interface Pending {
  input: SendInput;
  clientMessageId: string;
  attachmentIds?: string[];
}

export class Thread {
  private readonly store;
  private earlierToken: string | undefined;
  private readonly pending = new Map<string, Pending>();
  private typingTimer: unknown = null;
  private lastTypingSent = 0;
  private typingIdleTimer: unknown = null;
  private loadPromise: Promise<void> | null = null;

  constructor(
    readonly conversationId: string,
    private readonly deps: ThreadDeps,
  ) {
    this.store = createStore<ThreadState>({
      conversationId,
      messages: [],
      typing: [],
      loading: false,
      loaded: false,
      loadingEarlier: false,
      hasEarlier: false,
    });
  }

  get state(): ReadableStore<ThreadState> {
    return this.store;
  }

  load(): Promise<void> {
    if (this.store.getState().loaded) return Promise.resolve();
    return this.fetchLatest();
  }

  async resync(): Promise<void> {
    if (!this.store.getState().loaded) return;
    let anchor = lastStoredId(this.store.getState().messages);
    if (!anchor) return this.fetchLatest();
    try {
      const threadId = await this.deps.resolveThreadId(this.conversationId);
      for (let page = 0; page < MAX_CATCH_UP_PAGES && anchor; page++) {
        const res = await this.deps.http.get<{ messages?: WireMessage[]; pagination?: WirePagination }>(
          `/v1/portal/conversations/${encodeURIComponent(threadId)}/messages`,
          { pageSize: PAGE_SIZE, afterMessageId: anchor },
        );
        const fetched = (res.messages ?? []).map((m) => toMessage(this.deps.baseUrl, this.conversationId, m));
        if (fetched.length > 0) {
          this.store.setState((s) => ({ ...s, messages: mergeMessages(s.messages, fetched) }));
        }
        anchor = res.pagination?.nextPageToken || "";
      }
    } catch (err) {
      if (err instanceof OsewaError && err.code === "not_found") return this.fetchLatest();
      throw err;
    }
  }

  markRead(messageId?: string): Promise<void> {
    const id = messageId ?? lastStoredId(this.store.getState().messages);
    return this.deps.markRead(this.conversationId, id || undefined);
  }

  private fetchLatest(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    this.store.setState((s) => ({ ...s, loading: true }));
    const p = (async () => {
      try {
        const threadId = await this.deps.resolveThreadId(this.conversationId);
        const res = await this.deps.http.get<{ messages?: WireMessage[]; pagination?: WirePagination }>(
          `/v1/portal/conversations/${encodeURIComponent(threadId)}/messages`,
          { pageSize: PAGE_SIZE },
        );
        const fetched = (res.messages ?? []).map((m) => toMessage(this.deps.baseUrl, this.conversationId, m));
        if (!this.store.getState().loaded) this.earlierToken = res.pagination?.nextPageToken || undefined;
        this.store.setState((s) => {
          const next: ThreadState = {
            ...s,
            messages: mergeMessages(s.messages, fetched),
            loading: false,
            loaded: true,
            hasEarlier: s.loaded ? s.hasEarlier : Boolean(this.earlierToken),
          };
          delete next.error;
          return next;
        });
      } catch (err) {
        this.store.setState((s) => ({ ...s, loading: false, error: asError(err) }));
        throw err;
      } finally {
        this.loadPromise = null;
      }
    })();
    this.loadPromise = p;
    return p;
  }

  async loadEarlier(): Promise<void> {
    const s = this.store.getState();
    if (!this.earlierToken || s.loadingEarlier) return;
    this.store.setState((st) => ({ ...st, loadingEarlier: true }));
    try {
      const threadId = await this.deps.resolveThreadId(this.conversationId);
      const res = await this.deps.http.get<{ messages?: WireMessage[]; pagination?: WirePagination }>(
        `/v1/portal/conversations/${encodeURIComponent(threadId)}/messages`,
        { pageSize: PAGE_SIZE, pageToken: this.earlierToken },
      );
      this.earlierToken = res.pagination?.nextPageToken || undefined;
      const older = (res.messages ?? []).map((m) => toMessage(this.deps.baseUrl, this.conversationId, m));
      this.store.setState((st) => ({
        ...st,
        messages: mergeMessages(st.messages, older),
        loadingEarlier: false,
        hasEarlier: Boolean(this.earlierToken),
      }));
    } catch (err) {
      this.store.setState((st) => ({ ...st, loadingEarlier: false, error: asError(err) }));
      throw err;
    }
  }

  has(message: Message): boolean {
    return this.store
      .getState()
      .messages.some(
        (m) =>
          (m.status === "sent" && m.id === message.id) ||
          (message.clientMessageId !== undefined && m.clientMessageId === message.clientMessageId && m.status === "sent"),
      );
  }

  receive(message: Message): void {
    if (message.senderType !== "customer") this.clearTypist(message.senderType, message.senderName);
    this.store.setState((s) => ({ ...s, messages: mergeMessages(s.messages, [message]) }));
  }

  seed(messages: Message[]): void {
    this.store.setState((s) => ({ ...s, messages: mergeMessages(s.messages, messages) }));
  }

  async send(input: SendInput): Promise<Message> {
    const clientMessageId = input.clientMessageId ?? this.deps.newId();
    const optimistic: Message = {
      id: `local:${clientMessageId}`,
      conversationId: this.conversationId,
      clientMessageId,
      senderType: "customer",
      senderName: this.deps.customerName(),
      body: input.body,
      createdAt: new Date(this.deps.clock.now()),
      attachments: (input.attachments ?? []).map((b, i) => localAttachment(b, i)),
      status: "sending",
      isAI: false,
    };
    this.pending.set(clientMessageId, { input, clientMessageId });
    this.store.setState((s) => ({ ...s, messages: mergeMessages(s.messages, [optimistic]) }));
    this.stopTyping();
    return this.deliver(clientMessageId);
  }

  retry(clientMessageId: string): Promise<Message> {
    const p = this.pending.get(clientMessageId);
    if (!p) return Promise.reject(new OsewaError("not_found", "no failed message with that clientMessageId"));
    this.patchLocal(clientMessageId, { status: "sending" });
    return this.deliver(clientMessageId);
  }

  discard(clientMessageId: string): void {
    const p = this.pending.get(clientMessageId);
    if (!p) return;
    this.pending.delete(clientMessageId);
    this.store.setState((s) => ({
      ...s,
      messages: s.messages.filter((m) => !(m.clientMessageId === clientMessageId && m.status !== "sent")),
    }));
  }

  private async deliver(clientMessageId: string): Promise<Message> {
    const p = this.pending.get(clientMessageId);
    if (!p) throw new OsewaError("not_found", "message was discarded");
    try {
      const threadId = await this.deps.resolveThreadId(this.conversationId);
      if (!p.attachmentIds && p.input.attachments && p.input.attachments.length > 0) {
        p.attachmentIds = await this.upload(threadId, p.input.attachments);
      }
      const res = await this.deps.http.post<{ message?: WireMessage }>(
        `/v1/portal/conversations/${encodeURIComponent(threadId)}/messages`,
        { body: p.input.body, attachment_ids: p.attachmentIds ?? [], client_message_id: clientMessageId },
      );
      const stored = toMessage(this.deps.baseUrl, this.conversationId, { clientMessageId, ...res.message });
      this.pending.delete(clientMessageId);
      this.store.setState((s) => ({ ...s, messages: mergeMessages(s.messages, [stored]) }));
      this.deps.onSent(stored);
      return stored;
    } catch (err) {
      const error = asError(err);
      if (this.pending.has(clientMessageId)) this.patchLocal(clientMessageId, { status: "failed", error });
      throw error;
    }
  }

  private async upload(threadId: string, files: Blob[]): Promise<string[]> {
    const form = new FormData();
    files.forEach((f, i) => form.append("files", f, fileName(f, i)));
    const res = await this.deps.http.upload<WireAttachment[]>(
      `/v1/portal/conversations/${encodeURIComponent(threadId)}/attachments`,
      form,
    );
    return (Array.isArray(res) ? res : []).map((a) => toAttachment(this.deps.baseUrl, a).id);
  }

  private patchLocal(clientMessageId: string, patch: Partial<Message>): void {
    this.store.setState((s) => ({
      ...s,
      messages: s.messages.map((m) =>
        m.clientMessageId === clientMessageId && m.status !== "sent" ? withPatch(m, patch) : m,
      ),
    }));
  }

  setTyping(active: boolean): void {
    if (!active) {
      this.stopTyping();
      return;
    }
    const now = this.deps.clock.now();
    if (now - this.lastTypingSent >= TYPING_THROTTLE_MS) {
      this.lastTypingSent = now;
      void this.postTyping("start");
    }
    if (this.typingIdleTimer !== null) this.deps.clock.clearTimeout(this.typingIdleTimer);
    this.typingIdleTimer = this.deps.clock.setTimeout(() => this.stopTyping(), TYPING_IDLE_MS);
  }

  private stopTyping(): void {
    if (this.typingIdleTimer !== null) this.deps.clock.clearTimeout(this.typingIdleTimer);
    this.typingIdleTimer = null;
    if (this.lastTypingSent === 0) return;
    this.lastTypingSent = 0;
    void this.postTyping("stop");
  }

  private async postTyping(state: "start" | "stop"): Promise<void> {
    try {
      const threadId = await this.deps.resolveThreadId(this.conversationId);
      await this.deps.http.post(`/v1/portal/conversations/${encodeURIComponent(threadId)}/typing`, { state });
    } catch {
      return;
    }
  }

  typingEvent(active: boolean, senderType: SenderType, name: string, ttlSeconds: number): void {
    if (senderType === "customer") return;
    if (!active) {
      this.clearTypist(senderType, name);
      return;
    }
    const expiresAt = this.deps.clock.now() + Math.max(1, ttlSeconds || 6) * 1000;
    this.store.setState((s) => ({
      ...s,
      typing: [...s.typing.filter((t) => !(t.senderType === senderType && t.name === name)), { senderType, name, expiresAt }],
    }));
    this.scheduleTypingPrune();
  }

  private clearTypist(senderType: SenderType, name: string): void {
    const s = this.store.getState();
    if (!s.typing.some((t) => t.senderType === senderType && (t.name === name || senderType === "bot"))) return;
    this.store.setState((st) => ({
      ...st,
      typing: st.typing.filter((t) => !(t.senderType === senderType && (t.name === name || senderType === "bot"))),
    }));
  }

  private scheduleTypingPrune(): void {
    if (this.typingTimer !== null) this.deps.clock.clearTimeout(this.typingTimer);
    const typing = this.store.getState().typing;
    if (typing.length === 0) return;
    const next = Math.min(...typing.map((t) => t.expiresAt));
    this.typingTimer = this.deps.clock.setTimeout(
      () => {
        this.typingTimer = null;
        const now = this.deps.clock.now();
        this.store.setState((s) => ({ ...s, typing: s.typing.filter((t) => t.expiresAt > now) }));
        this.scheduleTypingPrune();
      },
      Math.max(0, next - this.deps.clock.now()),
    );
  }

  dispose(): void {
    for (const t of [this.typingTimer, this.typingIdleTimer]) {
      if (t !== null) this.deps.clock.clearTimeout(t);
    }
    this.typingTimer = null;
    this.typingIdleTimer = null;
  }
}

function lastStoredId(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as Message;
    if (m.status === "sent" && !m.id.startsWith("local:")) return m.id;
  }
  return "";
}

export function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return existing;
  const out = [...existing];
  for (const m of incoming) {
    const idx = out.findIndex(
      (e) => (m.id && e.id === m.id) || (m.clientMessageId !== undefined && e.clientMessageId === m.clientMessageId),
    );
    if (idx === -1) {
      out.push(m);
      continue;
    }
    const current = out[idx] as Message;
    if (current.status === "sent" && m.status !== "sent") continue;
    out[idx] = m;
  }
  out.sort(compareMessages);
  return out;
}

function compareMessages(a: Message, b: Message): number {
  const aPending = a.status !== "sent";
  const bPending = b.status !== "sent";
  if (aPending !== bPending) return aPending ? 1 : -1;
  const d = a.createdAt.getTime() - b.createdAt.getTime();
  if (d !== 0) return d;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function withPatch(m: Message, patch: Partial<Message>): Message {
  const next = { ...m, ...patch };
  if (patch.status && patch.status !== "failed") delete next.error;
  return next;
}

function localAttachment(b: Blob, i: number): Attachment {
  return { id: `local:${i}`, filename: fileName(b, i), contentType: b.type, size: b.size };
}

function fileName(b: Blob, i: number): string {
  const named = (b as Blob & { name?: unknown }).name;
  return typeof named === "string" && named ? named : `attachment-${i + 1}`;
}

function asError(err: unknown): Error {
  return err instanceof Error ? err : new OsewaError("unknown", String(err));
}
