# @osewa/messaging-ui

Ready-made, themable React components for Osewa in-app support messaging,
built on [`@osewa/messaging-react`](https://www.npmjs.com/package/@osewa/messaging-react). Use them when you do not
want to build the screens yourself; use the hooks when you do.

```tsx
import { createOsewaMessaging } from "@osewa/messaging";
import { OsewaFloatingMessenger } from "@osewa/messaging-ui";
import "@osewa/messaging-ui/styles.css";

const osewa = createOsewaMessaging({ baseUrl, getIdentityToken });

<OsewaFloatingMessenger
  client={osewa}
  theme={{ accent: "#9D3F5F", radius: "14px", fontFamily: "Inter, sans-serif" }}
  colorScheme="auto"
  locale="es"
  context={{ workspace: "acme" }}
/>;
```

| Component | What |
|---|---|
| `OsewaFloatingMessenger` | Launcher button with unread badge plus a floating panel; full screen on phones |
| `OsewaMessenger` | The same messenger to place in your own layout (a page, a drawer) |
| `OsewaUIProvider` + `Messenger`, `ConversationList`, `MessageList`, `Composer`, `NewConversation`, `Launcher`, `ConnectionBanner` | The parts, to compose your own arrangement |

## Theming

`theme` sets CSS variables on the root: `accent`, `accentText`, `background`,
`surface`, `text`, `mutedText`, `border`, `customerBubble`, `customerBubbleText`,
`agentBubble`, `agentBubbleText`, `danger`, `radius`, `bubbleRadius`,
`fontFamily`, `fontSize`, `spacing`. You can also set the `--osw-*` variables
from your own CSS. `colorScheme` is `light`, `dark`, or `auto`.

Every class is prefixed `osw-` and every rule is scoped under `.osw-root`, so
the components neither restyle your page nor pick up its element styles.

## Text and language

English and Spanish are built in and chosen from the `locale` prop, then the
client's `locale` option, then the browser's language. Override any string with `strings={{ conversationsEmpty: "…" }}`.
Dates and times follow `locale`.

## Replacing parts

```tsx
<OsewaMessenger client={osewa} components={{ Message: MyBubble, Avatar: MyAvatar, EmptyState: MyEmpty }} />
```

## Built in

Message grouping and day separators, scroll anchoring with a "new messages"
jump, loading earlier history, optimistic sends with retry and discard,
attachments by picker, drag and drop, or paste, typing indicators, unread
badges with automatic read marking while the thread is visible, Markdown-style
formatting rendered without HTML, keyboard support (Enter sends, Shift+Enter
adds a line, Escape closes the panel and returns focus), live regions for
screen readers, and safe-area insets on phones.

The Osewa repository has a playground running these components against the
in-memory fake from `@osewa/messaging/testing`.
