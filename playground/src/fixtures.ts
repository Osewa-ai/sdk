import { createFakeMessaging, type FakeMessaging } from "@osewa/messaging/testing";

const HOUR_MS = 3_600_000;

export interface Backdated extends FakeMessaging {
  hoursAgo: (hours: number) => void;
}

export function backdatedFake(): Backdated {
  let offset = 0;
  const fake = createFakeMessaging({
    customer: { name: "Ada Lovelace", email: "ada@example.com" },
    now: () => Date.now() + offset,
  });
  return {
    ...fake,
    hoursAgo: (hours) => {
      offset = -hours * HOUR_MS;
    },
  };
}

export interface InboxFixture extends Backdated {
  exportId: string;
  inviteId: string;
}

export function inboxFixture(): InboxFixture {
  const fake = backdatedFake();
  const { server } = fake;
  fake.hoursAgo(74);
  server.seedConversation("Invoice shows the old billing address", "The March invoice still has our previous office address.", "resolved");
  fake.hoursAgo(26);
  const inviteId = server.seedConversation(
    "Teammates cannot accept their invites",
    "Two colleagues get an expired link error when they open the invite.",
    "waiting_on_customer",
  );
  fake.hoursAgo(25);
  server.agentReply(inviteId, "Could you send me the two email addresses that failed?");
  fake.hoursAgo(3);
  const exportId = server.seedConversation(
    "CSV export stops at 500 rows",
    "The export from the reports page stops at 500 rows, but the report has about 2,000.",
  );
  fake.hoursAgo(2.9);
  server.agentReply(exportId, "Thanks Ada, I can reproduce it. Which browser are you on?");
  server.agentReply(exportId, "Also, does it happen with the **Excel** export too?");
  fake.hoursAgo(0.4);
  server.agentReply(exportId, "I checked the logs: the export **timed out** at the page limit. A fix is rolling out now.", { bot: true });
  fake.hoursAgo(0.1);
  server.seedConversation("How do I change the workspace owner?", "Our admin is leaving next month and I need to take over.");
  fake.hoursAgo(0);
  return { ...fake, exportId, inviteId };
}

export interface ThreadFixture extends Backdated {
  conversationId: string;
}

export function threadFixture(options: { failedSend?: boolean } = {}): ThreadFixture {
  const fake = backdatedFake();
  const { server, client } = fake;
  fake.hoursAgo(27);
  const conversationId = server.seedConversation(
    "CSV export stops at 500 rows",
    "The export from the reports page stops at 500 rows, but the report has about 2,000.",
  );
  fake.hoursAgo(26.9);
  server.agentReply(conversationId, "Thanks Ada, I can reproduce it. Which browser are you on?");
  server.agentReply(conversationId, "Also, does it happen with the **Excel** export too?");
  fake.hoursAgo(1);
  server.agentReply(
    conversationId,
    "I checked the logs: the export **timed out** at the page limit. A fix is rolling out, follow it at https://status.example.com",
    { bot: true },
  );
  fake.hoursAgo(0);
  if (options.failedSend) {
    server.failNext("POST", /\/messages$/, 503, { error: "unavailable" });
    client
      .thread(conversationId)
      .send({ body: "Chrome on macOS. The Excel export fails the same way." })
      .catch(() => undefined);
  }
  return { ...fake, conversationId };
}

export interface DocsFixtures {
  floating: InboxFixture;
  embedded: InboxFixture;
  provider: InboxFixture;
  messenger: ThreadFixture;
  list: InboxFixture;
  empty: Backdated;
  thread: ThreadFixture;
  composer: ThreadFixture;
  starter: Backdated;
  launcher: InboxFixture;
  banner: InboxFixture;
  theming: ThreadFixture;
  strings: Backdated;
  overrides: ThreadFixture;
  overridesEmpty: Backdated;
}

let cached: DocsFixtures | null = null;

export function docsFixtures(): DocsFixtures {
  cached ??= {
    floating: inboxFixture(),
    embedded: inboxFixture(),
    provider: inboxFixture(),
    messenger: threadFixture(),
    list: inboxFixture(),
    empty: backdatedFake(),
    thread: threadFixture({ failedSend: true }),
    composer: threadFixture(),
    starter: backdatedFake(),
    launcher: inboxFixture(),
    banner: inboxFixture(),
    theming: threadFixture(),
    strings: backdatedFake(),
    overrides: threadFixture(),
    overridesEmpty: backdatedFake(),
  };
  return cached;
}
