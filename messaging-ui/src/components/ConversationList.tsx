import type { Conversation, ConversationStatus, ListConversationsInput } from "@osewa/messaging";
import { plainText, useConversations } from "@osewa/messaging-react";
import { useOsewaUI } from "../context.tsx";
import { formatRelative, type Strings } from "../strings.ts";
import { Avatar, Badge, PlusIcon } from "./basics.tsx";

export interface ConversationListProps {
  onSelect: (conversation: Conversation) => void;
  onStart: () => void;
  filter?: ListConversationsInput;
  selectedId?: string;
}

export function statusLabel(status: ConversationStatus, s: Strings): string {
  return status === "solved" ? s.statusSolved : status === "awaiting_reply" ? s.statusAwaitingReply : s.statusOpen;
}

export function ConversationList({ onSelect, onStart, filter, selectedId }: ConversationListProps) {
  const { client, strings, locale, components } = useOsewaUI();
  const { items, loading, loaded, hasMore, loadMore, error, refresh } = useConversations(
    client,
    filter ?? { status: "any" },
  );

  if (!loaded && loading) {
    return (
      <div className="osw-list-state" role="status">
        {strings.loading}
      </div>
    );
  }
  if (!loaded && error) {
    return (
      <div className="osw-list-state" role="alert">
        <p>{strings.errorGeneric}</p>
        <button type="button" className="osw-button" onClick={() => void refresh()}>
          {strings.retry}
        </button>
      </div>
    );
  }
  if (items.length === 0) {
    const Empty = components.EmptyState;
    if (Empty) return <Empty onStart={onStart} />;
    return (
      <div className="osw-empty">
        <p className="osw-empty-title">{strings.conversationsEmpty}</p>
        <p className="osw-muted">{strings.conversationsEmptyHint}</p>
        <button type="button" className="osw-button osw-button-primary" onClick={onStart}>
          <PlusIcon />
          {strings.newConversation}
        </button>
      </div>
    );
  }

  return (
    <div className="osw-list">
      <ul className="osw-conversations" aria-label={strings.title}>
        {items.map((c) => {
          const agent = c.assignedAgent;
          return (
            <li key={c.id}>
              <button
                type="button"
                className="osw-conversation"
                aria-current={c.id === selectedId ? "true" : undefined}
                data-unread={c.unreadCount > 0 || undefined}
                onClick={() => onSelect(c)}
              >
                <Avatar name={agent?.name || strings.title} url={agent?.avatarUrl} isAI={false} size={36} />
                <span className="osw-conversation-body">
                  <span className="osw-conversation-top">
                    <span className="osw-conversation-subject">{c.subject}</span>
                    <time className="osw-muted" dateTime={c.lastActivityAt.toISOString()}>
                      {formatRelative(c.lastActivityAt, locale)}
                    </time>
                  </span>
                  <span className="osw-conversation-bottom">
                    <span className="osw-conversation-preview">
                      {c.lastMessage ? `${c.lastMessage.senderName}: ${plainText(c.lastMessage.body)}` : statusLabel(c.status, strings)}
                    </span>
                    <Badge count={c.unreadCount} label={strings.unread(c.unreadCount)} />
                  </span>
                  <span className="osw-status" data-status={c.status}>
                    {statusLabel(c.status, strings)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <button type="button" className="osw-button osw-load-more" onClick={() => void loadMore()} disabled={loading}>
          {loading ? strings.loading : strings.loadMore}
        </button>
      )}
    </div>
  );
}
