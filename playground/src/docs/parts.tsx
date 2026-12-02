import type { Conversation } from "@osewa/messaging";
import { useMessages } from "@osewa/messaging-react";
import {
  Avatar,
  Badge,
  Composer,
  ConnectionBanner,
  ConversationList,
  Launcher,
  MessageList,
  NewConversation,
  OsewaUIProvider,
  useOsewaUI,
} from "@osewa/messaging-ui";
import { useState } from "react";
import type { ThreadFixture } from "../fixtures.ts";
import type { SectionProps } from "./assembled.tsx";
import { Code, DataTable, MountWhenVisible, Note, PropsTable, Section, Stage, Stages, useOnceConnected } from "./kit.tsx";
import { composerRows, conversationListRows, launcherRows, messageListRows, messengerPanelRows, newConversationRows } from "./props.ts";

function ListDemo() {
  const [last, setLast] = useState("nothing yet");
  return (
    <>
      <div className="docs-frame docs-frame-list">
        <ConversationList onSelect={(c: Conversation) => setLast(`onSelect: ${c.subject}`)} onStart={() => setLast("onStart")} />
      </div>
      <p className="docs-readout">
        Last callback: <code>{last}</code>
      </p>
    </>
  );
}

export function ConversationListSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="conversation-list"
      title="ConversationList"
      lead="The customer's conversations, most recent first: subject, last message, relative time, status and an unread badge. It handles its own loading, error, empty and paging states, and updates in realtime."
    >
      <Stages>
        <Stage label="With unread, awaiting reply and solved conversations">
          <OsewaUIProvider client={fixtures.list.client} {...ui}>
            <ListDemo />
          </OsewaUIProvider>
        </Stage>
        <Stage label="Empty state">
          <OsewaUIProvider client={fixtures.empty.client} {...ui}>
            <ListDemo />
          </OsewaUIProvider>
        </Stage>
      </Stages>
      <Code
        code={`
import { ConversationList } from "@osewa/messaging-ui";

<ConversationList
  filter={{ status: "open" }}
  selectedId={currentId}
  onSelect={(conversation) => navigate(\`/support/\${conversation.id}\`)}
  onStart={() => navigate("/support/new")}
/>;
`}
      />
      <PropsTable rows={conversationListRows} />
    </Section>
  );
}

function ThreadStage({ fixture }: { fixture: ThreadFixture }) {
  const { server, conversationId } = fixture;
  const startTyping = () => server.agentTyping(conversationId, true, { ttlSeconds: 600 });
  useOnceConnected(fixture.client, startTyping);
  return (
    <>
      <div className="docs-frame docs-frame-tall">
        <MessageList conversationId={conversationId} />
        <Composer conversationId={conversationId} />
      </div>
      <div className="docs-actions">
        <button type="button" onClick={startTyping}>
          Agent starts typing
        </button>
        <button type="button" onClick={() => server.agentReply(conversationId, "The fix is live. Could you try the export again?")}>
          Agent replies
        </button>
        <button type="button" onClick={() => server.failNext("POST", /\/messages$/, 503, { error: "unavailable" })}>
          Fail the next send
        </button>
      </div>
    </>
  );
}

export function MessageListSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="message-list"
      title="MessageList"
      lead="The thread: messages grouped by day and by sender, with avatars, an AI tag, attachments, a typing indicator, a Seen label on the last message an agent has read or answered, and sending and failed states with retry and discard. It keeps the scroll position pinned to the latest message, offers a jump button when you scroll up, loads earlier messages on request and marks the conversation read while visible."
    >
      <Stage label="Live: two days of history, an AI reply, a send that failed and an agent typing. Shown with a Composer so you can send.">
        <OsewaUIProvider client={fixtures.thread.client} {...ui}>
          <ThreadStage fixture={fixtures.thread} />
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { Composer, MessageList } from "@osewa/messaging-ui";

<div className="thread">
  <MessageList conversationId={conversationId} />
  <Composer conversationId={conversationId} />
</div>;

.thread {
  display: flex;
  flex-direction: column;
  height: 560px;
}
`}
      />
      <PropsTable rows={messageListRows} />
      <Note>
        The list scrolls inside itself, so its parent needs a bounded height and <code>display: flex; flex-direction: column</code>. Message text
        supports bold, italics, inline code, code blocks and links.
      </Note>
    </Section>
  );
}

function SentCount({ conversationId }: { conversationId: string }) {
  const { client } = useOsewaUI();
  const { messages } = useMessages(client, conversationId);
  const mine = messages.filter((m) => m.senderType === "customer");
  const last = mine[mine.length - 1];
  return (
    <p className="docs-readout">
      Last message in the conversation from you: <code>{last ? last.body : "none"}</code>
    </p>
  );
}

export function ComposerSection({ fixtures, ui }: SectionProps) {
  const id = fixtures.composer.conversationId;
  return (
    <Section
      id="composer"
      title="Composer"
      lead="The message box for one conversation. Enter sends and Shift+Enter adds a line. Files can be attached with the button, by dropping them or by pasting, and typing notifications are sent for you. Sends are optimistic: the message appears in MessageList at once."
    >
      <OsewaUIProvider client={fixtures.composer.client} {...ui}>
        <Stages>
          <Stage label="Default">
            <div className="docs-frame">
              <Composer conversationId={id} />
            </div>
          </Stage>
          <Stage label="allowAttachments={false}">
            <div className="docs-frame">
              <Composer conversationId={id} allowAttachments={false} />
            </div>
          </Stage>
          <Stage label="disabled">
            <div className="docs-frame">
              <Composer conversationId={id} disabled />
            </div>
          </Stage>
        </Stages>
        <SentCount conversationId={id} />
      </OsewaUIProvider>
      <Code
        code={`
import { Composer } from "@osewa/messaging-ui";

<Composer conversationId={conversationId} disabled={conversation.status === "solved"} />;
`}
      />
      <PropsTable rows={composerRows} />
    </Section>
  );
}

function StarterDemo() {
  const [started, setStarted] = useState<Conversation | null>(null);
  const [round, setRound] = useState(0);
  if (started) {
    return (
      <div className="docs-frame docs-frame-form docs-frame-centered">
        <p className="docs-readout">
          onStarted: <code>{`#${started.ticketNumber} ${started.subject}`}</code>
        </p>
        <button
          type="button"
          className="osw-button"
          onClick={() => {
            setStarted(null);
            setRound((n) => n + 1);
          }}
        >
          Start another
        </button>
      </div>
    );
  }
  return (
    <div className="docs-frame docs-frame-form">
      <NewConversation key={round} onStarted={setStarted} context={{ source: "component-docs" }} defaultSubject="Question about my plan" />
    </div>
  );
}

export function NewConversationSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="new-conversation"
      title="NewConversation"
      lead="The form that starts a conversation: a subject, a first message and optional attachments. The subject field takes focus when the form mounts."
    >
      <Stage label="Live: fill in a message and start a conversation on the fake.">
        <OsewaUIProvider client={fixtures.starter.client} {...ui}>
          <MountWhenVisible placeholder={<div className="docs-frame docs-frame-form docs-frame-centered">The form mounts when it scrolls into view.</div>}>
            <StarterDemo />
          </MountWhenVisible>
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { NewConversation } from "@osewa/messaging-ui";

<NewConversation
  defaultSubject="Question about my plan"
  context={{ workspace: "acme", page: location.pathname }}
  onStarted={(conversation) => navigate(\`/support/\${conversation.id}\`)}
/>;
`}
      />
      <PropsTable rows={newConversationRows} />
    </Section>
  );
}

function LauncherDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="docs-launchers">
      <Launcher open={open} onToggle={() => setOpen((v) => !v)} />
      <span className="docs-readout">
        open: <code>{String(open)}</code>
      </span>
    </div>
  );
}

export function LauncherSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="launcher"
      title="Launcher"
      lead="The round button that toggles the messenger. It shows the total unread count while closed and names it in its accessible label. OsewaFloatingMessenger renders one for you; use it directly only when you build your own panel."
    >
      <Stage label="Live: the badge is the unread total on the fake. Click to toggle.">
        <OsewaUIProvider client={fixtures.launcher.client} {...ui}>
          <LauncherDemo />
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { Launcher } from "@osewa/messaging-ui";

const [open, setOpen] = useState(false);

<Launcher open={open} onToggle={() => setOpen((v) => !v)} />;
`}
      />
      <PropsTable rows={launcherRows} />
    </Section>
  );
}

function BannerDemo({ onDrop, onRestore }: { onDrop: () => void; onRestore: () => void }) {
  const state = useOnceConnected(useOsewaUI().client, onDrop);
  return (
    <>
      <div className="docs-frame docs-frame-banner">
        <ConnectionBanner />
      </div>
      <p className="docs-readout">
        Connection state: <code>{state}</code>
      </p>
      <div className="docs-actions">
        <button type="button" onClick={onDrop}>
          Drop the connection
        </button>
        <button type="button" onClick={onRestore}>
          Let it reconnect
        </button>
      </div>
    </>
  );
}

export function ConnectionBannerSection({ fixtures, ui }: SectionProps) {
  const { server } = fixtures.banner;
  return (
    <Section
      id="connection-banner"
      title="ConnectionBanner"
      lead="A status line that appears while the realtime connection is reconnecting or the browser is offline, and renders nothing otherwise. Messenger already includes it under the header."
    >
      <Stage label="Live: the fake has dropped the socket and is refusing new ones, so the client keeps reconnecting.">
        <OsewaUIProvider client={fixtures.banner.client} {...ui}>
          <BannerDemo onDrop={() => server.dropSockets(false)} onRestore={() => server.allowSockets()} />
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { ConnectionBanner } from "@osewa/messaging-ui";

<ConnectionBanner />;
`}
      />
      <Note>
        No props. It reads the connection state from the provider's client. After you allow sockets again the banner clears on the client's next
        retry, which backs off between attempts.
      </Note>
    </Section>
  );
}

const helperRows: { name: string; signature: string; description: string }[] = [
  { name: "useOsewaUI", signature: "() => { client, locale, strings, components }", description: "Reads the provider's context. Throws outside a provider." },
  { name: "Avatar", signature: "(props: AvatarProps) => JSX", description: "Sender avatar: image, initials or the AI spark. Honors the Avatar override." },
  { name: "Badge", signature: "({ count, label }) => JSX | null", description: "Unread badge. Renders nothing at zero and 99+ above 99." },
  { name: "AttachmentDrafts", signature: "({ files, onRemove }) => JSX | null", description: "The list of files waiting to be sent, each with a remove button." },
  { name: "useAttachmentDrafts", signature: "() => { files, add, remove, clear }", description: "State for a list of files to attach, for a custom composer." },
  { name: "themeStyle", signature: "(theme?: Theme) => CSSProperties", description: "Turns a Theme into --osw-* variables, for an element of your own." },
  { name: "resolveStrings", signature: "(locale: string, overrides?: Partial<Strings>) => Strings", description: "The built-in strings for a locale with your overrides applied." },
  { name: "builtInStrings", signature: "Record<string, Strings>", description: "The built-in string sets, keyed by language: en and es." },
  { name: "statusLabel", signature: "(status: ConversationStatus, strings: Strings) => string", description: "The label for open, awaiting_reply or solved." },
  { name: "initials", signature: "(name: string) => string", description: "Up to two uppercase initials, or ? for an empty name." },
  { name: "formatTime", signature: "(date: Date, locale: string) => string", description: "Hour and minute in the locale's format." },
  { name: "formatDay", signature: "(date: Date, locale: string, strings: Strings, now?: Date) => string", description: "Today, Yesterday, a weekday, or a date." },
  { name: "formatRelative", signature: "(date: Date, locale: string, now?: Date) => string", description: "Short relative time, as used in the conversation list." },
  { name: "formatBytes", signature: "(bytes: number) => string", description: "A file size in B, KB or MB." },
];

export function BuildingBlocksSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="building-blocks"
      title="Building blocks"
      lead="Smaller exports for building your own panel or your own versions of the components above: MessengerPanel, the avatar and badge, and the formatting helpers the kit uses."
    >
      <Stage label="Live: Avatar for an agent and for the AI agent, and Badge at 3 and 120.">
        <OsewaUIProvider client={fixtures.launcher.client} {...ui}>
          <div className="docs-blocks">
            <Avatar name="Grace Hopper" isAI={false} size={36} />
            <Avatar name="AI assistant" isAI size={36} />
            <Badge count={3} label="3 unread" />
            <Badge count={120} label="120 unread" />
          </div>
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { MessengerPanel, OsewaUIProvider } from "@osewa/messaging-ui";

const [open, setOpen] = useState(false);

<OsewaUIProvider client={osewa}>
  <button onClick={() => setOpen(true)}>Contact support</button>
  <MessengerPanel open={open} onOpenChange={setOpen} launcher={false} position="bottom-left" />
</OsewaUIProvider>;
`}
      />
      <PropsTable caption="MessengerPanel: the floating panel without its own provider. Also takes every messenger option." rows={messengerPanelRows} />
      <DataTable
        caption="Helpers"
        columns={["Export", "Signature", "Description"]}
        rows={helperRows.map((row) => ({
          key: row.name,
          cells: [<code>{row.name}</code>, <code className="docs-type">{row.signature}</code>, row.description],
        }))}
      />
    </Section>
  );
}
