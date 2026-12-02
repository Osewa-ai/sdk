import type { OsewaMessaging } from "@osewa/messaging";
import { createFakeMessaging } from "@osewa/messaging/testing";
import {
  groupMessages,
  renderMessageText,
  useComposer,
  useConnectionState,
  useConversations,
  useMarkReadWhenVisible,
  useMessages,
  useUnreadCount,
} from "@osewa/messaging-react";
import { OsewaFloatingMessenger, OsewaMessenger } from "@osewa/messaging-ui";
import { useState } from "react";
import type { UiProps } from "./settings.tsx";

const fake = createFakeMessaging({ customer: { name: "Ada Lovelace", email: "ada@example.com" } });
const seeded = fake.server.seedConversation("CSV export stops at 500 rows", "The export from the reports page stops at 500 rows.");
fake.server.agentReply(seeded, "Thanks Ada, can you tell me which browser you use?");
fake.server.agentReply(seeded, "I checked the logs: the export **timed out**. A fix is rolling out now.", { bot: true });

function AgentConsole({ server }: { server: typeof fake.server }) {
  const [target, setTarget] = useState(seeded);
  const ids = server.conversationIds();
  return (
    <section className="pg-card">
      <h2>Agent side (simulated)</h2>
      <label>
        Conversation{" "}
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          {ids.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <div className="pg-row">
        <button type="button" onClick={() => server.agentTyping(target, true)}>
          Agent starts typing
        </button>
        <button type="button" onClick={() => server.agentReply(target, "Here to help. What else do you need?")}>
          Agent replies
        </button>
        <button type="button" onClick={() => server.agentReply(target, "I *think* that is fixed: see https://status.example.com", { bot: true })}>
          AI replies
        </button>
        <button type="button" onClick={() => server.setStatus(target, "resolved")}>
          Agent solves it
        </button>
        <button type="button" onClick={() => server.dropSockets()}>
          Drop the connection
        </button>
        <button type="button" onClick={() => server.failNext("POST", /\/messages$/, 503, { error: "unavailable" })}>
          Fail the next send
        </button>
      </div>
    </section>
  );
}

function HeadlessExample({ client }: { client: OsewaMessaging }) {
  const { items } = useConversations(client, { status: "any" });
  const unread = useUnreadCount(client);
  const state = useConnectionState(client);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="pg-card">
      <h2>Headless: your own markup on the hooks</h2>
      <p>
        Connection: <b>{state}</b> · Unread: <b>{unread.total}</b>
      </p>
      <ul className="pg-list">
        {items.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setOpen(c.id)}>
              {c.subject} {c.unreadCount > 0 ? `(${c.unreadCount})` : ""}
            </button>
          </li>
        ))}
      </ul>
      {open && <HeadlessThread client={client} id={open} />}
    </section>
  );
}

function HeadlessThread({ client, id }: { client: OsewaMessaging; id: string }) {
  const { messages, typing } = useMessages(client, id);
  const { send, retry } = useComposer(client, id);
  const [draft, setDraft] = useState("");
  useMarkReadWhenVisible(client, id);
  return (
    <div className="pg-thread">
      {groupMessages(messages).map((day) =>
        day.groups.map((g) => (
          <div key={g.key} className="pg-group">
            <b>{g.senderName}</b>
            {g.messages.map((m) => (
              <div key={m.clientMessageId ?? m.id} data-status={m.status}>
                {renderMessageText(m.body)}
                {m.status === "failed" && (
                  <button type="button" onClick={() => void retry(m.clientMessageId as string)}>
                    retry
                  </button>
                )}
              </div>
            ))}
          </div>
        )),
      )}
      {typing.length > 0 && <i>{typing.map((t) => t.name).join(", ")} typing…</i>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
          setDraft("");
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Message" />
        <button type="submit">Send</button>
      </form>
    </div>
  );
}

export function PlaygroundView({ ui }: { ui: UiProps }) {
  return (
    <div className="pg">
      <p className="pg-intro">
        One fake backend, three views of it: the embedded UI kit, your own markup on the hooks, and the floating messenger in the corner. Use
        the agent console to reply, type, solve, drop the connection or fail a send.
      </p>
      <AgentConsole server={fake.server} />
      <div className="pg-grid">
        <section className="pg-card pg-embedded">
          <h2>UI kit: embedded</h2>
          <OsewaMessenger client={fake.client} {...ui} />
        </section>
        <HeadlessExample client={fake.client} />
      </div>
      <OsewaFloatingMessenger client={fake.client} {...ui} context={{ source: "playground" }} />
    </div>
  );
}
