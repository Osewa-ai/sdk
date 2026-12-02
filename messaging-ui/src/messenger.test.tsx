import { afterEach, describe, expect, test } from "bun:test";
import type { OsewaMessaging } from "@osewa/messaging";
import { createFakeMessaging, type FakeMessaging } from "@osewa/messaging/testing";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import type { MessageProps } from "./context.tsx";
import { OsewaFloatingMessenger, OsewaMessenger } from "./components/Messenger.tsx";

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

async function expectAccessible(container: Element) {
  const result = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  const summary = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary).toEqual([]);
}

describe("OsewaMessenger", () => {
  test("starts a conversation, sends, and shows agent replies and typing", async () => {
    const { client, server } = setup();
    const { container } = render(<OsewaMessenger client={client} locale="en" context={{ workspace: "acme" }} />);

    await screen.findByText("No conversations yet");
    await expectAccessible(container);
    fireEvent.click(screen.getAllByRole("button", { name: "New conversation" })[0] as HTMLElement);

    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Seating chart" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Export **spins** forever" } });
    await expectAccessible(container);
    fireEvent.click(screen.getByRole("button", { name: "Start conversation" }));

    await screen.findByRole("heading", { name: "Seating chart" });
    const log = await screen.findByRole("log");
    await within(log).findByText("spins");
    expect(within(log).getByText("spins").tagName).toBe("STRONG");
    const id = server.conversationIds()[0] as string;
    const create = server.requests.find((r) => r.method === "POST" && r.path === "/v1/portal/tickets");
    expect((create?.body as { context: Record<string, string> }).context).toEqual({ workspace: "acme" });

    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "Any update?" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await within(log).findByText("Any update?");
    expect((input as HTMLTextAreaElement).value).toBe("");

    await waitFor(() => expect(client.connection.getState()).toBe("connected"));
    act(() => server.agentTyping(id, true));
    await screen.findByText("Grace from Support is typing…");
    act(() => {
      server.agentReply(id, "Fixed, try again");
    });
    await within(log).findByText("Fixed, try again");
    expect(screen.queryByText("Grace from Support is typing…")).toBeNull();
    await expectAccessible(container);
  });

  test("opening a conversation with unread replies marks it read", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("Billing", "Charged twice?");
    server.agentReply(id, "Refunded");
    render(<OsewaMessenger client={client} locale="en" />);

    const row = await screen.findByRole("button", { name: /Billing/ });
    expect(within(row).getByLabelText("1 unread")).toBeTruthy();
    fireEvent.click(row);
    await screen.findByText("Refunded");
    await waitFor(() => expect(server.unreadTotal()).toBe(0));
    await waitFor(() => expect(client.unread.getState().total).toBe(0));
  });

  test("shows Seen under the customer's last message an agent has read", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("Billing", "Charged twice?");
    render(<OsewaMessenger client={client} locale="en" />);

    fireEvent.click(await screen.findByRole("button", { name: /Billing/ }));
    const log = await screen.findByRole("log");
    await within(log).findByText("Charged twice?");
    expect(within(log).queryByText("Seen")).toBeNull();

    await waitFor(() => expect(client.connection.getState()).toBe("connected"));
    act(() => {
      server.agentReads(id);
    });
    const seen = await within(log).findByText("Seen");
    expect(seen.className).toBe("osw-seen");
    expect(seen.closest(".osw-message")?.textContent).toContain("Charged twice?");

    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "Still waiting" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await within(log).findByText("Still waiting");
    await waitFor(() => expect(server.storedMessages(id).length).toBe(2));
    expect(within(log).getAllByText("Seen").length).toBe(1);
    expect(within(log).getByText("Seen").closest(".osw-message")?.textContent).toContain("Charged twice?");

    act(() => {
      server.agentReply(id, "Refunded");
    });
    await within(log).findByText("Refunded");
    await waitFor(() =>
      expect(within(log).getByText("Seen").closest(".osw-message")?.textContent).toContain("Still waiting"),
    );
  });

  test("the Seen label follows the language", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("Factura", "¿Cobro doble?");
    server.agentReads(id);
    render(<OsewaMessenger client={client} locale="es" />);

    fireEvent.click(await screen.findByRole("button", { name: /Factura/ }));
    const log = await screen.findByRole("log");
    await within(log).findByText("Visto");
  });

  test("a failed send can be retried from the bubble", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    render(<OsewaMessenger client={client} locale="en" initialView={{ screen: "thread", conversationId: id }} />);
    await screen.findByText("B");

    server.failNext("POST", /\/messages$/, 503, { error: "unavailable" });
    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "flaky" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText("Not sent");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText("Not sent")).toBeNull());
    expect(server.storedMessages(id).map((m) => m.body)).toEqual(["B", "flaky"]);
  });

  test("Shift+Enter adds a line instead of sending", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    render(<OsewaMessenger client={client} locale="en" initialView={{ screen: "thread", conversationId: id }} />);
    await screen.findByText("B");
    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "line one" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(server.storedMessages(id)).toHaveLength(1);
  });

  test("speaks Spanish", async () => {
    const { client } = setup();
    render(<OsewaMessenger client={client} locale="es-MX" />);
    await screen.findByText("Aún no hay conversaciones");
    expect(screen.getAllByRole("button", { name: "Nueva conversación" }).length).toBeGreaterThan(0);
  });

  test("takes its language from the client's locale unless the locale prop says otherwise", async () => {
    const fake = createFakeMessaging({ client: { random: () => 0.5, locale: "es" } });
    opened.push(fake.client);
    const first = render(<OsewaMessenger client={fake.client} />);
    await screen.findByText("Aún no hay conversaciones");
    first.unmount();
    render(<OsewaMessenger client={fake.client} locale="en" />);
    expect(screen.queryByText("Aún no hay conversaciones")).toBeNull();
  });

  test("string overrides win over the built-in language", async () => {
    const { client } = setup();
    render(<OsewaMessenger client={client} locale="en" strings={{ conversationsEmpty: "Nothing here, friend" }} />);
    await screen.findByText("Nothing here, friend");
  });

  test("a custom Message component replaces the bubble", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "hello");
    const Custom = ({ message }: MessageProps) => <div data-testid="custom">{message.body.toUpperCase()}</div>;
    render(
      <OsewaMessenger
        client={client}
        locale="en"
        components={{ Message: Custom }}
        initialView={{ screen: "thread", conversationId: id }}
      />,
    );
    expect((await screen.findByTestId("custom")).textContent).toBe("HELLO");
  });

  test("message bodies cannot inject markup", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", '<img src=x onerror="alert(1)"> [x](javascript:alert(1))');
    const { container } = render(
      <OsewaMessenger client={client} locale="en" initialView={{ screen: "thread", conversationId: id }} />,
    );
    await screen.findByRole("log");
    await waitFor(() => expect(container.querySelector(".osw-bubble")).not.toBeNull());
    expect(container.querySelector(".osw-bubble img")).toBeNull();
    expect(container.querySelector('.osw-bubble a[href^="javascript"]')).toBeNull();
  });

  test("theme values become CSS variables on the root", () => {
    const { client } = setup();
    const { container } = render(
      <OsewaMessenger client={client} theme={{ accent: "#9d3f5f", radius: "4px" }} colorScheme="dark" />,
    );
    const root = container.querySelector(".osw-root") as HTMLElement;
    expect(root.style.getPropertyValue("--osw-accent")).toBe("#9d3f5f");
    expect(root.style.getPropertyValue("--osw-radius")).toBe("4px");
    expect(root.getAttribute("data-osw-scheme")).toBe("dark");
  });
});

describe("OsewaFloatingMessenger", () => {
  test("the launcher shows unread, opens a panel, and Escape returns focus", async () => {
    const { client, server } = setup();
    const id = server.seedConversation("S", "B");
    server.agentReply(id, "ping");
    const { container } = render(<OsewaFloatingMessenger client={client} locale="en" />);

    const launcher = await screen.findByRole("button", { name: "Open support, 1 unread" });
    expect(launcher.getAttribute("aria-expanded")).toBe("false");
    launcher.focus();
    fireEvent.click(launcher);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    await within(dialog).findByRole("button", { name: /S/ });
    await expectAccessible(container);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Open support/ }));
  });
});
