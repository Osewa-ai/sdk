# Osewa SDK

Client libraries for building on [Osewa](https://osewa.ai): give your signed-in
users native support conversations inside your own app, styled your way, with
your team (and its AI agent) answering from Osewa.

| Package | What it is |
|---|---|
| [`@osewa/messaging`](https://www.npmjs.com/package/@osewa/messaging) ([source](messaging)) | Headless client: sessions, conversations, messages, realtime, retries, reconnection. Includes an in-memory fake for tests (`@osewa/messaging/testing`). |
| [`@osewa/messaging-react`](https://www.npmjs.com/package/@osewa/messaging-react) ([source](messaging-react)) | React hooks over the client. You render everything. |
| [`@osewa/messaging-ui`](https://www.npmjs.com/package/@osewa/messaging-ui) ([source](messaging-ui)) | Ready-made, themable React components. |
| [`@osewa/server`](https://www.npmjs.com/package/@osewa/server) ([source](server)) | Signs identity tokens on your Node backend. |
| [`@osewa/widget-react`](https://www.npmjs.com/package/@osewa/widget-react) ([source](react)) | React wrapper for the no-code chat widget. |
| [`github.com/osewa-ai/sdk/go/osewaidentity`](go/osewaidentity) | Signs identity tokens on your Go backend. |

Guide: [In-app messaging SDK](https://docs.osewa.ai/embedded-support/messaging-sdk/).
Compatibility: [COMPATIBILITY.md](COMPATIBILITY.md).

Component reference: every `@osewa/messaging-ui` component rendered live, with
its props, theme variables and strings. It is the [`playground`](playground)
app in this repository, published from the `main` branch to
<https://osewa-ai.github.io/sdk/> by the
[Component reference workflow](.github/workflows/pages.yml). To read it
locally, run `cd playground && bun run dev`.

## Developing

```sh
bun install
bun run typecheck
bun run test
bun run build
cd playground && bun run dev
cd go && go test ./...
```

The playground has two views, both running against the in-memory fake with no
Osewa account needed. **Components** is the component reference: one section
per export of `@osewa/messaging-ui`, live, with a snippet and a props table.
**Playground** runs the UI kit and a headless example side by side, with a
simulated agent console.

Set `PLAYGROUND_BASE` to build it for a fixed path (`PLAYGROUND_BASE=/sdk/ bun
run build:playground`). The default is a relative base, which works from any
path.

## Contributing

This repository is published from Osewa's main repository, where the SDK is
developed next to the API it talks to. Issues are welcome here. Pull requests
are welcome too: we apply them upstream and they arrive here in the next sync,
credited to you.

## License

MIT
