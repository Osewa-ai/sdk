import { test } from "node:test";
import assert from "node:assert/strict";
import { widgetStrings, resolveLocale, primarySubtag } from "./i18n.ts";

test("primarySubtag extracts the lowercased primary language subtag", () => {
  assert.equal(primarySubtag("es-MX"), "es");
  assert.equal(primarySubtag("EN-us"), "en");
  assert.equal(primarySubtag(""), "");
  assert.equal(primarySubtag(undefined), "");
});

test("widgetStrings returns Spanish for es* and English for everything else", () => {
  assert.equal(widgetStrings("es").chatTitle, "Chat de soporte");
  assert.equal(widgetStrings("es-419").openPortal, "Abrir portal de soporte");
  assert.equal(widgetStrings("en-US").chatTitle, "Support chat");
  assert.equal(widgetStrings("").closeChat, "Close support chat");
  assert.equal(widgetStrings(undefined).portalTitle, "Support portal");
  assert.equal(widgetStrings("fr").chatTitle, "Support chat");
});

test("resolveLocale prefers the explicit value", () => {
  assert.equal(resolveLocale("es"), "es");
  assert.equal(resolveLocale("en-GB"), "en-GB");
});
