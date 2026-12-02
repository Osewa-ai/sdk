import type { Conversation, ListConversationsInput } from "@osewa/messaging";
import { useStore, useUnreadCount } from "@osewa/messaging-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OsewaUIProvider, useOsewaUI, type OsewaUIOptions } from "../context.tsx";
import { BackIcon, Badge, ChatIcon, CloseIcon, ConnectionBanner, IconButton, PlusIcon } from "./basics.tsx";
import { Composer } from "./Composer.tsx";
import { ConversationList, statusLabel } from "./ConversationList.tsx";
import { MessageList } from "./MessageList.tsx";
import { NewConversation } from "./NewConversation.tsx";

export type MessengerView = { screen: "list" } | { screen: "thread"; conversationId: string } | { screen: "new" };

export interface MessengerProps {
  initialView?: MessengerView;
  filter?: ListConversationsInput;
  context?: Record<string, string>;
  onClose?: () => void;
  title?: string;
  allowAttachments?: boolean;
  onViewChange?: (view: MessengerView) => void;
}

export function Messenger(props: MessengerProps) {
  const { client, strings } = useOsewaUI();
  const [view, setViewState] = useState<MessengerView>(props.initialView ?? { screen: "list" });
  const setView = (v: MessengerView) => {
    setViewState(v);
    props.onViewChange?.(v);
  };
  const conversations = useStore(client.conversations);
  const current =
    view.screen === "thread" ? conversations.items.find((c) => c.id === view.conversationId) : undefined;

  useEffect(() => {
    if (view.screen === "thread" && !current) void client.getConversation(view.conversationId).catch(() => undefined);
  }, [client, view, current]);

  const title =
    view.screen === "thread" ? (current?.subject ?? "") : view.screen === "new" ? strings.newConversation : (props.title ?? strings.title);

  return (
    <div className="osw-messenger">
      <header className="osw-header">
        {view.screen !== "list" ? (
          <IconButton label={strings.back} onClick={() => setView({ screen: "list" })}>
            <BackIcon />
          </IconButton>
        ) : (
          <span className="osw-header-spacer" />
        )}
        <div className="osw-header-title">
          <h2>{title}</h2>
          {view.screen === "thread" && current && (
            <span className="osw-status" data-status={current.status}>
              {statusLabel(current.status, strings)}
            </span>
          )}
        </div>
        {view.screen === "list" && (
          <IconButton label={strings.newConversation} onClick={() => setView({ screen: "new" })}>
            <PlusIcon />
          </IconButton>
        )}
        {view.screen === "thread" && current && (
          <button
            type="button"
            className="osw-link-button"
            onClick={() =>
              void (current.status === "solved"
                ? client.reopenConversation(current.id)
                : client.closeConversation(current.id)
              ).catch(() => undefined)
            }
          >
            {current.status === "solved" ? strings.reopen : strings.markSolved}
          </button>
        )}
        {props.onClose && (
          <IconButton label={strings.close} onClick={props.onClose}>
            <CloseIcon />
          </IconButton>
        )}
      </header>
      <ConnectionBanner />
      <div className="osw-body">
        {view.screen === "list" && (
          <ConversationList
            filter={props.filter}
            onSelect={(c: Conversation) => setView({ screen: "thread", conversationId: c.id })}
            onStart={() => setView({ screen: "new" })}
          />
        )}
        {view.screen === "new" && (
          <NewConversation
            context={props.context}
            allowAttachments={props.allowAttachments}
            onStarted={(c) => setView({ screen: "thread", conversationId: c.id })}
          />
        )}
        {view.screen === "thread" && (
          <>
            <MessageList conversationId={view.conversationId} />
            <Composer conversationId={view.conversationId} allowAttachments={props.allowAttachments} />
          </>
        )}
      </div>
    </div>
  );
}

export function Launcher({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { client, strings } = useOsewaUI();
  const unread = useUnreadCount(client);
  return (
    <button
      type="button"
      className="osw-launcher"
      aria-label={open ? strings.close : strings.launcherLabel(unread.total)}
      aria-expanded={open}
      onClick={onToggle}
    >
      {open ? <CloseIcon /> : <ChatIcon />}
      {!open && <Badge count={unread.total} label={strings.unread(unread.total)} />}
    </button>
  );
}

export interface MessengerPanelProps extends MessengerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  position?: "bottom-right" | "bottom-left";
  launcher?: boolean;
}

export function MessengerPanel({ open, onOpenChange, position = "bottom-right", launcher = true, ...rest }: MessengerPanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = (document.activeElement as HTMLElement | null) ?? null;
    const first = panel.current?.querySelector<HTMLElement>(
      "button, [href], input, textarea, select, [tabindex]:not([tabindex='-1'])",
    );
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      returnFocus.current?.focus?.();
    };
  }, [open, onOpenChange]);

  return (
    <div className="osw-floating" data-position={position} data-open={open || undefined}>
      {open && (
        <div ref={panel} className="osw-panel" role="dialog" aria-modal="false" aria-label={rest.title ?? "Support"}>
          <Messenger {...rest} onClose={() => onOpenChange(false)} />
        </div>
      )}
      {launcher && <Launcher open={open} onToggle={() => onOpenChange(!open)} />}
    </div>
  );
}

export interface OsewaMessengerProps extends OsewaUIOptions, MessengerProps {
  className?: string;
}

export function OsewaMessenger({ client, locale, strings, theme, colorScheme, components, className, ...messenger }: OsewaMessengerProps) {
  return (
    <OsewaUIProvider
      client={client}
      locale={locale}
      strings={strings}
      theme={theme}
      colorScheme={colorScheme}
      components={components}
      className={className}
    >
      <Messenger {...messenger} />
    </OsewaUIProvider>
  );
}

export interface OsewaFloatingMessengerProps extends OsewaUIOptions, MessengerProps {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  position?: "bottom-right" | "bottom-left";
  launcher?: boolean;
  children?: ReactNode;
}

export function OsewaFloatingMessenger({
  client,
  locale,
  strings,
  theme,
  colorScheme,
  components,
  defaultOpen = false,
  open: controlled,
  onOpenChange,
  ...rest
}: OsewaFloatingMessengerProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const open = controlled ?? uncontrolled;
  const setOpen = (v: boolean) => {
    if (controlled === undefined) setUncontrolled(v);
    onOpenChange?.(v);
  };
  return (
    <OsewaUIProvider client={client} locale={locale} strings={strings} theme={theme} colorScheme={colorScheme} components={components}>
      <MessengerPanel {...rest} open={open} onOpenChange={setOpen} />
    </OsewaUIProvider>
  );
}
