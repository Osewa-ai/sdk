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

## Developing

```sh
bun install
bun run typecheck
bun run test
bun run build
cd playground && bun run dev
cd go && go test ./...
```

The playground runs the UI kit and a headless example against the in-memory
fake, with a simulated agent console; no Osewa account needed.

## Contributing

This repository is published from Osewa's main repository, where the SDK is
developed next to the API it talks to. Issues are welcome here. Pull requests
are welcome too: we apply them upstream and they arrive here in the next sync,
credited to you.

## License

MIT
