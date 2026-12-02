import type { Attachment } from "@osewa/messaging";
import {
  groupMessages,
  lastSeenMessageId,
  renderMessageText,
  useComposer,
  useMarkReadWhenVisible,
  useMediaUrl,
  useMessages,
  useScrollAnchor,
  useStore,
  type MessageGroup,
} from "@osewa/messaging-react";
import { useMemo, useRef } from "react";
import { useOsewaUI, type MessageProps } from "../context.tsx";
import { formatDay, formatTime } from "../strings.ts";
import { Avatar, FileIcon } from "./basics.tsx";

export interface MessageListProps {
  conversationId: string;
  markRead?: boolean;
}

export function MessageList({ conversationId, markRead = true }: MessageListProps) {
  const { client, strings, locale } = useOsewaUI();
  const { messages, typing, loading, loaded, hasEarlier, loadingEarlier, loadEarlier, error, reload } = useMessages(
    client,
    conversationId,
  );
  useMarkReadWhenVisible(client, conversationId, markRead);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { atBottom, unseen, scrollToBottom } = useScrollAnchor(scrollRef, messages);
  const sections = useMemo(() => groupMessages(messages), [messages]);
  const agentLastReadAt = useStore(client.conversations).items.find((c) => c.id === conversationId)?.agentLastReadAt;
  const seenId = useMemo(() => lastSeenMessageId(messages, agentLastReadAt), [messages, agentLastReadAt]);
  const typingNames = typing.map((t) => t.name).filter(Boolean);

  return (
    <div className="osw-thread">
      <div className="osw-scroll" ref={scrollRef}>
        {hasEarlier && (
          <button type="button" className="osw-button osw-earlier" onClick={() => void loadEarlier()} disabled={loadingEarlier}>
            {loadingEarlier ? strings.loading : strings.earlier}
          </button>
        )}
        {!loaded && loading && (
          <div className="osw-list-state" role="status">
            {strings.loading}
          </div>
        )}
        {!loaded && error && (
          <div className="osw-list-state" role="alert">
            <p>{strings.errorGeneric}</p>
            <button type="button" className="osw-button" onClick={() => void reload()}>
              {strings.retry}
            </button>
          </div>
        )}
        <div role="log" aria-live="polite" aria-relevant="additions" className="osw-log">
          {sections.map((section) => (
            <section key={section.key} className="osw-day" aria-label={formatDay(section.day, locale, strings)}>
              <div className="osw-day-label" aria-hidden="true">
                <span>{formatDay(section.day, locale, strings)}</span>
              </div>
              {section.groups.map((group) => (
                <Group key={group.key} group={group} conversationId={conversationId} seenId={seenId} />
              ))}
            </section>
          ))}
        </div>
        {typingNames.length > 0 && (
          <div className="osw-typing" role="status">
            <span className="osw-typing-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {strings.typing(typingNames)}
          </div>
        )}
      </div>
      {!atBottom && (
        <button type="button" className="osw-jump" onClick={() => scrollToBottom("smooth")}>
          {strings.jumpToLatest(unseen)}
        </button>
      )}
    </div>
  );
}

function Group({
  group,
  conversationId,
  seenId,
}: {
  group: MessageGroup;
  conversationId: string;
  seenId: string | undefined;
}) {
  const { strings, components } = useOsewaUI();
  const mine = group.senderType === "customer";
  const Custom = components.Message;
  return (
    <div className="osw-group" data-side={mine ? "end" : "start"}>
      {!mine && <Avatar name={group.senderName} url={group.senderAvatarUrl} isAI={group.isAI} />}
      <div className="osw-group-body">
        {!mine && (
          <div className="osw-sender">
            {group.senderName}
            {group.isAI && <span className="osw-ai-tag">{strings.ai}</span>}
          </div>
        )}
        {group.messages.map((m, i) => {
          const props: MessageProps = {
            message: m,
            group,
            isFirstInGroup: i === 0,
            isLastInGroup: i === group.messages.length - 1,
            seen: seenId !== undefined && m.id === seenId,
          };
          return Custom ? (
            <Custom key={m.clientMessageId ?? m.id} {...props} />
          ) : (
            <Bubble key={m.clientMessageId ?? m.id} {...props} conversationId={conversationId} />
          );
        })}
      </div>
    </div>
  );
}

function Bubble({ message, isLastInGroup, seen, conversationId }: MessageProps & { conversationId: string }) {
  const { client, strings, locale } = useOsewaUI();
  const { retry, discard } = useComposer(client, conversationId);
  const mine = message.senderType === "customer";
  return (
    <div className="osw-message" data-status={message.status}>
      <div className="osw-bubble" data-side={mine ? "end" : "start"}>
        {message.body && <div className="osw-text">{renderMessageText(message.body)}</div>}
        {message.attachments.length > 0 && (
          <div className="osw-attachments">
            {message.attachments.map((a) => (
              <AttachmentView key={a.id} attachment={a} />
            ))}
          </div>
        )}
      </div>
      {(isLastInGroup || seen || message.status !== "sent") && (
        <div className="osw-meta">
          {message.status === "sending" && <span>{strings.sending}</span>}
          {message.status === "failed" && message.clientMessageId && (
            <span className="osw-failed" role="alert">
              {strings.failed}
              <button type="button" className="osw-link-button" onClick={() => void retry(message.clientMessageId as string)}>
                {strings.retry}
              </button>
              <button type="button" className="osw-link-button" onClick={() => discard(message.clientMessageId as string)}>
                {strings.discard}
              </button>
            </span>
          )}
          {message.status === "sent" && (
            <time dateTime={message.createdAt.toISOString()}>{formatTime(message.createdAt, locale)}</time>
          )}
          {seen && <span className="osw-seen">{strings.seen}</span>}
        </div>
      )}
    </div>
  );
}

function AttachmentView({ attachment }: { attachment: Attachment }) {
  const { client } = useOsewaUI();
  const isImage = attachment.contentType.startsWith("image/");
  const local = attachment.id.startsWith("local:");
  const preferred = isImage ? (attachment.inlineUrl ?? attachment.downloadUrl) : attachment.downloadUrl;
  const media = useMediaUrl(client, local ? undefined : preferred);
  if (isImage && media.src) {
    return (
      <a className="osw-image" href={media.src} target="_blank" rel="noopener noreferrer">
        <img src={media.src} alt={attachment.filename} loading="lazy" />
      </a>
    );
  }
  return (
    <a
      className="osw-file"
      href={media.src}
      download={attachment.filename}
      aria-disabled={media.src ? undefined : "true"}
      onClick={(e) => {
        if (!media.src) e.preventDefault();
      }}
    >
      <FileIcon />
      <span>{attachment.filename}</span>
      <span className="osw-muted">{formatBytes(attachment.size)}</span>
    </a>
  );
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

