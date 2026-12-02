import type { Conversation } from "@osewa/messaging";
import {
  Composer,
  ConversationList,
  MessageList,
  Messenger,
  OsewaFloatingMessenger,
  OsewaMessenger,
  OsewaUIProvider,
  type MessengerView,
} from "@osewa/messaging-ui";
import { useState } from "react";
import type { DocsFixtures } from "../fixtures.ts";
import type { UiProps } from "../settings.tsx";
import { Code, Note, PropsTable, Section, Stage } from "./kit.tsx";
import { floatingOnlyRows, messengerRows, osewaMessengerOnlyRows, providerOnlyRows, uiOptionRows } from "./props.ts";

export interface SectionProps {
  fixtures: DocsFixtures;
  ui: UiProps;
}

export function Overview() {
  return (
    <Section
      id="overview"
      title="Overview"
      lead={
        <>
          <code>@osewa/messaging-ui</code> is a set of themable React components for in-app support conversations, built on the{" "}
          <code>@osewa/messaging-react</code> hooks. Every example on this page is the real package running against the in-memory fake
          from <code>@osewa/messaging/testing</code>: no network and no Osewa account.
        </>
      }
    >
      <Code
        code={`
npm install @osewa/messaging @osewa/messaging-react @osewa/messaging-ui
`}
      />
      <Code
        code={`
import { createOsewaMessaging } from "@osewa/messaging";
import { OsewaFloatingMessenger } from "@osewa/messaging-ui";
import "@osewa/messaging-ui/styles.css";

const osewa = createOsewaMessaging({
  baseUrl: "https://acme.osewa.ai",
  getIdentityToken: () => fetch("/api/support-token").then((r) => r.text()),
});

export function Support() {
  return <OsewaFloatingMessenger client={osewa} />;
}
`}
      />
      <ul className="docs-levels">
        <li>
          <b>Drop in.</b> <code>OsewaFloatingMessenger</code> and <code>OsewaMessenger</code> are complete: one component, one stylesheet.
        </li>
        <li>
          <b>Compose.</b> Wrap your layout in <code>OsewaUIProvider</code> and place <code>ConversationList</code>, <code>MessageList</code>,{" "}
          <code>Composer</code> and the rest where you want them.
        </li>
        <li>
          <b>Customize.</b> Theme with CSS variables, override any string, and swap the message, avatar and empty state components.
        </li>
      </ul>
      <Note>
        The theme, scheme and language switches at the top of the page apply to every example. To build your own tests on the same fake, see{" "}
        <code>createFakeMessaging</code> in <code>@osewa/messaging/testing</code>.
      </Note>
    </Section>
  );
}

export function FloatingMessengerSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="osewa-floating-messenger"
      title="OsewaFloatingMessenger"
      lead="A launcher button fixed to a corner of the viewport that opens the full messenger in a panel. It includes its own provider, so it is the only component most apps need. On screens up to 480px wide the open panel fills the viewport."
    >
      <Stage label="Live: the launcher shows the unread count. Open it, read a conversation, press Escape to close.">
        <div className="docs-viewport">
          <p>Your app</p>
          <OsewaFloatingMessenger client={fixtures.floating.client} {...ui} context={{ source: "component-docs" }} />
        </div>
      </Stage>
      <Code
        code={`
import { OsewaFloatingMessenger } from "@osewa/messaging-ui";
import "@osewa/messaging-ui/styles.css";

<OsewaFloatingMessenger
  client={osewa}
  theme={{ accent: "#0f766e", radius: "14px" }}
  colorScheme="auto"
  position="bottom-right"
  context={{ workspace: "acme", plan: "pro" }}
/>;
`}
      />
      <PropsTable caption="Floating panel" rows={floatingOnlyRows} />
      <PropsTable caption="UI options, shared with OsewaMessenger and OsewaUIProvider" rows={uiOptionRows} />
      <PropsTable caption="Messenger options, shared with OsewaMessenger and Messenger" rows={messengerRows} />
      <Note>
        The panel supplies its own <code>onClose</code>, so a value you pass is ignored here: use <code>onOpenChange</code>. While open, the
        panel is a <code>role="dialog"</code> that takes focus, closes on Escape and returns focus to where it was.
      </Note>
    </Section>
  );
}

export function OsewaMessengerSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="osewa-messenger"
      title="OsewaMessenger"
      lead="The same messenger without the launcher and panel, for a support page or a sidebar in your own layout. It fills its container, so give it a height through className."
    >
      <Stage label="Live: conversation list, thread, composer and new conversation form in one component.">
        <OsewaMessenger client={fixtures.embedded.client} {...ui} className="docs-frame docs-frame-tall" />
      </Stage>
      <Code
        code={`
import { OsewaMessenger } from "@osewa/messaging-ui";
import "@osewa/messaging-ui/styles.css";

<OsewaMessenger client={osewa} className="support-pane" title="Help" filter={{ status: "open" }} />;

.support-pane {
  height: 560px;
}
`}
      />
      <PropsTable rows={osewaMessengerOnlyRows} />
      <Note>
        Plus every UI option and every messenger option listed under <a href="#/components/osewa-floating-messenger">OsewaFloatingMessenger</a>.
      </Note>
    </Section>
  );
}

function SplitLayout({ fixtures }: { fixtures: DocsFixtures }) {
  const [selected, setSelected] = useState<string>(fixtures.provider.exportId);
  return (
    <div className="docs-split">
      <div className="docs-split-list">
        <ConversationList selectedId={selected} onSelect={(c: Conversation) => setSelected(c.id)} onStart={() => undefined} />
      </div>
      <div className="docs-split-thread">
        <MessageList key={selected} conversationId={selected} />
        <Composer conversationId={selected} />
      </div>
    </div>
  );
}

export function ProviderSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="osewa-ui-provider"
      title="OsewaUIProvider"
      lead="Supplies the client, locale, strings and component overrides to the kit, and renders the osw-root element that carries the theme variables and color scheme. Every other component must be rendered inside one."
    >
      <Stage label="Live: a two-pane layout composed from ConversationList, MessageList and Composer." wide>
        <OsewaUIProvider client={fixtures.provider.client} {...ui} className="docs-frame docs-frame-tall">
          <SplitLayout fixtures={fixtures} />
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { Composer, ConversationList, MessageList, OsewaUIProvider } from "@osewa/messaging-ui";
import "@osewa/messaging-ui/styles.css";

function SupportPage() {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <OsewaUIProvider client={osewa} locale="en" colorScheme="auto" className="support">
      <aside>
        <ConversationList selectedId={selected ?? undefined} onSelect={(c) => setSelected(c.id)} onStart={openNewForm} />
      </aside>
      {selected && (
        <main>
          <MessageList conversationId={selected} />
          <Composer conversationId={selected} />
        </main>
      )}
    </OsewaUIProvider>
  );
}
`}
      />
      <PropsTable rows={[...uiOptionRows, ...providerOnlyRows]} />
      <Note>
        Inside the provider, <code>useOsewaUI()</code> returns <code>{"{ client, locale, strings, components }"}</code> for your own components. It
        throws when called outside a provider.
      </Note>
    </Section>
  );
}

function MessengerDemo({ fixtures }: { fixtures: DocsFixtures }) {
  const [view, setView] = useState<MessengerView>({ screen: "thread", conversationId: fixtures.messenger.conversationId });
  return (
    <>
      <div className="docs-frame docs-frame-tall">
        <Messenger initialView={{ screen: "thread", conversationId: fixtures.messenger.conversationId }} title="Help" onViewChange={setView} />
      </div>
      <p className="docs-readout">
        onViewChange: <code>{JSON.stringify(view)}</code>
      </p>
    </>
  );
}

export function MessengerSection({ fixtures, ui }: SectionProps) {
  return (
    <Section
      id="messenger"
      title="Messenger"
      lead="The messenger itself, without a provider: a header, the connection banner, and the list, thread and new conversation screens with navigation between them. Use it when you already have an OsewaUIProvider higher in the tree."
    >
      <Stage label="Live: opened directly on a thread with initialView.">
        <OsewaUIProvider client={fixtures.messenger.client} {...ui}>
          <MessengerDemo fixtures={fixtures} />
        </OsewaUIProvider>
      </Stage>
      <Code
        code={`
import { Messenger, OsewaUIProvider } from "@osewa/messaging-ui";

<OsewaUIProvider client={osewa}>
  <Messenger
    initialView={{ screen: "thread", conversationId }}
    title="Help"
    onViewChange={(view) => analytics.track("support_view", view)}
  />
</OsewaUIProvider>;
`}
      />
      <PropsTable rows={messengerRows} />
    </Section>
  );
}
