import { afterEach, describe, expect, test } from "bun:test";
import { createOsewaMessaging, type OsewaMessaging, type OsewaMessagingOptions } from "./client.ts";
import { OsewaError } from "./errors.ts";
import { createFakeMessaging, type FakeMessaging } from "./testing/index.ts";
import { ManualClock } from "./testing/manual-clock.ts";
import type { ConnectionState, Message } from "./types.ts";

const opened: OsewaMessaging[] = [];

function setup(opts: Parameters<typeof createFakeMessaging>[0] = {}): FakeMessaging {
  const fake = createFakeMessaging({ ...opts, client: { random: () => 0.5, ...opts.client } });
  opened.push(fake.client);
  return fake;
}

async function flush(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0));
}

afterEach(() => {
  while (opened.length) opened.pop()?.shutdown();
});

describe("session", () => {
  test("the locale option is kept on the client, and blank means unset", () => {
    expect(setup({ client: { locale: "es-MX" } }).client.locale).toBe("es-MX");
    expect(setup({ client: { locale: "  " } }).client.locale).toBeUndefined();
    expect(setup().client.locale).toBeUndefined();
  });

  test("connect exchanges the identity token for a one-hour session and opens the socket", async () => {
    const { client, server } = setup();
    await client.connect();
    await flush();
    const exchange = server.requests.find((r) => r.path === "/v1/portal/auth/token-exchange");
    expect(exchange?.body).toEqual({ token: "fake-identity-token", session_ttl_seconds: 3600 });
    expect(client.customer.getState()?.email).toBe("ada@example.com");
    expect(client.connection.getState()).toBe("connected");
    expect(server.openSockets).toBe(1);
  });

  test("a 401 re-exchanges once and retries the request", async () => {
    const { client, server } = setup();
    await client.connect();
    server.expireSessions();
    const page = await client.listConversations();
    expect(page.items).toEqual([]);
    expect(server.requests.filter((r) => r.path === "/v1/portal/auth/token-exchange")).toHaveLength(2);
  });

  test("an empty identity token is refused before any request", async () => {
    const { client, server } = setup({ client: { getIdentityToken: () => "" } });
    await expect(client.connect()).rejects.toBeInstanceOf(OsewaError);
    expect(server.requests).toHaveLength(0);
  });

  test("a failed exchange surfaces the server's error code", async () => {
    const { client, server } = setup();
    server.failNext("POST", /token-exchange/, 409, { error: "login_required", login_path: "/portal/login?link=x" });
    const err = await client.connect().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OsewaError);
    expect((err as OsewaError).code).toBe("login_required");
    expect((err as OsewaError).status).toBe(409);
  });

  test("the session is refreshed shortly before it expires", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock } });
    await client.connect();
    clock.advance(59 * 60_000 + 1);
    await client.listConversations();
    expect(server.requests.filter((r) => r.path === "/v1/portal/auth/token-exchange")).toHaveLength(2);
  });
});

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
}

describe("session cache", () => {
  const exchanges = (server: FakeMessaging["server"]) =>
    server.requests.filter((r) => r.path === "/v1/portal/auth/token-exchange").length;

  test("a second client on the same page session reuses the cached session without an exchange", async () => {
    const storage = memoryStorage();
    const clock = new ManualClock();
    const a = setup({ now: () => clock.now(), client: { clock, sessionCache: { userKey: "u1", storage } } });
    await a.client.connect();
    expect(exchanges(a.server)).toBe(1);
    expect(storage.items.size).toBe(1);

    const b = createOsewaMessagingOn(a, { clock, sessionCache: { userKey: "u1", storage } });
    await b.connect();
    await flush();
    expect(exchanges(a.server)).toBe(1);
    expect(b.customer.getState()?.email).toBe("ada@example.com");
    expect(b.connection.getState()).toBe("connected");
  });

  test("another user's cached session is discarded, not reused", async () => {
    const storage = memoryStorage();
    const a = setup({ client: { sessionCache: { userKey: "u1", storage } } });
    await a.client.connect();
    const b = createOsewaMessagingOn(a, { sessionCache: { userKey: "u2", storage } });
    await b.connect();
    expect(exchanges(a.server)).toBe(2);
    expect(JSON.parse([...storage.items.values()][0] ?? "{}").userKey).toBe("u2");
  });

  test("a cached session close to expiry is exchanged again", async () => {
    const storage = memoryStorage();
    const clock = new ManualClock();
    const a = setup({ now: () => clock.now(), client: { clock, sessionCache: { userKey: "u1", storage } } });
    await a.client.connect();
    clock.advance(59 * 60_000 + 1);
    const b = createOsewaMessagingOn(a, { clock, sessionCache: { userKey: "u1", storage } });
    await b.connect();
    expect(exchanges(a.server)).toBe(2);
  });

  test("a cached session the server no longer accepts is dropped and exchanged again", async () => {
    const storage = memoryStorage();
    const a = setup({ client: { sessionCache: { userKey: "u1", storage } } });
    await a.client.connect();
    const key = [...storage.items.keys()][0] ?? "";
    const cached = JSON.parse(storage.items.get(key) ?? "{}");
    storage.items.set(key, JSON.stringify({ ...cached, token: "revoked-token" }));
    const b = createOsewaMessagingOn(a, { sessionCache: { userKey: "u1", storage } });
    await b.listConversations();
    expect(exchanges(a.server)).toBe(2);
    expect(JSON.parse(storage.items.get(key) ?? "{}").token).not.toBe("revoked-token");
  });

  test("shutdown clears the cache, and corrupt entries are ignored", async () => {
    const storage = memoryStorage();
    const a = setup({ client: { sessionCache: { userKey: "u1", storage } } });
    await a.client.connect();
    a.client.shutdown();
    expect(storage.items.size).toBe(0);

    storage.items.set("osewa.session." + a.server.baseUrl, "{not json");
    const b = createOsewaMessagingOn(a, { sessionCache: { userKey: "u1", storage } });
    await b.connect();
    expect(exchanges(a.server)).toBe(2);
  });

  test("an empty userKey is refused, and no storage means no cache", async () => {
    expect(() => setup({ client: { sessionCache: { userKey: "" } } })).toThrow(OsewaError);
    const a = setup({ client: { sessionCache: { userKey: "u1", storage: null } } });
    await a.client.connect();
    expect(exchanges(a.server)).toBe(1);
  });
});

function createOsewaMessagingOn(fake: FakeMessaging, client: Partial<OsewaMessagingOptions>): OsewaMessaging {
  const c = createOsewaMessaging({
    baseUrl: fake.server.baseUrl,
    getIdentityToken: () => "fake-identity-token",
    fetch: fake.server.fetch,
    createSocket: fake.server.createSocket,
    random: () => 0.5,
    ...client,
  });
  opened.push(c);
  return c;
}

describe("conversations", () => {
  test("start creates a conversation, seeds its thread, and needs no thread lookup", async () => {
    const { client, server } = setup();
    await client.connect();
    const { conversation, message } = await client.startConversation({
      subject: "Seating chart",
      body: "Export spins forever",
      clientMessageId: "cm-1",
    });
    expect(conversation.subject).toBe("Seating chart");
    expect(conversation.status).toBe("open");
    expect(message.clientMessageId).toBe("cm-1");
    expect(client.conversations.getState().items.map((c) => c.id)).toEqual([conversation.id]);
    await client.thread(conversation.id).load();
    expect(client.thread(conversation.id).state.getState().messages).toHaveLength(1);
    expect(server.requests.some((r) => r.path.includes("/conversations?"))).toBe(false);
  });

  test("retrying start with the same clientMessageId does not open a second conversation", async () => {
    const { client, server } = setup();
    await client.connect();
    const a = await client.startConversation({ subject: "S", body: "B", clientMessageId: "same" });
    const b = await client.startConversation({ subject: "S", body: "B", clientMessageId: "same" });
    expect(b.conversation.id).toBe(a.conversation.id);
    expect(server.conversationIds()).toHaveLength(1);
  });

  test("list maps statuses and filters by view", async () => {
    const { client, server } = setup();
    server.seedConversation("open one", "hi");
    server.seedConversation("waiting one", "hi", "waiting_on_customer");
    server.seedConversation("done one", "hi", "resolved");
    await client.connect();
    const all = await client.listConversations({ status: "any" });
    expect(all.items.map((c) => c.status).sort()).toEqual(["awaiting_reply", "open", "solved"]);
    const solved = await client.listConversations({ status: "solved" });
    expect(solved.items.map((c) => c.subject)).toEqual(["done one"]);
  });

  test("loadMoreConversations appends the next page", async () => {
    const { client, server } = setup();
    for (let i = 0; i < 25; i++) server.seedConversation(`c${i}`, "hi");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    expect(client.conversations.getState().items).toHaveLength(20);
    await client.loadMoreConversations();
    expect(client.conversations.getState().items).toHaveLength(25);
    expect(client.conversations.getState().nextPageToken).toBeUndefined();
  });

  test("close and reopen update the status in the list", async () => {
    const { client } = setup();
    await client.connect();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    expect((await client.closeConversation(conversation.id)).status).toBe("solved");
    expect(client.conversations.getState().items[0]?.status).toBe("solved");
    expect((await client.reopenConversation(conversation.id)).status).toBe("open");
  });

  test("an agent status change arrives over the socket", async () => {
    const { client, server } = setup();
    await client.connect();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    await flush();
    server.setStatus(conversation.id, "waiting_on_customer");
    expect(client.conversations.getState().items[0]?.status).toBe("awaiting_reply");
  });

  test("start uploads attachments before creating", async () => {
    const { client, server } = setup();
    await client.connect();
    const file = new File(["png"], "shot.png", { type: "image/png" });
    const { message } = await client.startConversation({ subject: "S", body: "B", attachments: [file] });
    expect(message.attachments.map((a) => a.filename)).toEqual(["shot.png"]);
    const create = server.requests.find((r) => r.method === "POST" && r.path === "/v1/portal/tickets");
    expect((create?.body as { attachment_ids: string[] }).attachment_ids).toHaveLength(1);
  });
});

describe("thread", () => {
  test("send is optimistic and the realtime echo does not duplicate it", async () => {
    const { client, server } = setup();
    await client.connect();
    await flush();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);
    await thread.load();

    const seen: Message["status"][] = [];
    const unsub = thread.state.subscribe(() => {
      const last = thread.state.getState().messages.at(-1);
      if (last?.body === "second") seen.push(last.status);
    });
    const sent = await thread.send({ body: "second", clientMessageId: "cm-2" });
    await flush();
    unsub();

    expect(seen[0]).toBe("sending");
    expect(seen.at(-1)).toBe("sent");
    const bodies = thread.state.getState().messages.map((m) => m.body);
    expect(bodies).toEqual(["B", "second"]);
    expect(sent.id.startsWith("local:")).toBe(false);
    expect(server.storedMessages(conversation.id)).toHaveLength(2);
  });

  test("a failed send is marked failed and retry reuses the clientMessageId", async () => {
    const { client, server } = setup();
    await client.connect();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);
    server.failNext("POST", /\/messages$/, 503, { error: "unavailable" });

    await expect(thread.send({ body: "flaky", clientMessageId: "cm-f" })).rejects.toBeInstanceOf(OsewaError);
    const failed = thread.state.getState().messages.find((m) => m.clientMessageId === "cm-f");
    expect(failed?.status).toBe("failed");
    expect((failed?.error as OsewaError).retryable).toBe(true);

    await thread.retry("cm-f");
    const posts = server.requests.filter((r) => r.method === "POST" && r.path.endsWith("/messages"));
    expect(posts.map((p) => (p.body as { client_message_id: string }).client_message_id)).toEqual(["cm-f", "cm-f"]);
    expect(thread.state.getState().messages.filter((m) => m.body === "flaky").map((m) => m.status)).toEqual(["sent"]);
  });

  test("discard removes a failed message", async () => {
    const { client, server } = setup();
    await client.connect();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);
    server.failNext("POST", /\/messages$/, 400, { error: "invalid_argument" });
    await thread.send({ body: "bad", clientMessageId: "cm-d" }).catch(() => undefined);
    thread.discard("cm-d");
    expect(thread.state.getState().messages.map((m) => m.body)).toEqual(["B"]);
  });

  test("an agent reply arrives in the thread, the list, and the message event", async () => {
    const { client, server } = setup();
    await client.connect();
    await flush();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    await client.thread(conversation.id).load();
    const events: Message[] = [];
    client.on("message", (m) => events.push(m));

    server.agentReply(conversation.id, "Looking into it", { bot: true });

    const last = client.thread(conversation.id).state.getState().messages.at(-1);
    expect(last?.body).toBe("Looking into it");
    expect(last?.senderType).toBe("bot");
    expect(last?.isAI).toBe(true);
    expect(client.conversations.getState().items[0]?.lastMessage?.body).toBe("Looking into it");
    expect(events.map((e) => e.body)).toEqual(["Looking into it"]);
  });

  test("loadEarlier pages backwards through history", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("long", "m0");
    for (let i = 1; i < 120; i++) server.agentReply(id, `m${i}`);
    await client.connect();
    const thread = client.thread(id);
    await thread.load();
    expect(thread.state.getState().messages).toHaveLength(50);
    expect(thread.state.getState().hasEarlier).toBe(true);
    await thread.loadEarlier();
    await thread.loadEarlier();
    const s = thread.state.getState();
    expect(s.messages).toHaveLength(120);
    expect(s.hasEarlier).toBe(false);
    expect(s.messages[0]?.body).toBe("m0");
    expect(s.messages.at(-1)?.body).toBe("m119");
  });

  test("agent typing shows, expires on its ttl, and clears on a reply", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock } });
    await client.connect();
    await flush();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);

    server.agentTyping(conversation.id, true, { ttlSeconds: 6 });
    expect(thread.state.getState().typing.map((t) => t.name)).toEqual(["Grace from Support"]);
    clock.advance(6001);
    expect(thread.state.getState().typing).toHaveLength(0);

    server.agentTyping(conversation.id, true, { bot: true, ttlSeconds: 45 });
    expect(thread.state.getState().typing).toHaveLength(1);
    server.agentReply(conversation.id, "Done", { bot: true });
    expect(thread.state.getState().typing).toHaveLength(0);
  });

  test("own typing is throttled and stops after idle", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock } });
    await client.connect();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);
    thread.setTyping(true);
    thread.setTyping(true);
    clock.advance(1000);
    thread.setTyping(true);
    await flush();
    const typing = () =>
      server.requests.filter((r) => r.path.endsWith("/typing")).map((r) => (r.body as { state: string }).state);
    expect(typing()).toEqual(["start"]);
    clock.advance(5001);
    await flush();
    expect(typing()).toEqual(["start", "stop"]);
  });
});

describe("realtime", () => {
  test("a dropped socket reconnects with backoff and resyncs open threads", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock } });
    const states: ConnectionState[] = [];
    client.on("connectionState", (s) => states.push(s));
    await client.connect();
    await flush();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);
    await thread.load();

    server.dropSockets(false);
    await flush();
    expect(client.connection.getState()).toBe("reconnecting");

    server.agentReply(conversation.id, "sent while you were away");
    server.allowSockets();
    clock.advance(1000);
    await flush(10);

    expect(client.connection.getState()).toBe("connected");
    expect(states).toContain("reconnecting");
    expect(thread.state.getState().messages.at(-1)?.body).toBe("sent while you were away");
  });

  test("a silent socket is replaced after the idle timeout", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock, idleTimeoutMs: 75_000 } });
    await client.connect();
    await flush();
    const tickets = () => server.requests.filter((r) => r.path === "/v1/portal/ws-ticket").length;
    expect(tickets()).toBe(1);
    clock.advance(75_001);
    clock.advance(1000);
    await flush(10);
    expect(tickets()).toBe(2);
    expect(client.connection.getState()).toBe("connected");
  });

  test("heartbeats keep the socket alive and are not surfaced", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock } });
    const events: unknown[] = [];
    client.on("message", (m) => events.push(m));
    await client.connect();
    await flush();
    for (let i = 0; i < 4; i++) {
      clock.advance(30_000);
      server.push({ event: "heartbeat" });
    }
    await flush();
    expect(server.requests.filter((r) => r.path === "/v1/portal/ws-ticket")).toHaveLength(1);
    expect(events).toHaveLength(0);
  });
});

describe("shutdown", () => {
  test("closes the socket and rejects later calls", async () => {
    const { client, server } = setup();
    await client.connect();
    await flush();
    client.shutdown();
    expect(server.openSockets).toBe(0);
    expect(client.connection.getState()).toBe("idle");
    expect(client.customer.getState()).toBeNull();
    await expect(client.listConversations()).rejects.toMatchObject({ code: "shutdown" });
    await expect(client.connect()).rejects.toMatchObject({ code: "shutdown" });
  });
});

describe("unread and read state", () => {
  test("connect loads the unread total and agent replies raise it", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    server.agentReply(id, "one");
    await client.connect();
    await flush();
    expect(client.unread.getState()).toEqual({ total: 1, conversations: 1 });

    await client.refreshConversations({ status: "any" });
    expect(client.conversations.getState().items[0]?.unreadCount).toBe(1);
    server.agentReply(id, "two");
    expect(client.unread.getState()).toEqual({ total: 2, conversations: 1 });
    expect(client.conversations.getState().items[0]?.unreadCount).toBe(2);
  });

  test("markRead clears the conversation and uses the server total", async () => {
    const { client, server } = setup();
    const a = server.seedConversation("A", "a");
    const b = server.seedConversation("B", "b");
    server.agentReply(a, "for a");
    server.agentReply(b, "for b");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    await flush();
    const thread = client.thread(a);
    await thread.load();
    await thread.markRead();
    expect(client.unread.getState()).toEqual({ total: 1, conversations: 1 });
    expect(client.conversations.getState().items.find((c) => c.id === a)?.unreadCount).toBe(0);
    const call = server.requests.find((r) => r.path.endsWith(":markRead"));
    expect((call?.body as { message_id?: string }).message_id).toBe(server.storedMessages(a).at(-1)?.id);
    expect(server.requests.some((r) => r.path.includes("/conversations?"))).toBe(false);
  });

  test("the customer's own reply counts as reading the conversation", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    server.agentReply(id, "question?");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    await flush();
    await client.thread(id).send({ body: "answer" });
    await flush();
    expect(client.unread.getState().total).toBe(0);
    expect(server.unreadTotal()).toBe(0);
  });

  test("a read in another session clears the badge here", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    server.agentReply(id, "hi");
    await client.connect();
    await flush();
    expect(client.unread.getState().total).toBe(1);
    await server.fetch(`${server.baseUrl}/v1/portal/auth/token-exchange`, { method: "POST", body: "{}" })
      .then((r) => r.json())
      .then((s: { portal_session_token: string }) =>
        server.fetch(`${server.baseUrl}/v1/portal/conversations/${server.threadIdFor(id)}:markRead`, {
          method: "POST",
          headers: { Authorization: `Bearer ${s.portal_session_token}` },
          body: "{}",
        }),
      );
    await flush();
    expect(client.unread.getState().total).toBe(0);
  });
});

describe("seen by an agent", () => {
  test("a conversation carries the agents' read position from the server", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    expect(client.conversations.getState().items[0]?.agentLastReadAt).toBeUndefined();

    const at = server.agentReads(id);
    await client.refreshConversations({ status: "any" });
    expect(client.conversations.getState().items[0]?.agentLastReadAt?.toISOString()).toBe(at);
  });

  test("an agent reading updates the conversation live without a request", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    await flush();
    const updates: string[] = [];
    client.on("conversationUpdated", (c) => updates.push(c.id));
    const before = server.requests.length;

    const at = server.agentReads(id);
    await flush();
    expect(client.conversations.getState().items.find((c) => c.id === id)?.agentLastReadAt?.toISOString()).toBe(at);
    expect(updates).toEqual([id]);
    expect(server.requests.length).toBe(before);
  });

  test("an agent reading leaves the customer's unread count alone", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    server.agentReply(id, "hi");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    await client.refreshUnread();
    await flush();

    server.agentReads(id);
    await flush();
    expect(client.unread.getState().total).toBe(1);
    expect(client.conversations.getState().items.find((c) => c.id === id)?.unreadCount).toBe(1);
  });

  test("an older or malformed agent read never moves the position back", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    await client.connect();
    await client.refreshConversations({ status: "any" });
    await flush();
    const at = server.agentReads(id);
    await flush();

    const threadId = server.threadIdFor(id);
    for (const lastReadAt of ["2000-01-01T00:00:00.000Z", "nonsense", undefined]) {
      server.push({
        event: "conversation.read",
        conversationId: threadId,
        ticketId: id,
        conversationReadEvent: { conversationId: threadId, ticketId: id, readerType: "agent", lastReadAt },
      });
    }
    await flush();
    expect(client.conversations.getState().items.find((c) => c.id === id)?.agentLastReadAt?.toISOString()).toBe(at);
  });
});

describe("catch-up and context", () => {
  test("after a reconnect a loaded thread fetches only what it missed", async () => {
    const clock = new ManualClock();
    const { client, server } = setup({ now: () => clock.now(), client: { clock } });
    await client.connect();
    await flush();
    const { conversation } = await client.startConversation({ subject: "S", body: "B" });
    const thread = client.thread(conversation.id);
    await thread.load();

    server.dropSockets(false);
    await flush();
    server.agentReply(conversation.id, "missed one");
    server.agentReply(conversation.id, "missed two");
    server.allowSockets();
    clock.advance(1000);
    await flush(10);

    expect(thread.state.getState().messages.map((m) => m.body)).toEqual(["B", "missed one", "missed two"]);
    const catchUp = server.requests.filter((r) => r.path.includes("afterMessageId="));
    expect(catchUp).toHaveLength(1);
  });

  test("start sends context and the conversation carries it", async () => {
    const { client, server } = setup();
    await client.connect();
    const { conversation } = await client.startConversation({
      subject: "S",
      body: "B",
      context: { workspace: "acme" },
    });
    const create = server.requests.find((r) => r.method === "POST" && r.path === "/v1/portal/tickets");
    expect((create?.body as { context: Record<string, string> }).context).toEqual({ workspace: "acme" });
    expect(conversation.context).toEqual({ workspace: "acme" });
  });
});
