import { useConnectionState, useMediaUrl } from "@osewa/messaging-react";
import type { AvatarProps } from "../context.tsx";
import { useOsewaUI } from "../context.tsx";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

export function Avatar(props: AvatarProps) {
  const { client, components } = useOsewaUI();
  const Override = components.Avatar;
  const media = useMediaUrl(client, Override ? undefined : props.url);
  if (Override) return <Override {...props} />;
  const size = props.size ?? 28;
  return (
    <span
      className="osw-avatar"
      data-ai={props.isAI || undefined}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
      aria-hidden="true"
    >
      {media.src ? <img src={media.src} alt="" /> : props.isAI ? <SparkIcon /> : initials(props.name)}
    </span>
  );
}

export function ConnectionBanner() {
  const { client, strings } = useOsewaUI();
  const state = useConnectionState(client);
  const text =
    state === "reconnecting" ? strings.reconnecting : state === "offline" ? strings.offline : null;
  if (!text) return null;
  return (
    <div className="osw-banner" role="status" data-state={state}>
      {text}
    </div>
  );
}

export function Badge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span className="osw-badge" aria-label={label}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={["osw-icon-button", className].filter(Boolean).join(" ")}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

const svg = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const BackIcon = () => (
  <svg {...svg} aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
);
export const CloseIcon = () => (
  <svg {...svg} aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
);
export const SendIcon = () => (
  <svg {...svg} aria-hidden="true"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>
);
export const PaperclipIcon = () => (
  <svg {...svg} aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" /></svg>
);
export const PlusIcon = () => (
  <svg {...svg} aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
);
export const ChatIcon = () => (
  <svg {...svg} width={24} height={24} aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>
);
export const SparkIcon = () => (
  <svg {...svg} width={14} height={14} aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /></svg>
);
export const FileIcon = () => (
  <svg {...svg} width={16} height={16} aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6" /></svg>
);
