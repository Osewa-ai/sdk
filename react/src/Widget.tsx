import { useState } from "react";
import { useOsewaWidget } from "./context.tsx";
import { widgetStrings } from "./i18n.ts";

export function OsewaWidget() {
  const { client, config, isOpen, toggle, userId, userHash, identityToken, locale } =
    useOsewaWidget();
  const t = widgetStrings(locale);
  const primary = config?.primaryColor || "#1976d2";
  const [launcherHover, setLauncherHover] = useState(false);
  const [launcherActive, setLauncherActive] = useState(false);

  return (
    <div
      data-osewa-sdk
      style={{ position: "fixed", bottom: 20, right: 20, zIndex: 2147483000 }}
    >
      <iframe
        title={t.chatTitle}
        data-testid="osewa-frame"
        src={client.embedUrl(userId, userHash, identityToken)}
        style={{
          position: "absolute",
          bottom: 74,
          right: 0,
          width: 384,
          height: 560,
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
        data-testid="osewa-launcher"
        aria-label={isOpen ? t.closeChat : t.openChat}
        onClick={toggle}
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
          background: primary,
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
        {isOpen ? "✕" : "💬"}
      </button>
    </div>
  );
}
