import { test } from "node:test";
import assert from "node:assert/strict";
import { validateApiKeyForBrowser } from "./validateKey.ts";

test("accepts a publishable key", () => {
  assert.doesNotThrow(() => validateApiKeyForBrowser("pk_test_abc123"));
  assert.doesNotThrow(() => validateApiKeyForBrowser("pk_live_abc123"));
});

test("rejects a secret key with a clear message", () => {
  assert.throws(() => validateApiKeyForBrowser("sk_test_abc"), /secret key/i);
  assert.throws(() => validateApiKeyForBrowser("sk_live_abc"), /sk_/);
});

test("rejects a missing key", () => {
  assert.throws(() => validateApiKeyForBrowser(undefined), /required/i);
  assert.throws(() => validateApiKeyForBrowser(""), /required/i);
  assert.throws(() => validateApiKeyForBrowser(null), /required/i);
});

test("rejects a key without the pk_ prefix", () => {
  assert.throws(() => validateApiKeyForBrowser("nope"), /pk_/);
});
