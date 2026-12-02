# @osewa/messaging

Headless client for Osewa in-app support messaging. Your users list their
support conversations, start new ones, and chat in realtime with your support
team (and its AI agent) in Osewa. You draw the UI; this package handles the
session, the API, realtime, retries, and reconnection.

No runtime dependencies. Works in any modern browser; React bindings live in
[`@osewa/messaging-react`](https://www.npmjs.com/package/@osewa/messaging-react).

## How identity works

Your backend vouches for the logged-in user with a short-lived identity token
signed with your Osewa embed app's key (use [`@osewa/server`](https://www.npmjs.com/package/@osewa/server) or the
Go module `github.com/osewa-ai/sdk/go/osewaidentity`). The
client calls your `getIdentityToken` whenever it needs a session: at start,
before the session expires, and after a `401`. You never handle Osewa sessions
yourself.

Before calling from the browser, add your app's origin (for example
`https://app.example.com`) to the embed app's **allowed origins**. Requests from
other origins are refused.

## Quick start

```ts
import { createOsewaMessaging } from "@osewa/messaging";

const osewa = createOsewaMessaging({
  baseUrl: "https://acme.osewa.ai",
  getIdentityToken: () => fetch("/api/support-token").then((r) => r.text()),
  locale: "es",
});

await osewa.connect();

await osewa.refreshConversations({ status: "open" });
osewa.conversations.subscribe(() => render(osewa.conversations.getState().items));

const { conversation } = await osewa.startConversation({
  subject: "Seating chart will not export",
  body: "It spins forever on the PDF step.",
});

const thread = osewa.thread(conversation.id);
await thread.load();
thread.state.subscribe(() => render(thread.state.getState().messages));

await thread.send({ body: "Here is a screenshot", attachments: [file] });
thread.setTyping(true);

await osewa.closeConversation(conversation.id);

osewa.shutdown();
```

Call `shutdown()` when your user signs out.

### Keeping the session across page loads

The session lives in memory, so every full page load exchanges a new identity
token. If your app reloads the page often, let the client keep the session in
`sessionStorage`:

```ts
const osewa = createOsewaMessaging({
  baseUrl,
  getIdentityToken,
  sessionCache: { userKey: currentUser.id },
});
```

`userKey` must identify the signed-in user: a cached session saved under a
different key is discarded, so one person never picks up another's session in
the same tab. The cache is cleared by `shutdown()`, when the server rejects the
session, and when the tab closes. Pass `storage` to use something other than
`sessionStorage`.

## State

Every piece of state is a store with `getState()` and `subscribe()`, so it plugs
into `useSyncExternalStore`, Redux, Zustand, or plain callbacks.

| Store | Holds |
|---|---|
| `connection` | `idle`, `connecting`, `connected`, `reconnecting`, `offline` |
| `customer` | The signed-in contact, or `null` |
| `conversations` | The list (`items`, `loading`, `nextPageToken`, `error`), kept current by realtime |
| `thread(id).state` | `messages`, `typing`, `loading`, `hasEarlier`, `error` for one conversation |

Events: `osewa.on("message" | "conversationUpdated" | "connectionState" | "resync" | "sessionChanged", fn)`.

## Sending

`send` is optimistic: the message appears at once with `status: "sending"`,
becomes `"sent"` when stored, or `"failed"` with an `OsewaError`. Every send
carries a `clientMessageId`, so `thread.retry(clientMessageId)` can never post a
duplicate, and the realtime echo of your own message is merged rather than
added twice. `thread.discard(clientMessageId)` drops a failed message.

## Realtime and reconnection

The client keeps one WebSocket open, sends nothing on it, and treats a silent
socket as dead after 75 seconds. It reconnects with jittered backoff (1s up to
30s) and reloads every open thread and the conversation list after a
reconnect, so messages sent while the user was offline appear.

## Errors

Every failure is an `OsewaError` with `code` (`unauthenticated`, `forbidden`,
`not_found`, `invalid_argument`, `rate_limited`, `network`, `server`,
`shutdown`, or the server's own code such as `origin_not_allowed` or
`login_required`), the HTTP `status`, and `retryable`.

## Testing your integration

```ts
import { createFakeMessaging } from "@osewa/messaging/testing";

const { client, server } = createFakeMessaging();
const id = server.seedConversation("Billing", "Why was I charged twice?");
server.agentTyping(id, true);
server.agentReply(id, "Refunded, sorry about that.");
server.failNext("POST", /\/messages$/, 503);
server.dropSockets();
```

The fake implements the same HTTP and realtime contract in memory, with no
network. `ManualClock` from the same entry point controls timers.

## Unread and read state

`osewa.unread` holds `{ total, conversations }` for a badge, and every
conversation carries `unreadCount`. Agent replies raise them in realtime;
`thread.markRead()` (or `osewa.markRead(id)`) clears them, and a reply from the
user counts as reading everything before it.

## Context

Pass `context` to `startConversation` to tell agents where the user was:

```ts
await osewa.startConversation({ subject, body, context: { workspace: "acme", plan: "pro" } });
```

## Images and files

Attachment downloads and avatars from Osewa need the session. Use
`osewa.fetchMedia(url)` to get a `Blob` (or `useMediaUrl` in React); URLs that
are not on your Osewa host, such as pre-signed inline images, load directly.
