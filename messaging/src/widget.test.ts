import { afterEach, describe, expect, test } from "bun:test";
import { OsewaError } from "./errors.ts";
import { FakeOsewaServer } from "./testing/fake-server.ts";
import { createWidgetMessaging, jwtExpiry, widgetRefreshKey, type WidgetMessaging } from "./widget.ts";

const opened: WidgetMessaging[] = [];

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

function widget(server: FakeOsewaServer, storage: MemoryStorage, extra: Partial<Parameters<typeof createWidgetMessaging>[0]> = {}) {
  const w = createWidgetMessaging({
    baseUrl: server.baseUrl,
    publishableKey: "pk_test_fake",
    storage,
    fetch: server.fetch,
    createSocket: server.createSocket,
    random: () => 0.5,
    ...extra,
  });
  opened.push(w);
  return w;
}

async function flush(times = 5) {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0));
}

afterEach(() => {
  while (opened.length) opened.pop()?.client.shutdown();
});

describe("widget sessions", () => {
  test("an anonymous visitor gets config, a stored refresh token, and the widget socket", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget({ config: { greeting: "Hi there" } });
    const storage = new MemoryStorage();
    const w = widget(server, storage);
    await w.client.connect();
    await flush();
    expect(w.session.config?.greeting).toBe("Hi there");
    expect(w.session.needsContactInfo).toBe(true);
    expect(storage.getItem(widgetRefreshKey("pk_test_fake"))).toMatch(/^fake-widget-refresh-/);
    expect(server.requests.some((r) => r.path === "/v1/widget/ws-ticket")).toBe(true);
    expect(w.client.connection.getState()).toBe("connected");
  });

  test("a returning visitor resumes with the stored refresh token", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget();
    const storage = new MemoryStorage();
    await widget(server, storage).client.connect();
    const stored = storage.getItem(widgetRefreshKey("pk_test_fake"));
    await widget(server, storage).client.connect();
    const second = server.requests.filter((r) => r.path.startsWith("/v1/widget/session"))[1];
    expect((second?.body as { refresh_token?: string }).refresh_token).toBe(stored ?? undefined);
  });

  test("identify swaps the session and reconnects realtime", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget();
    const w = widget(server, new MemoryStorage());
    await w.client.connect();
    await flush();
    const before = w.client.currentSessionToken();
    await w.identify("Ada", "ada@example.com");
    await flush();
    expect(w.client.currentSessionToken()).not.toBe(before);
    expect(w.session.needsContactInfo).toBe(false);
    expect(server.requests.filter((r) => r.path === "/v1/widget/ws-ticket").length).toBe(2);
    const started = await w.client.startConversation({ subject: "Hi", body: "Hello" });
    expect(started.conversation.id).toBe(server.conversationIds()[0] ?? "");
  });

  test("verified identities are sent with the session request", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget();
    await widget(server, new MemoryStorage(), { identity: { userId: "u1", userHash: "h1" } }).client.connect();
    await widget(server, new MemoryStorage(), { identity: { identityToken: "jwt" } }).client.connect();
    const bodies = server.requests.filter((r) => r.path.startsWith("/v1/widget/session")).map((r) => r.body);
    expect(bodies).toEqual([{ user_id: "u1", user_hash: "h1" }, { identity_token: "jwt" }]);
  });

  test("a bad key surfaces the server code", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget({ pk: "pk_other" });
    const err = await widget(server, new MemoryStorage()).client.connect().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OsewaError);
    expect((err as OsewaError).code).toBe("key_invalid");
  });

  test("identify validation errors keep the old session", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget();
    const w = widget(server, new MemoryStorage());
    await w.client.connect();
    const before = w.client.currentSessionToken();
    const err = await w.identify("Ada", "not-an-email").catch((e: unknown) => e);
    expect((err as OsewaError).code).toBe("email_invalid");
    expect(w.client.currentSessionToken()).toBe(before);
  });

  test("the session's thread maps back to its conversation", async () => {
    const server = new FakeOsewaServer();
    server.enableWidget({ needsContactInfo: false });
    const id = server.seedConversation("S", "B");
    const w = widget(server, new MemoryStorage());
    await w.client.connect();
    expect(w.session.threadId).toBe(server.threadIdFor(id));
    expect(await w.client.conversationIdForThread(w.session.threadId)).toBe(id);
  });
});

describe("jwtExpiry", () => {
  test("reads exp from a JWT and ignores anything else", () => {
    const payload = btoa(JSON.stringify({ exp: 1_750_000_000 })).replace(/=+$/, "");
    expect(jwtExpiry(`x.${payload}.y`)).toBe(1_750_000_000_000);
    expect(jwtExpiry("opaque")).toBeNull();
  });
});
