# @osewa/messaging-react

React hooks for [`@osewa/messaging`](https://www.npmjs.com/package/@osewa/messaging). No components and no CSS:
render with your own design system.

Hooks take the client as their first argument, so there is no provider to
mount. Create the client once (module scope, or your app's existing context)
and pass it in.

```tsx
import { createOsewaMessaging } from "@osewa/messaging";
import {
  groupMessages,
  useComposer,
  useConnectionState,
  useConversations,
  useMessages,
  useScrollAnchor,
  useStartConversation,
} from "@osewa/messaging-react";

export const osewa = createOsewaMessaging({ baseUrl, getIdentityToken });

function Inbox() {
  const { items, loading, hasMore, loadMore } = useConversations(osewa, { status: "open" });
  return items.map((c) => <Row key={c.id} conversation={c} />);
}

function Thread({ id }: { id: string }) {
  const { messages, typing, hasEarlier, loadEarlier } = useMessages(osewa, id);
  const { send, retry, notifyTyping } = useComposer(osewa, id);
  const listRef = useRef<HTMLDivElement>(null);
  const { atBottom, unseen, scrollToBottom } = useScrollAnchor(listRef, messages);

  return (
    <div ref={listRef}>
      {groupMessages(messages).map((day) => (
        <Day key={day.key} day={day.day}>
          {day.groups.map((g) => <Bubbles key={g.key} group={g} onRetry={retry} />)}
        </Day>
      ))}
      {typing.length > 0 && <TypingIndicator names={typing.map((t) => t.name)} />}
    </div>
  );
}
```

| Hook | Returns |
|---|---|
| `useConnectionState(client)` | The connection state; connects on mount |
| `useConversations(client, filter?)` | `items`, `loading`, `loaded`, `error`, `hasMore`, `loadMore`, `refresh` |
| `useMessages(client, conversationId)` | `messages`, `typing`, `loading`, `hasEarlier`, `loadEarlier`, `reload` |
| `useComposer(client, conversationId)` | `send`, `retry`, `discard`, `notifyTyping`, `stopTyping`, `sending`, `error` |
| `useStartConversation(client)` | `start`, `starting`, `error` |
| `useUnreadCount(client)` | `{ total, conversations }` for a badge |
| `useMarkReadWhenVisible(client, conversationId, enabled?)` | Marks the thread read while the page is visible and new replies arrive |
| `useMediaUrl(client, url)` | `src` for an Osewa attachment or avatar, fetched with the session |
| `useCustomer(client)` | The signed-in contact |
| `useStore(store)` | Any store from the core |

Helpers that hold behaviour a chat UI needs but should not have to rewrite:

- `groupMessages(messages)`: day sections, each with runs of messages from one
  sender within five minutes.
- `useScrollAnchor(ref, messages)`: keeps the view pinned to the bottom when the
  user is there or sends, preserves position when older messages load, and
  counts `unseen` messages that arrived while scrolled up.
