import { useEffect } from "react";
import { docsFixtures } from "../fixtures.ts";
import { sectionHref } from "../route.ts";
import { uiProps, type Settings } from "../settings.tsx";
import { FloatingMessengerSection, MessengerSection, OsewaMessengerSection, Overview, ProviderSection } from "./assembled.tsx";
import { OverridesSection, StringsSection, ThemingSection } from "./customizing.tsx";
import {
  BuildingBlocksSection,
  ComposerSection,
  ConnectionBannerSection,
  ConversationListSection,
  LauncherSection,
  MessageListSection,
  NewConversationSection,
} from "./parts.tsx";

const navigation: { group: string; items: { id: string; title: string }[] }[] = [
  { group: "Start", items: [{ id: "overview", title: "Overview" }] },
  {
    group: "Complete messengers",
    items: [
      { id: "osewa-floating-messenger", title: "OsewaFloatingMessenger" },
      { id: "osewa-messenger", title: "OsewaMessenger" },
    ],
  },
  {
    group: "Compose your own",
    items: [
      { id: "osewa-ui-provider", title: "OsewaUIProvider" },
      { id: "messenger", title: "Messenger" },
      { id: "conversation-list", title: "ConversationList" },
      { id: "message-list", title: "MessageList" },
      { id: "composer", title: "Composer" },
      { id: "new-conversation", title: "NewConversation" },
      { id: "launcher", title: "Launcher" },
      { id: "connection-banner", title: "ConnectionBanner" },
      { id: "building-blocks", title: "Building blocks" },
    ],
  },
  {
    group: "Customize",
    items: [
      { id: "theming", title: "Theming" },
      { id: "strings", title: "Strings and languages" },
      { id: "component-overrides", title: "Component overrides" },
    ],
  },
];

export function ComponentsView({
  section,
  settings,
  onSettings,
}: {
  section: string | null;
  settings: Settings;
  onSettings: (next: Settings) => void;
}) {
  const fixtures = docsFixtures();
  const ui = uiProps(settings);
  useEffect(() => {
    if (!section) {
      window.scrollTo({ top: 0 });
      return;
    }
    document.getElementById(section)?.scrollIntoView({ block: "start" });
  }, [section]);
  const shared = { fixtures, ui };
  return (
    <div className="docs">
      <nav className="docs-nav" aria-label="Components">
        {navigation.map(({ group, items }) => (
          <div key={group} className="docs-nav-group">
            <span>{group}</span>
            <ul>
              {items.map((item) => (
                <li key={item.id}>
                  <a href={sectionHref(item.id)} aria-current={section === item.id ? "true" : undefined}>
                    {item.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="docs-content">
        <Overview />
        <FloatingMessengerSection {...shared} />
        <OsewaMessengerSection {...shared} />
        <ProviderSection {...shared} />
        <MessengerSection {...shared} />
        <ConversationListSection {...shared} />
        <MessageListSection {...shared} />
        <ComposerSection {...shared} />
        <NewConversationSection {...shared} />
        <LauncherSection {...shared} />
        <ConnectionBannerSection {...shared} />
        <BuildingBlocksSection {...shared} />
        <ThemingSection {...shared} settings={settings} onSettings={onSettings} />
        <StringsSection {...shared} />
        <OverridesSection {...shared} />
      </div>
    </div>
  );
}
