import { renderMessageText } from "@osewa/messaging-react";
import {
  Composer,
  ConversationList,
  MessageList,
  OsewaMessenger,
  OsewaUIProvider,
  formatTime,
  initials,
  resolveStrings,
  themeStyle,
  useOsewaUI,
  type AvatarProps,
  type ComponentOverrides,
  type MessageProps,
  type Strings,
  type Theme,
} from "@osewa/messaging-ui";
import stylesheet from "@osewa/messaging-ui/styles.css?raw";
import { SettingsControls, type Settings } from "../settings.tsx";
import type { SectionProps } from "./assembled.tsx";
import { Code, DataTable, Note, PropsTable, Section, Stage, Stages } from "./kit.tsx";
import { avatarPropRows, componentOverrideRows, messagePropRows } from "./props.ts";

const themeKeyNotes: Record<keyof Theme, string> = {
  accent: "Primary buttons, the launcher, the send button, links and the customer's bubbles.",
  accentText: "Text and icons on the accent color.",
  background: "The messenger and panel background.",
  surface: "Agent bubbles, avatars, the banner, hover and selected rows.",
  text: "Body text.",
  mutedText: "Secondary text: times, previews, statuses.",
  border: "Dividers and control borders.",
  customerBubble: "Background of the customer's bubbles.",
  customerBubbleText: "Text in the customer's bubbles.",
  agentBubble: "Background of agent and AI bubbles.",
  agentBubbleText: "Text in agent and AI bubbles.",
  danger: "Errors, failed sends and the unread badge.",
  radius: "Corner radius of buttons, fields and the panel.",
  bubbleRadius: "Corner radius of message bubbles.",
  fontFamily: "Font stack for the whole kit.",
  fontSize: "Base font size. Everything else scales from it.",
  spacing: "Spacing unit for the header gap and padding.",
};

function declarationsIn(selector: string): Map<string, string> {
  const found = new Map<string, string>();
  const start = stylesheet.indexOf(`${selector} {`);
  if (start < 0) return found;
  const block = stylesheet.slice(start, stylesheet.indexOf("}", start));
  for (const match of block.matchAll(/(--osw-[a-z-]+):\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name && value) found.set(name, value.trim());
  }
  return found;
}

const lightDefaults = declarationsIn(".osw-root");
const darkDefaults = declarationsIn('.osw-root[data-osw-scheme="dark"]');

function themeKeyFor(variable: string): keyof Theme | undefined {
  const keys = Object.keys(themeKeyNotes) as (keyof Theme)[];
  return keys.find((key) => Object.keys(themeStyle({ [key]: "x" }))[0] === variable);
}

function Value({ value }: { value: string | undefined }) {
  if (!value) return <span className="docs-none">same as light</span>;
  return (
    <span className="docs-value">
      {/^#[0-9a-f]{3,8}$/i.test(value) && <span className="docs-swatch" style={{ background: value }} aria-hidden="true" />}
      <code>{value}</code>
    </span>
  );
}

function VariableTable() {
  return (
    <DataTable
      caption="CSS variables, read from the shipped styles.css"
      columns={["Variable", "Theme key", "Light", "Dark", "Styles"]}
      rows={[...lightDefaults].map(([variable, value]) => {
        const key = themeKeyFor(variable);
        return {
          key: variable,
          cells: [
            <code>{variable}</code>,
            key ? <code>{key}</code> : <span className="docs-none">CSS only</span>,
            <Value value={value} />,
            <Value value={darkDefaults.get(variable)} />,
            key ? themeKeyNotes[key] : "The focus ring, as a box-shadow.",
          ],
        };
      })}
    />
  );
}

export function ThemingSection({ fixtures, ui, settings, onSettings }: SectionProps & { settings: Settings; onSettings: (next: Settings) => void }) {
  const id = fixtures.theming.conversationId;
  return (
    <Section
      id="theming"
      title="Theming"
      lead="The kit is styled entirely with CSS variables on the osw-root element. Pass a theme object to any provider, or set the variables yourself in CSS. Light and dark defaults ship in the stylesheet, and colorScheme picks one or follows the system."
    >
      <SettingsControls settings={settings} onChange={onSettings} />
      <Stage label="Live: change the theme, scheme and language above. The same switches sit at the top of the page.">
        <OsewaUIProvider client={fixtures.theming.client} {...ui} className="docs-frame docs-frame-tall">
          <MessageList conversationId={id} markRead={false} />
          <Composer conversationId={id} />
        </OsewaUIProvider>
      </Stage>
      <p className="docs-readout">
        Current theme prop: <code>{JSON.stringify(ui.theme ?? {})}</code>, colorScheme: <code>{ui.colorScheme}</code>, locale: <code>{ui.locale}</code>
      </p>
      <Code
        code={`
<OsewaMessenger
  client={osewa}
  colorScheme="dark"
  theme={{ accent: "#0f766e", radius: "2px", bubbleRadius: "4px", fontFamily: "Inter, system-ui, sans-serif" }}
/>;
`}
      />
      <Code
        code={`
.osw-root {
  --osw-accent: #0f766e;
  --osw-radius: 2px;
}

.osw-root[data-osw-scheme="dark"] {
  --osw-bg: #101418;
}
`}
      />
      <VariableTable />
      <Note>
        With <code>colorScheme="auto"</code> the dark values apply under <code>prefers-color-scheme: dark</code>. A theme object sets the same value
        for both schemes, so leave colors you want to differ to CSS.
      </Note>
    </Section>
  );
}

function sample(strings: Strings, key: keyof Strings): string {
  switch (key) {
    case "removeAttachment":
      return strings.removeAttachment("report.pdf");
    case "jumpToLatest":
      return `${strings.jumpToLatest(0)} / ${strings.jumpToLatest(2)}`;
    case "typing":
      return strings.typing(["Grace"]);
    case "unread":
      return strings.unread(3);
    case "launcherLabel":
      return strings.launcherLabel(3);
    default: {
      const value: unknown = strings[key];
      return typeof value === "string" ? value : "";
    }
  }
}

const customStrings: Partial<Strings> = {
  title: "Help desk",
  conversationsEmpty: "Nothing here yet",
  conversationsEmptyHint: "Questions about billing, exports or your team? Ask away.",
  newConversation: "Ask a question",
};

export function StringsSection({ fixtures, ui }: SectionProps) {
  const strings = resolveStrings(ui.locale);
  const keys = Object.keys(strings) as (keyof Strings)[];
  return (
    <Section
      id="strings"
      title="Strings and languages"
      lead="English and Spanish are built in and chosen from locale, which also formats dates and times. Override any string through the strings prop, or pass a complete set to add a language."
    >
      <Stage label="Live: four strings overridden on an empty messenger.">
        <OsewaMessenger client={fixtures.strings.client} {...ui} strings={customStrings} className="docs-frame docs-frame-list" />
      </Stage>
      <Code
        code={`
<OsewaMessenger
  client={osewa}
  locale="es"
  strings={{
    title: "Help desk",
    conversationsEmpty: "Nothing here yet",
    unread: (n) => \`\${n} new\`,
  }}
/>;
`}
      />
      <DataTable
        caption={`Every string, with its built-in value for the current language (${ui.locale})`}
        columns={["Key", "Kind", "Value"]}
        rows={keys.map((key) => ({
          key,
          cells: [<code>{key}</code>, typeof strings[key] === "function" ? "function" : "text", sample(strings, key)],
        }))}
      />
      <Note>
        Function strings receive a value and return the text: <code>removeAttachment(name)</code>, <code>jumpToLatest(unseen)</code>,{" "}
        <code>typing(names)</code>, <code>unread(n)</code> and <code>launcherLabel(unread)</code>. The table shows them called with sample values.
      </Note>
    </Section>
  );
}

function CardMessage({ message, isLastInGroup }: MessageProps) {
  const { locale } = useOsewaUI();
  return (
    <div className="docs-card-message" data-mine={message.senderType === "customer" || undefined} data-status={message.status}>
      <div>{renderMessageText(message.body)}</div>
      {isLastInGroup && <time dateTime={message.createdAt.toISOString()}>{formatTime(message.createdAt, locale)}</time>}
    </div>
  );
}

function SquareAvatar({ name, isAI, size = 28 }: AvatarProps) {
  return (
    <span className="docs-square-avatar" data-ai={isAI || undefined} style={{ width: size, height: size }} aria-hidden="true">
      {isAI ? "AI" : initials(name)}
    </span>
  );
}

function FriendlyEmpty({ onStart }: { onStart: () => void }) {
  return (
    <div className="docs-friendly-empty">
      <p>We usually reply within an hour.</p>
      <button type="button" className="osw-button osw-button-primary" onClick={onStart}>
        Say hello
      </button>
    </div>
  );
}

const overrides: ComponentOverrides = { Message: CardMessage, Avatar: SquareAvatar, EmptyState: FriendlyEmpty };

export function OverridesSection({ fixtures, ui }: SectionProps) {
  const id = fixtures.overrides.conversationId;
  return (
    <Section
      id="component-overrides"
      title="Component overrides"
      lead="When variables are not enough, replace parts of the kit with your own components through the components prop. The kit keeps the grouping, scrolling, realtime and accessibility wiring; you draw the piece."
    >
      <Stages>
        <Stage label="Message and Avatar replaced">
          <OsewaUIProvider client={fixtures.overrides.client} {...ui} components={overrides} className="docs-frame docs-frame-tall">
            <MessageList conversationId={id} markRead={false} />
          </OsewaUIProvider>
        </Stage>
        <Stage label="EmptyState replaced">
          <OsewaUIProvider client={fixtures.overridesEmpty.client} {...ui} components={overrides} className="docs-frame docs-frame-tall">
            <ConversationList onSelect={() => undefined} onStart={() => undefined} />
          </OsewaUIProvider>
        </Stage>
      </Stages>
      <Code
        code={`
import { OsewaMessenger, type ComponentOverrides, type MessageProps } from "@osewa/messaging-ui";
import { renderMessageText } from "@osewa/messaging-react";

function CardMessage({ message, isLastInGroup }: MessageProps) {
  return (
    <div className="card-message" data-mine={message.senderType === "customer" || undefined}>
      {renderMessageText(message.body)}
      {isLastInGroup && <time>{message.createdAt.toLocaleTimeString()}</time>}
    </div>
  );
}

const components: ComponentOverrides = { Message: CardMessage };

<OsewaMessenger client={osewa} components={components} />;
`}
      />
      <PropsTable caption="components" rows={componentOverrideRows} />
      <PropsTable caption="MessageProps" rows={messagePropRows} />
      <PropsTable caption="AvatarProps" rows={avatarPropRows} />
      <Note>
        Define the overrides object outside your component, or memoize it: a new object on every render re-renders the whole kit. A custom{" "}
        <code>Message</code> replaces the built-in retry and discard controls, so use <code>useComposer</code> from{" "}
        <code>@osewa/messaging-react</code> to offer them for <code>status === "failed"</code>.
      </Note>
    </Section>
  );
}
