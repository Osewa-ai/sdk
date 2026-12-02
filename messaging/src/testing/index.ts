import { createOsewaMessaging, type OsewaMessaging, type OsewaMessagingOptions } from "../client.ts";
import { FakeOsewaServer, type FakeServerOptions } from "./fake-server.ts";

export { FakeOsewaServer } from "./fake-server.ts";
export type { FakeServerOptions, RecordedRequest } from "./fake-server.ts";

export interface FakeMessaging {
  client: OsewaMessaging;
  server: FakeOsewaServer;
}

export function createFakeMessaging(
  opts: FakeServerOptions & { client?: Partial<OsewaMessagingOptions> } = {},
): FakeMessaging {
  const server = new FakeOsewaServer(opts);
  const client = createOsewaMessaging({
    baseUrl: server.baseUrl,
    getIdentityToken: () => "fake-identity-token",
    fetch: server.fetch,
    createSocket: server.createSocket,
    ...opts.client,
  });
  return { client, server };
}
export { ManualClock } from "./manual-clock.ts";
