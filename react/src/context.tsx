import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createOsewaClient, type OsewaClient, type OsewaConfig } from "./client.ts";
import { resolveLocale } from "./i18n.ts";

export interface OsewaContextValue {
  client: OsewaClient;
  config: OsewaConfig | null;
  ready: boolean;
  error: string | null;
  userId?: string;
  userHash?: string;
  identityToken?: string;
  locale?: string;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

const Ctx = createContext<OsewaContextValue | null>(null);

export function useOsewaWidget(): OsewaContextValue {
  const v = useContext(Ctx);
  if (!v) {
    throw new Error("useOsewaWidget must be used within <OsewaWidgetProvider>");
  }
  return v;
}

export interface OsewaWidgetProviderProps {
  publishableKey: string;
  baseUrl?: string;
  userId?: string;
  userHash?: string;
  identityToken?: string;
  locale?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function OsewaWidgetProvider({
  publishableKey,
  baseUrl,
  userId,
  userHash,
  identityToken,
  locale,
  defaultOpen = false,
  children,
}: OsewaWidgetProviderProps) {
  const resolvedLocale = useMemo(() => resolveLocale(locale), [locale]);
  const client = useMemo(
    () => createOsewaClient({ publishableKey, baseUrl, locale: resolvedLocale }),
    [publishableKey, baseUrl, resolvedLocale],
  );
  const [config, setConfig] = useState<OsewaConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(defaultOpen);

  useEffect(() => {
    const ac = new AbortController();
    client
      .getConfig(ac.signal)
      .then((c) => {
        setConfig(c);
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!ac.signal.aborted) {
          setError(e instanceof Error ? e.message : "failed to load widget config");
        }
      });
    return () => ac.abort();
  }, [client]);

  const value = useMemo<OsewaContextValue>(
    () => ({
      client,
      config,
      ready,
      error,
      userId,
      userHash,
      identityToken,
      locale: resolvedLocale,
      isOpen,
      open: () => setIsOpen(true),
      close: () => setIsOpen(false),
      toggle: () => setIsOpen((o) => !o),
    }),
    [client, config, ready, error, userId, userHash, identityToken, resolvedLocale, isOpen],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
