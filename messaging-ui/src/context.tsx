import type { Message, OsewaMessaging } from "@osewa/messaging";
import type { MessageGroup } from "@osewa/messaging-react";
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import { resolveStrings, type Strings } from "./strings.ts";
import { themeStyle, type ColorScheme, type Theme } from "./theme.ts";

export interface MessageProps {
  message: Message;
  group: MessageGroup;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  seen: boolean;
}

export interface AvatarProps {
  name: string;
  url?: string;
  isAI: boolean;
  size?: number;
}

export interface ComponentOverrides {
  Message?: ComponentType<MessageProps>;
  Avatar?: ComponentType<AvatarProps>;
  EmptyState?: ComponentType<{ onStart: () => void }>;
}

export interface OsewaUIOptions {
  client: OsewaMessaging;
  locale?: string;
  strings?: Partial<Strings>;
  theme?: Theme;
  colorScheme?: ColorScheme;
  components?: ComponentOverrides;
}

export interface OsewaUIContextValue {
  client: OsewaMessaging;
  locale: string;
  strings: Strings;
  components: ComponentOverrides;
}

const Ctx = createContext<OsewaUIContextValue | null>(null);

export function useOsewaUI(): OsewaUIContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("@osewa/messaging-ui components must be rendered inside <OsewaUIProvider>");
  return v;
}

export function OsewaUIProvider({
  client,
  locale,
  strings,
  theme,
  colorScheme = "auto",
  components,
  className,
  children,
}: OsewaUIOptions & { className?: string; children: ReactNode }) {
  const resolvedLocale = locale ?? client.locale ?? (typeof navigator === "undefined" ? "en" : navigator.language || "en");
  const value = useMemo<OsewaUIContextValue>(
    () => ({
      client,
      locale: resolvedLocale,
      strings: resolveStrings(resolvedLocale, strings),
      components: components ?? {},
    }),
    [client, resolvedLocale, strings, components],
  );
  return (
    <Ctx.Provider value={value}>
      <div
        className={["osw-root", className].filter(Boolean).join(" ")}
        data-osw-scheme={colorScheme}
        style={themeStyle(theme)}
        lang={resolvedLocale}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}
