# @osewa/widget-react

Embed the Osewa support widget in your own React app — a typed alternative to
the no-code `<script>` snippet. The chat renders in a first-party iframe (so all
messaging is same-origin and your page styles can't clash with it), while the
provider gives you the session config and open/close control.

## Install

```sh
npm install @osewa/widget-react
```

## Usage

```tsx
import { OsewaWidgetProvider, OsewaWidget } from "@osewa/widget-react";

export function App() {
  return (
    <OsewaWidgetProvider publishableKey="pk_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxx">
      {/* your app */}
      <OsewaWidget />
    </OsewaWidgetProvider>
  );
}
```

Only ever pass a **publishable** key (`pk_…`). Passing a secret key (`sk_…`)
throws immediately — secret keys must stay on your server.

### Identity verification (logged-in users)

Your server computes `user_hash = HMAC-SHA256(identity_secret, user_id)` and you
pass both to the provider; the widget binds the conversation to that user so
their history follows them across devices:

```tsx
<OsewaWidgetProvider
  publishableKey="pk_live_…"
  userId={currentUser.id}
  userHash={serverComputedHash}
>
  <OsewaWidget />
</OsewaWidgetProvider>
```

### Custom launcher

Render your own button and drive the widget with the hook:

```tsx
import { useOsewaWidget } from "@osewa/widget-react";

function HelpButton() {
  const { toggle, config } = useOsewaWidget();
  return <button onClick={toggle}>{config?.greeting ?? "Chat with us"}</button>;
}
```

## API

- `OsewaWidgetProvider` — `{ publishableKey, baseUrl?, userId?, userHash?, defaultOpen? }`
- `OsewaWidget` — renders the launcher + chat panel.
- `useOsewaWidget()` — `{ client, config, ready, error, isOpen, open, close, toggle }`.
- `createOsewaClient({ publishableKey, baseUrl? })` — the low-level client (`embedUrl`, `getConfig`).
- `validateApiKeyForBrowser(key)` — throws on `sk_` / non-`pk_` keys.

`baseUrl` defaults to `https://widget.osewa.ai`.

## Development

```sh
node --test src/*.test.ts   # unit tests (pure logic; uses Node's built-in runner)
npm run typecheck
```

> Publishing note: this package ships TypeScript source for the monorepo. To
> publish to npm, add a build step (e.g. `tsup`/Vite lib mode) that emits JS +
> `.d.ts` and point `main`/`types` at the build output.
