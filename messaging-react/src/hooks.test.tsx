import { afterEach, describe, expect, test } from "bun:test";
import type { Message, OsewaMessaging } from "@osewa/messaging";
import { createFakeMessaging, type FakeMessaging } from "@osewa/messaging/testing";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import {
  useComposer,
  useConnectionState,
  useConversations,
  useMarkReadWhenVisible,
  useMessages,
  useStartConversation,
  useUnreadCount,
} from "./hooks.ts";
import { useMediaUrl } from "./media.ts";
import { groupMessages } from "./presentation.ts";

const opened: OsewaMessaging[] = [];

function setup(): FakeMessaging {
  const fake = createFakeMessaging({ client: { random: () => 0.5 } });
  opened.push(fake.client);
  return fake;
}

afterEach(() => {
  cleanup();
  while (opened.length) opened.pop()?.shutdown();
});

describe("hooks", () => {
  test("useConnectionState connects on mount", async () => {
    const { client } = setup();
    const { result } = renderHook(() => useConnectionState(client));
    await waitFor(() => expect(result.current).toBe("connected"));
  });

  test("useConversations loads the list and follows realtime updates", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("Seating chart", "hi");
    const { result } = renderHook(() => useConversations(client, { status: "any" }));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items.map((c) => c.subject)).toEqual(["Seating chart"]);
    await waitFor(() => expect(client.connection.getState()).toBe("connected"));

    act(() => {
      server.agentReply(id, "We fixed it");
    });
    await waitFor(() => expect(result.current.items[0]?.lastMessage?.body).toBe("We fixed it"));
  });

  test("useStartConversation, useMessages and useComposer drive a whole thread", async () => {
    const { client, server } = setup();
    const start = renderHook(() => useStartConversation(client));
    let conversationId = "";
    await act(async () => {
      const started = await start.result.current.start({ subject: "Export", body: "It spins" });
      conversationId = started?.conversation.id ?? "";
    });
    expect(conversationId).not.toBe("");

    const messages = renderHook(() => useMessages(client, conversationId));
    const composer = renderHook(() => useComposer(client, conversationId));
    await waitFor(() => expect(messages.result.current.loaded).toBe(true));

    await act(async () => {
      await composer.result.current.send("Here is more detail");
    });
    await waitFor(() =>
      expect(messages.result.current.messages.map((m) => m.body)).toEqual(["It spins", "Here is more detail"]),
    );

    act(() => {
      server.agentTyping(conversationId, true);
    });
    await waitFor(() => expect(messages.result.current.typing).toHaveLength(1));
    act(() => {
      server.agentReply(conversationId, "Thanks, on it");
    });
    await waitFor(() => expect(messages.result.current.messages.at(-1)?.body).toBe("Thanks, on it"));
    expect(messages.result.current.typing).toHaveLength(0);
  });

  test("useComposer reports a failed send and retry recovers it", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    const messages = renderHook(() => useMessages(client, id));
    const composer = renderHook(() => useComposer(client, id));
    await waitFor(() => expect(messages.result.current.loaded).toBe(true));

    server.failNext("POST", /\/messages$/, 503, { error: "unavailable" });
    await act(async () => {
      await composer.result.current.send({ body: "flaky", clientMessageId: "cm-1" });
    });
    expect(composer.result.current.error).not.toBeNull();
    expect(messages.result.current.messages.at(-1)?.status).toBe("failed");

    await act(async () => {
      await composer.result.current.retry("cm-1");
    });
    expect(messages.result.current.messages.at(-1)?.status).toBe("sent");
    expect(composer.result.current.error).toBeNull();
  });

  test("useComposer ignores an empty message", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    const composer = renderHook(() => useComposer(client, id));
    await act(async () => {
      expect(await composer.result.current.send("   ")).toBeUndefined();
    });
    expect(server.requests.some((r) => r.method === "POST" && r.path.endsWith("/messages"))).toBe(false);
  });

  test("useMessages with no conversation is empty and makes no requests", () => {
    const { client, server } = setup();
    const { result } = renderHook(() => useMessages(client, null));
    expect(result.current.messages).toEqual([]);
    expect(server.requests.filter((r) => r.path.includes("/messages"))).toHaveLength(0);
  });
});

describe("groupMessages", () => {
  const at = (iso: string) => new Date(iso);
  const msg = (id: string, sender: Message["senderType"], name: string, iso: string): Message => ({
    id,
    conversationId: "c",
    senderType: sender,
    senderName: name,
    body: id,
    createdAt: at(iso),
    attachments: [],
    status: "sent",
    isAI: false,
  });

  test("groups consecutive messages from one sender within five minutes, split by day", () => {
    const sections = groupMessages([
      msg("a", "customer", "Ada", "2026-03-01T10:00:00"),
      msg("b", "customer", "Ada", "2026-03-01T10:04:00"),
      msg("c", "customer", "Ada", "2026-03-01T10:20:00"),
      msg("d", "agent", "Grace", "2026-03-01T10:21:00"),
      msg("e", "agent", "Grace", "2026-03-02T09:00:00"),
    ]);
    expect(sections).toHaveLength(2);
    expect(sections[0]?.groups.map((g) => g.messages.map((m) => m.id))).toEqual([["a", "b"], ["c"], ["d"]]);
    expect(sections[1]?.groups.map((g) => g.messages.map((m) => m.id))).toEqual([["e"]]);
  });
});

describe("unread hooks", () => {
  test("useUnreadCount follows replies and useMarkReadWhenVisible clears them", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    const unread = renderHook(() => useUnreadCount(client));
    await waitFor(() => expect(client.connection.getState()).toBe("connected"));
    act(() => {
      server.agentReply(id, "ping");
    });
    await waitFor(() => expect(unread.result.current.total).toBe(1));

    const messages = renderHook(() => useMessages(client, id));
    await waitFor(() => expect(messages.result.current.loaded).toBe(true));
    renderHook(() => useMarkReadWhenVisible(client, id));
    await waitFor(() => expect(unread.result.current.total).toBe(0));
    expect(server.unreadTotal()).toBe(0);
  });

  test("useMarkReadWhenVisible does nothing while disabled", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    server.agentReply(id, "ping");
    const messages = renderHook(() => useMessages(client, id));
    await waitFor(() => expect(messages.result.current.loaded).toBe(true));
    renderHook(() => useMarkReadWhenVisible(client, id, false));
    await new Promise((r) => setTimeout(r, 20));
    expect(server.requests.some((r) => r.path.endsWith(":markRead"))).toBe(false);
  });
});

describe("useMediaUrl", () => {
  test("fetches Osewa media with the session and passes other URLs through", async () => {
    const { client, server } = setup();
    const protectedUrl = `${server.baseUrl}/v1/agents/a1/profile-picture/medium`;
    const media = renderHook(() => useMediaUrl(client, protectedUrl));
    await waitFor(() => expect(media.result.current.src).toBeDefined());
    expect(media.result.current.src?.startsWith("blob:")).toBe(true);
    const call = server.requests.find((r) => r.path.includes("/profile-picture/"));
    expect(call?.authorization?.startsWith("Bearer ")).toBe(true);

    const presigned = renderHook(() => useMediaUrl(client, "https://cdn.example.com/x.png"));
    expect(presigned.result.current).toEqual({ src: "https://cdn.example.com/x.png", loading: false, error: null });
  });
});
