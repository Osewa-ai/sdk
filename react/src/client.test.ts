import { test } from "node:test";
import assert from "node:assert/strict";
import { createOsewaClient } from "./client.ts";

test("embedUrl points at the first-party iframe with the pk", () => {
  const c = createOsewaClient({ publishableKey: "pk_test_abc", baseUrl: "https://w.example.com" });
  assert.equal(c.embedUrl(), "https://w.example.com/v1/widget/embed?pk=pk_test_abc");
});

test("embedUrl forwards identity (user_id + user_hash) when provided", () => {
  const c = createOsewaClient({ publishableKey: "pk_test_abc", baseUrl: "https://w.example.com" });
  assert.equal(
    c.embedUrl("u1", "hash1"),
    "https://w.example.com/v1/widget/embed?pk=pk_test_abc&uid=u1&uhash=hash1",
  );
});

test("baseUrl trailing slashes are normalized", () => {
  const c = createOsewaClient({ publishableKey: "pk_test_abc", baseUrl: "https://w.example.com/" });
  assert.equal(c.baseUrl, "https://w.example.com");
});

test("getConfig fetches /v1/widget/config with the X-Osewa-Key header", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return {
      ok: true,
      json: async () => ({ config: { widget_id: "w1", greeting: "Hi", primary_color: "#abc" } }),
    } as unknown as Response;
  }) as typeof fetch;

  try {
    const c = createOsewaClient({ publishableKey: "pk_test_abc", baseUrl: "https://w.example.com" });
    const cfg = await c.getConfig();
    assert.equal(cfg.greeting, "Hi");
    assert.equal(cfg.primaryColor, "#abc");
    assert.equal(cfg.widgetId, "w1");
    assert.match(calls[0].url, /\/v1\/widget\/config\?pk=pk_test_abc$/);
    assert.equal((calls[0].init.headers as Record<string, string>)["X-Osewa-Key"], "pk_test_abc");
  } finally {
    globalThis.fetch = original;
  }
});

test("createOsewaClient rejects a secret key", () => {
  assert.throws(() => createOsewaClient({ publishableKey: "sk_test_x" }), /secret key/i);
});

test("embedUrl appends &lang when a locale is set", () => {
  const c = createOsewaClient({
    publishableKey: "pk_test_abc",
    baseUrl: "https://w.example.com",
    locale: "es-MX",
  });
  assert.equal(
    c.embedUrl(),
    "https://w.example.com/v1/widget/embed?pk=pk_test_abc&lang=es-MX",
  );
});

test("embedUrl omits &lang when no locale is set", () => {
  const c = createOsewaClient({ publishableKey: "pk_test_abc", baseUrl: "https://w.example.com" });
  assert.ok(!c.embedUrl().includes("lang="));
});

test("portalEmbedUrl appends &lang when a locale is set", () => {
  const c = createOsewaClient({
    publishableKey: "pk_test_abc",
    baseUrl: "https://w.example.com",
    locale: "es",
  });
  assert.equal(c.portalEmbedUrl("tok"), "https://w.example.com/portal-embed/?token=tok&lang=es");
});
