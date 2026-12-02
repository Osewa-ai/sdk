# Compatibility policy

This covers the customer-plane API the SDK uses (`/v1/portal/*`,
`/v1/widget/*`, the realtime events, and the `message.created` webhook) and the
packages in this directory.

## The API

Within `/v1`:

- **Additive changes ship without notice**: new endpoints, new optional request
  fields, new response fields, new realtime event types, new error codes on
  existing failure paths. Clients must ignore fields and events they do not
  know.
- **Nothing is removed or renamed**, and no field changes type or meaning. A
  request that worked keeps working.
- **Behaviour can tighten only for safety**, with a dated entry in the
  embedded-support docs and at least 30 days' notice in the changelog. The
  one-hour cap on identity-token lifetime is the precedent.
- **Breaking changes mean `/v2`.** `/v1` keeps running for at least 12 months
  after `/v2` ships.

Realtime events are notifications: delivery is best effort, and clients catch
up through the REST API. Webhooks are at most once.

## The packages

`@osewa/messaging`, `@osewa/messaging-react`, `@osewa/messaging-ui` and
`@osewa/server` are versioned together and follow semver from 1.0:

- **Patch**: fixes, no API change.
- **Minor**: additions. New options default to today's behaviour.
- **Major**: removals or changes to exported names, types, or behaviour. A major
  release keeps working against the same `/v1` API, so upgrading the SDK and the
  server are independent.

Public types are hand-written and mapped from the wire inside the client, so a
proto change is never by itself an SDK change.

The CSS variables (`--osw-*`) and the documented `osw-` class names of
`@osewa/messaging-ui` are part of its public API. Undocumented class names and
DOM structure are not.

Before 1.0 (`0.x`), minor releases may break; the changelog says how.

## Supported environments

The last two major versions of Chrome, Edge, Firefox and Safari (including iOS
Safari), React 18 and 19 for the React packages, and Node 18 or later for
`@osewa/server`. The Go module supports the two most recent Go releases.
