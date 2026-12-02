import { describe, expect, test } from "bun:test";
import type { Message } from "@osewa/messaging";
import { lastSeenMessageId } from "./presentation.ts";

function message(id: string, senderType: Message["senderType"], minute: number, status: Message["status"] = "sent"): Message {
  return {
    id,
    conversationId: "c1",
    senderType,
    senderName: senderType,
    body: id,
    createdAt: new Date(Date.UTC(2026, 0, 1, 10, minute)),
    attachments: [],
    status,
    isAI: senderType === "bot",
  };
}

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 10, minute));

describe("lastSeenMessageId", () => {
  test("nothing is seen before an agent reads or replies", () => {
    const messages = [message("m1", "customer", 0), message("m2", "customer", 1)];
    expect(lastSeenMessageId(messages, undefined)).toBeUndefined();
    expect(lastSeenMessageId([], at(5))).toBeUndefined();
  });

  test("the last customer message at or before the read position is seen", () => {
    const messages = [message("m1", "customer", 0), message("m2", "customer", 2), message("m3", "customer", 4)];
    expect(lastSeenMessageId(messages, at(2))).toBe("m2");
    expect(lastSeenMessageId(messages, at(3))).toBe("m2");
    expect(lastSeenMessageId(messages, at(9))).toBe("m3");
  });

  test("a read position before every customer message marks nothing", () => {
    const messages = [message("m1", "customer", 3)];
    expect(lastSeenMessageId(messages, at(1))).toBeUndefined();
  });

  test("a later agent or bot reply means the message was seen", () => {
    expect(lastSeenMessageId([message("m1", "customer", 0), message("a1", "agent", 1)], undefined)).toBe("m1");
    expect(lastSeenMessageId([message("m1", "customer", 0), message("b1", "bot", 1)], undefined)).toBe("m1");
  });

  test("a message sent after the last reply waits for the read position", () => {
    const messages = [message("m1", "customer", 0), message("a1", "agent", 1), message("m2", "customer", 2)];
    expect(lastSeenMessageId(messages, undefined)).toBe("m1");
    expect(lastSeenMessageId(messages, at(1))).toBe("m1");
    expect(lastSeenMessageId(messages, at(2))).toBe("m2");
  });

  test("unsent messages are never seen", () => {
    const messages = [
      message("m1", "customer", 0),
      message("m2", "customer", 1, "sending"),
      message("m3", "customer", 2, "failed"),
    ];
    expect(lastSeenMessageId(messages, at(9))).toBe("m1");
  });
});
