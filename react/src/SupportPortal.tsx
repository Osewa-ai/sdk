import { useMemo, useState } from "react";
import { createOsewaClient } from "./client.ts";
import { resolveLocale, widgetStrings } from "./i18n.ts";

export interface OsewaSupportPortalProps {
  publishableKey: string;
  identityToken: string;
  iss?: string;
  baseUrl?: string;
  primaryColor?: string;
  locale?: string;
  defaultOpen?: boolean;
}

export function OsewaSupportPortal({
  publishableKey,
  identityToken,
  iss,
  baseUrl,
  locale,
  primaryColor = "#1976d2",
  defaultOpen = false,
}: OsewaSupportPortalProps) {
  const resolved = useMemo(() => resolveLocale(locale), [locale]);
  const t = widgetStrings(resolved);
  const client = useMemo(
    () => createOsewaClient({ publishableKey, baseUrl, locale: resolved }),
    [publishableKey, baseUrl, resolved],
  );
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [launcherHover, setLauncherHover] = useState(false);
  const [launcherActive, setLauncherActive] = useState(false);
  const src = useMemo(
    () => client.portalEmbedUrl(identityToken, iss),
    [client, identityToken, iss],
  );

  return (
    <div
      data-osewa-portal-sdk
      style={{ position: "fixed", bottom: 20, right: 20, zIndex: 2147483000 }}
    >
      <iframe
        title={t.portalTitle}
        data-testid="osewa-portal-frame"
        src={src}
        style={{
          position: "absolute",
          bottom: 74,
          right: 0,
          width: 400,
          height: 600,
          maxHeight: "80vh",
          border: "none",
          borderRadius: 14,
          boxShadow: "0 12px 48px -8px rgba(0,0,0,.26), 0 30px 80px -20px rgba(0,0,0,.22)",
          background: "#fff",
          transform: isOpen ? "none" : "translateY(10px) scale(0.985)",
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? "auto" : "none",
          transition: "transform .2s cubic-bezier(.2,0,0,1), opacity .16s ease-out",
        }}
      />
      <button
        type="button"
        data-testid="osewa-portal-launcher"
        aria-label={isOpen ? t.closePortal : t.openPortal}
        onClick={() => setIsOpen((o) => !o)}
        onMouseEnter={() => setLauncherHover(true)}
        onMouseLeave={() => {
          setLauncherHover(false);
          setLauncherActive(false);
        }}
        onMouseDown={() => setLauncherActive(true)}
        onMouseUp={() => setLauncherActive(false)}
        style={{
          width: 60,
          height: 60,
          borderRadius: "50%",
          border: "none",
          cursor: "pointer",
          background: primaryColor,
          color: "#fff",
          fontSize: 26,
          lineHeight: 1,
          boxShadow: launcherActive
            ? "0 2px 8px rgba(0,0,0,.22)"
            : launcherHover
              ? "0 8px 20px rgba(0,0,0,.26)"
              : "0 4px 14px rgba(0,0,0,.22)",
          transform: launcherActive ? "scale(0.96)" : launcherHover ? "translateY(-1px)" : "none",
          transition: "transform .12s ease, box-shadow .12s ease",
        }}
      >
        {isOpen ? "✕" : "🎫"}
      </button>
    </div>
  );
}
