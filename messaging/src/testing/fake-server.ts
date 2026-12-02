import type { WebSocketFactory, WebSocketLike } from "../realtime.ts";
import type { Customer, FetchLike } from "../types.ts";

export interface FakeServerOptions {
  customer?: Partial<Customer>;
  agentName?: string;
  now?: () => number;
  sessionTtlSeconds?: number;
}

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
  authorization: string | null;
}

interface FakeTicket {
  id: string;
  ticketNumber: number;
  subject: string;
  description: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  threadId: string;
  context: Record<string, string>;
}

interface FakeMessage {
  id: string;
  threadId: string;
  senderType: "customer" | "agent" | "bot";
  senderName: string;
  body: string;
  createdAt: string;
  clientMessageId?: string;
  attachments: { id: string; filename: string; contentType: string; size: string }[];
  metadata?: Record<string, string>;
}

interface Failure {
  method: string;
  pattern: RegExp;
  status: number;
  body: unknown;
  remaining: number;
}

export class FakeOsewaServer {
  readonly baseUrl = "https://osewa.fake";
  readonly requests: RecordedRequest[] = [];
  readonly customer: Customer;
  private readonly agentName: string;
  private readonly now: () => number;
  private readonly ttl: number;
  private readonly tickets: FakeTicket[] = [];
  private readonly messages: FakeMessage[] = [];
  private readonly sockets = new Set<FakeSocket>();
  private readonly validTokens = new Set<string>();
  private readonly pendingAttachments = new Map<string, FakeMessage["attachments"][number]>();
  private readonly failures: Failure[] = [];
  private seq = 0;
  private acceptSockets = true;
  private readonly readAt = new Map<string, string>();
  private readonly agentReadAt = new Map<string, string>();
  private widget: { pk: string; needsContactInfo: boolean; config: Record<string, unknown>; refresh: Set<string> } | null =
    null;
  identified: { name: string; email: string } | null = null;

  constructor(opts: FakeServerOptions = {}) {
    this.customer = {
      id: opts.customer?.id ?? "cust-1",
      email: opts.customer?.email ?? "ada@example.com",
      name: opts.customer?.name ?? "Ada",
    };
    this.agentName = opts.agentName ?? "Grace from Support";
    this.now = opts.now ?? (() => Date.now());
    this.ttl = opts.sessionTtlSeconds ?? 3600;
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const body = await readBody(init?.body ?? null);
    this.requests.push({ method, path: url.pathname + url.search, body, authorization: headers.get("Authorization") });

    const failure = this.failures.find((f) => f.method === method && f.pattern.test(url.pathname) && f.remaining > 0);
    if (failure) {
      failure.remaining--;
      return json(failure.status, failure.body);
    }

    if (method === "POST" && url.pathname === "/v1/portal/auth/token-exchange") {
      const token = `fake-session-${++this.seq}`;
      this.validTokens.add(token);
      return json(200, {
        portal_session_token: token,
        expires_in: this.ttl,
        expires_at: new Date(this.now() + this.ttl * 1000).toISOString(),
        customer: this.customer,
      });
    }

    if (method === "POST" && (url.pathname === "/v1/widget/session" || url.pathname === "/v1/widget/identify")) {
      return this.widgetRoute(url, body, headers);
    }

    const auth = headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
    if (!this.validTokens.has(auth)) return json(401, { error: "unauthenticated", message: "invalid session" });

    return this.route(method, url, body);
  };

  readonly createSocket: WebSocketFactory = (url) => {
    const socket = new FakeSocket(url, this);
    if (!this.acceptSockets) {
      queueMicrotask(() => socket.onclose?.({ code: 1006 }));
      return socket;
    }
    this.sockets.add(socket);
    queueMicrotask(() => {
      if (!socket.closed) socket.onopen?.({});
    });
    return socket;
  };

  enableWidget(opts: { pk?: string; needsContactInfo?: boolean; config?: Record<string, unknown> } = {}): string {
    const pk = opts.pk ?? "pk_test_fake";
    this.widget = {
      pk,
      needsContactInfo: opts.needsContactInfo ?? true,
      config: opts.config ?? { greeting: "Hi! How can we help?", conversation_starters: [] },
      refresh: new Set(),
    };
    return pk;
  }

  failNext(method: string, pattern: RegExp, status = 500, body: unknown = { error: "internal" }, times = 1): void {
    this.failures.push({ method: method.toUpperCase(), pattern, status, body, remaining: times });
  }

  expireSessions(): void {
    this.validTokens.clear();
  }

  dropSockets(acceptNew = true): void {
    this.acceptSockets = acceptNew;
    for (const s of [...this.sockets]) s.serverClose();
  }

  allowSockets(): void {
    this.acceptSockets = true;
  }

  get openSockets(): number {
    return [...this.sockets].filter((s) => !s.closed).length;
  }

  conversationIds(): string[] {
    return this.tickets.map((t) => t.id);
  }

  threadIdFor(conversationId: string): string {
    const t = this.tickets.find((x) => x.id === conversationId);
    if (!t) throw new Error(`fake: no conversation ${conversationId}`);
    return t.threadId;
  }

  storedMessages(conversationId: string): FakeMessage[] {
    const threadId = this.threadIdFor(conversationId);
    return this.messages.filter((m) => m.threadId === threadId);
  }

  seedConversation(subject: string, opening: string, status = "open"): string {
    const t = this.createTicket(subject, opening, undefined, []);
    t.ticket.status = status;
    return t.ticket.id;
  }

  agentReply(conversationId: string, body: string, opts: { bot?: boolean; name?: string } = {}): FakeMessage {
    const ticket = this.mustTicket(conversationId);
    const msg = this.addMessage(ticket, {
      senderType: opts.bot ? "bot" : "agent",
      senderName: opts.name ?? (opts.bot ? "AI assistant" : this.agentName),
      body,
      attachments: [],
      ...(opts.bot ? { metadata: { ai_attribution: "true" } } : {}),
    });
    this.push({
      event: "message.new",
      conversationId: ticket.threadId,
      ticketId: ticket.id,
      messageEvent: { ...wireMessage(msg), conversationId: ticket.threadId, senderType: `SENDER_TYPE_${msg.senderType.toUpperCase()}` },
    });
    return msg;
  }

  agentReads(conversationId: string): string {
    const ticket = this.mustTicket(conversationId);
    const at = this.iso();
    this.agentReadAt.set(ticket.threadId, at);
    this.push({
      event: "conversation.read",
      conversationId: ticket.threadId,
      ticketId: ticket.id,
      conversationReadEvent: { conversationId: ticket.threadId, ticketId: ticket.id, readerType: "agent", lastReadAt: at },
    });
    return at;
  }

  agentTyping(conversationId: string, active: boolean, opts: { bot?: boolean; ttlSeconds?: number } = {}): void {
    const ticket = this.mustTicket(conversationId);
    this.push({
      event: active ? "typing.start" : "typing.stop",
      conversationId: ticket.threadId,
      typingEvent: {
        conversationId: ticket.threadId,
        senderType: opts.bot ? "bot" : "agent",
        senderName: opts.bot ? "AI assistant" : this.agentName,
        ttlSeconds: active ? (opts.ttlSeconds ?? 6) : 0,
      },
    });
  }

  setStatus(conversationId: string, status: string): void {
    const ticket = this.mustTicket(conversationId);
    ticket.status = status;
    ticket.updatedAt = this.iso();
    this.push({
      event: "ticket.updated",
      ticketId: ticket.id,
      ticketEvent: { id: ticket.id, status, subject: ticket.subject },
    });
  }

  push(event: unknown): void {
    const data = JSON.stringify(event);
    for (const s of this.sockets) if (!s.closed) s.onmessage?.({ data });
  }

  socketClosed(s: FakeSocket): void {
    this.sockets.delete(s);
  }

  private widgetRoute(url: URL, body: unknown, headers: Headers): Response {
    const w = this.widget;
    if (!w) return json(404, { error: "not_found" });
    if (url.searchParams.get("pk") !== w.pk) return json(401, { error: "key_invalid", message: "invalid key" });
    const b = (body ?? {}) as Record<string, string>;
    const mint = () => {
      const token = `fake-widget-session-${++this.seq}`;
      const refresh = `fake-widget-refresh-${this.seq}`;
      this.validTokens.add(token);
      w.refresh.add(refresh);
      return { token, refresh };
    };
    const activeThread = () => {
      const open = this.tickets.filter((t) => t.status !== "resolved" && t.status !== "closed");
      return open[open.length - 1]?.threadId ?? "";
    };
    if (url.pathname === "/v1/widget/session") {
      if (b.refresh_token && !w.refresh.has(b.refresh_token)) return json(401, { error: "token_invalid" });
      const verified = Boolean(b.identity_token || (b.user_id && b.user_hash));
      const needs = !verified && w.needsContactInfo && !this.identified;
      const { token, refresh } = mint();
      return json(200, {
        token,
        refresh_token: refresh,
        visitor_id: this.customer.id,
        config: { ...w.config, needs_contact_info: needs },
        conversation_id: needs ? "" : activeThread(),
      });
    }
    const auth = headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
    if (!this.validTokens.has(auth)) return json(401, { error: "token_invalid" });
    if (!b.name) return json(400, { error: "name_required" });
    if (!b.email || !b.email.includes("@")) return json(400, { error: "email_invalid" });
    this.identified = { name: b.name, email: b.email };
    this.customer.name = b.name;
    this.customer.email = b.email;
    const { token, refresh } = mint();
    return json(200, { token, refresh_token: refresh, visitor_id: this.customer.id, conversation_id: activeThread() });
  }

  private route(method: string, url: URL, body: unknown): Response {
    const p = url.pathname;
    const q = url.searchParams;
    let m: RegExpMatchArray | null;

    if (method === "GET" && (p.startsWith("/v1/attachments/") || /\/profile-picture\//.test(p))) {
      return new Response(new Blob(["fake-media"], { type: "image/png" }), { status: 200 });
    }
    if (method === "POST" && (p === "/v1/portal/ws-ticket" || p === "/v1/widget/ws-ticket")) {
      return json(200, { ticket: `fake-ticket-${++this.seq}`, expires_in: 60 });
    }
    if (method === "GET" && p === "/v1/portal/unread-count") {
      const counts = this.tickets.map((t) => this.unread(t));
      return json(200, {
        totalUnread: counts.reduce((a, b) => a + b, 0),
        conversationsWithUnread: counts.filter((n) => n > 0).length,
      });
    }
    if ((m = p.match(/^\/v1\/portal\/conversations\/([^/]+):markRead$/)) && method === "POST") {
      const t = this.tickets.find((x) => x.threadId === m?.[1]);
      if (!t) return json(404, { error: "not_found" });
      const messageId = (body as Record<string, unknown> | undefined)?.message_id;
      let at = this.iso();
      if (typeof messageId === "string" && messageId) {
        const msg = this.messages.find((x) => x.id === messageId && x.threadId === t.threadId);
        if (!msg) return json(404, { error: "not_found" });
        at = msg.createdAt;
      }
      const prev = this.readAt.get(t.threadId);
      if (!prev || at > prev) this.readAt.set(t.threadId, at);
      this.push({
        event: "conversation.read",
        conversationId: t.threadId,
        ticketId: t.id,
        conversationReadEvent: { conversationId: t.threadId, ticketId: t.id, readerType: "customer", lastReadAt: at },
      });
      const total = this.tickets.reduce((a, x) => a + this.unread(x), 0);
      return json(200, { lastReadAt: this.readAt.get(t.threadId), totalUnread: total });
    }
    if (method === "GET" && p === "/v1/portal/tickets") {
      const view = q.get("view") ?? "";
      const list = this.tickets
        .filter((t) => matchesView(t.status, view))
        .sort((a, b) => this.lastActivity(b).localeCompare(this.lastActivity(a)));
      const { page, next } = paginate(list, q);
      return json(200, {
        tickets: page.map((t) => this.wireTicket(t)),
        pagination: { totalCount: list.length, ...(next ? { nextPageToken: next } : {}) },
      });
    }
    if (method === "POST" && p === "/v1/portal/tickets") {
      const b = body as Record<string, unknown>;
      if (!b.subject || !b.message) return json(400, { error: "invalid_argument", message: "subject and message are required" });
      const cmid = typeof b.client_message_id === "string" ? b.client_message_id : undefined;
      const existing = cmid ? this.messages.find((x) => x.clientMessageId === cmid) : undefined;
      if (existing) {
        const t = this.tickets.find((x) => x.threadId === existing.threadId) as FakeTicket;
        return json(200, { ticket: this.wireTicket(t), message: wireMessage(existing), conversationId: t.threadId });
      }
      const ids = Array.isArray(b.attachment_ids) ? (b.attachment_ids as string[]) : [];
      const created = this.createTicket(String(b.subject), String(b.message), cmid, ids);
      created.ticket.context = { ...((b.context as Record<string, string> | undefined) ?? {}) };
      this.push({
        event: "conversation.new",
        conversationId: created.ticket.threadId,
        ticketId: created.ticket.id,
        messageEvent: { ...wireMessage(created.message), conversationId: created.ticket.threadId, senderType: "SENDER_TYPE_CUSTOMER" },
      });
      return json(200, {
        ticket: this.wireTicket(created.ticket),
        message: wireMessage(created.message),
        conversationId: created.ticket.threadId,
      });
    }
    if ((m = p.match(/^\/v1\/portal\/tickets\/([^/]+)$/)) && method === "GET") {
      const t = this.tickets.find((x) => x.id === m?.[1]);
      return t ? json(200, { ticket: this.wireTicket(t) }) : json(404, { error: "not_found" });
    }
    if ((m = p.match(/^\/v1\/portal\/tickets\/([^/]+)\/conversations$/)) && method === "GET") {
      const t = this.tickets.find((x) => x.id === m?.[1]);
      return t
        ? json(200, { conversations: [{ id: t.threadId, channelType: "portal", messageCount: this.count(t) }] })
        : json(404, { error: "not_found" });
    }
    if ((m = p.match(/^\/v1\/portal\/tickets\/([^/]+)\/status$/)) && method === "POST") {
      const t = this.tickets.find((x) => x.id === m?.[1]);
      if (!t) return json(404, { error: "not_found" });
      const action = (body as Record<string, unknown>).action;
      t.status = action === "CUSTOMER_TICKET_ACTION_SOLVE" ? "resolved" : "open";
      t.updatedAt = this.iso();
      return json(200, { ticket: this.wireTicket(t) });
    }
    if ((m = p.match(/^\/v1\/portal\/conversations\/([^/]+)\/messages$/))) {
      const t = this.tickets.find((x) => x.threadId === m?.[1]);
      if (!t) return json(404, { error: "not_found" });
      if (method === "GET") {
        const all = this.messages.filter((x) => x.threadId === t.threadId);
        const size = Number(q.get("pageSize") || 20);
        const after = q.get("afterMessageId");
        if (after) {
          const idx = all.findIndex((x) => x.id === after);
          if (idx === -1) return json(404, { error: "not_found" });
          const rest = all.slice(idx + 1);
          const page = rest.slice(0, size);
          const next = rest.length > size ? page[page.length - 1]?.id : undefined;
          return json(200, {
            messages: page.map(wireMessage),
            pagination: { totalCount: all.length, ...(next ? { nextPageToken: next } : {}) },
          });
        }
        const token = q.get("pageToken");
        const offset = token ? Number(atob(token)) : Math.max(0, all.length - size);
        const page = all.slice(offset, offset + size);
        const older = offset > 0 ? btoa(String(Math.max(0, offset - size))) : undefined;
        return json(200, {
          messages: page.map(wireMessage),
          pagination: { totalCount: all.length, ...(older ? { nextPageToken: older } : {}) },
        });
      }
      if (method === "POST") {
        const b = body as Record<string, unknown>;
        const cmid = typeof b.client_message_id === "string" ? b.client_message_id : undefined;
        const ids = Array.isArray(b.attachment_ids) ? (b.attachment_ids as string[]) : [];
        if (!b.body && ids.length === 0) return json(400, { error: "invalid_argument", message: "body or attachments required" });
        const existing = cmid ? this.messages.find((x) => x.clientMessageId === cmid) : undefined;
        if (existing) {
          if (existing.threadId !== t.threadId) return json(400, { error: "invalid_argument", message: "client_message_id reused" });
          return json(200, { message: wireMessage(existing) });
        }
        const msg = this.addMessage(t, {
          senderType: "customer",
          senderName: this.customer.name,
          body: String(b.body ?? ""),
          attachments: this.takeAttachments(ids),
          ...(cmid ? { clientMessageId: cmid } : {}),
        });
        this.push({
          event: "message.new",
          conversationId: t.threadId,
          ticketId: t.id,
          messageEvent: { ...wireMessage(msg), conversationId: t.threadId, senderType: "SENDER_TYPE_CUSTOMER" },
        });
        return json(200, { message: wireMessage(msg) });
      }
    }
    if ((m = p.match(/^\/v1\/portal\/conversations\/([^/]+)\/typing$/)) && method === "POST") {
      return json(200, {});
    }
    if (method === "POST" && (p === "/v1/portal/attachments" || /^\/v1\/portal\/conversations\/[^/]+\/attachments$/.test(p))) {
      const files = body instanceof FormData ? [...body.getAll("files"), ...body.getAll("file")] : [];
      if (files.length === 0) return json(400, { error: "invalid_argument", message: "no files provided" });
      const out = files.map((f) => {
        const blob = f as Blob & { name?: string };
        const a = {
          id: `att-${++this.seq}`,
          filename: blob.name ?? "file",
          contentType: blob.type,
          size: String(blob.size),
        };
        this.pendingAttachments.set(a.id, a);
        return { id: a.id, filename: a.filename, content_type: a.contentType, size: blob.size };
      });
      return json(200, out);
    }
    return json(404, { error: "not_found", message: `fake: no route for ${method} ${p}` });
  }

  private createTicket(subject: string, opening: string, cmid: string | undefined, attachmentIds: string[]) {
    const n = this.tickets.length + 1;
    const ticket: FakeTicket = {
      id: `conv-${n}`,
      ticketNumber: n,
      subject,
      description: subject,
      status: "open",
      createdAt: this.iso(),
      updatedAt: this.iso(),
      threadId: `thread-${n}`,
      context: {},
    };
    this.tickets.push(ticket);
    const message = this.addMessage(ticket, {
      senderType: "customer",
      senderName: this.customer.name,
      body: opening,
      attachments: this.takeAttachments(attachmentIds),
      ...(cmid ? { clientMessageId: cmid } : {}),
    });
    return { ticket, message };
  }

  private addMessage(ticket: FakeTicket, m: Omit<FakeMessage, "id" | "threadId" | "createdAt">): FakeMessage {
    const msg: FakeMessage = { ...m, id: `msg-${++this.seq}`, threadId: ticket.threadId, createdAt: this.iso() };
    this.messages.push(msg);
    ticket.updatedAt = msg.createdAt;
    return msg;
  }

  private takeAttachments(ids: string[]): FakeMessage["attachments"] {
    return ids.flatMap((id) => {
      const a = this.pendingAttachments.get(id);
      if (!a) return [];
      this.pendingAttachments.delete(id);
      return [a];
    });
  }

  private mustTicket(id: string): FakeTicket {
    const t = this.tickets.find((x) => x.id === id);
    if (!t) throw new Error(`fake: no conversation ${id}`);
    return t;
  }

  private count(t: FakeTicket): number {
    return this.messages.filter((m) => m.threadId === t.threadId).length;
  }

  private lastActivity(t: FakeTicket): string {
    return t.updatedAt;
  }

  private wireTicket(t: FakeTicket) {
    const msgs = this.messages.filter((m) => m.threadId === t.threadId);
    const last = msgs[msgs.length - 1];
    return {
      id: t.id,
      ticketNumber: String(t.ticketNumber),
      subject: t.subject,
      description: t.description,
      status: t.status,
      priority: "medium",
      latestMessage: last?.body ?? "",
      latestMessageSender: last?.senderName ?? "",
      latestMessageAt: last?.createdAt,
      messageCount: msgs.length,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      lastActivityAt: t.updatedAt,
      conversationId: t.threadId,
      unreadCount: this.unread(t),
      ...(this.agentReadAt.has(t.threadId) ? { agentLastReadAt: this.agentReadAt.get(t.threadId) } : {}),
      ...(Object.keys(t.context).length > 0 ? { context: t.context } : {}),
    };
  }

  unread(t: FakeTicket): number {
    const msgs = this.messages.filter((x) => x.threadId === t.threadId);
    const ownLast = msgs.filter((x) => x.senderType === "customer").map((x) => x.createdAt).sort().pop() ?? "";
    const read = this.readAt.get(t.threadId) ?? "";
    const horizon = ownLast > read ? ownLast : read;
    return msgs.filter((x) => x.senderType !== "customer" && x.createdAt > horizon).length;
  }

  unreadTotal(): number {
    return this.tickets.reduce((a, t) => a + this.unread(t), 0);
  }

  private iso(): string {
    return new Date(this.now() + this.seq).toISOString();
  }
}

class FakeSocket implements WebSocketLike {
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  closed = false;

  constructor(
    readonly url: string,
    private readonly server: FakeOsewaServer,
  ) {}

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.server.socketClosed(this);
  }

  serverClose(): void {
    if (this.closed) return;
    this.closed = true;
    this.server.socketClosed(this);
    this.onclose?.({ code: 1006 });
  }
}

function wireMessage(m: FakeMessage) {
  return {
    id: m.id,
    senderType: m.senderType,
    senderName: m.senderName,
    body: m.body,
    createdAt: m.createdAt,
    attachments: m.attachments,
    ...(m.metadata ? { metadata: m.metadata } : {}),
    ...(m.clientMessageId ? { clientMessageId: m.clientMessageId } : {}),
  };
}

function matchesView(status: string, view: string): boolean {
  switch (view) {
    case "CUSTOMER_TICKET_VIEW_OPEN":
      return status === "open" || status === "in_progress";
    case "CUSTOMER_TICKET_VIEW_AWAITING_REPLY":
      return status === "waiting_on_customer";
    case "CUSTOMER_TICKET_VIEW_SOLVED":
      return status === "resolved" || status === "closed";
    default:
      return true;
  }
}

function paginate<T>(list: T[], q: URLSearchParams): { page: T[]; next?: string } {
  const size = Number(q.get("pageSize") || 20);
  const token = q.get("pageToken");
  const offset = token ? Number(atob(token)) : 0;
  const page = list.slice(offset, offset + size);
  const nextOffset = offset + size;
  return nextOffset < list.length ? { page, next: btoa(String(nextOffset)) } : { page };
}

async function readBody(body: BodyInit | null): Promise<unknown> {
  if (body === null || body === undefined) return undefined;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  }
  if (body instanceof FormData) return body;
  return undefined;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
