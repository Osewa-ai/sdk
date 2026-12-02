import type { Attachment, Conversation, ConversationStatus, Message, SenderType } from "./types.ts";

export interface WireProfilePictureUrls {
  original?: string;
  large?: string;
  medium?: string;
  small?: string;
}

export interface WireAttachment {
  id?: string;
  filename?: string;
  contentType?: string;
  content_type?: string;
  size?: string | number;
  downloadUrl?: string;
  inlineUrl?: string;
}

export interface WireTicket {
  id?: string;
  ticketNumber?: string | number;
  subject?: string;
  status?: string;
  latestMessage?: string;
  latestMessageSender?: string;
  latestMessageAt?: string;
  messageCount?: number;
  createdAt?: string;
  updatedAt?: string;
  lastActivityAt?: string;
  assignedAgentId?: string;
  assignedAgentName?: string;
  assignedAgentProfilePictureUrls?: WireProfilePictureUrls;
  conversationId?: string;
  unreadCount?: number;
  agentLastReadAt?: string;
  context?: Record<string, string>;
}

export interface WireMessage {
  id?: string;
  senderType?: string;
  senderName?: string;
  body?: string;
  createdAt?: string;
  profilePictureUrls?: WireProfilePictureUrls;
  metadata?: Record<string, string>;
  attachments?: WireAttachment[];
  clientMessageId?: string;
}

export interface WirePagination {
  nextPageToken?: string;
  totalCount?: number;
}

export interface WireEvent {
  event?: string;
  conversationId?: string;
  ticketId?: string;
  messageEvent?: WireMessage & { conversationId?: string; customerId?: string; agentId?: string };
  ticketEvent?: { id?: string; status?: string; priority?: string; subject?: string };
  typingEvent?: { conversationId?: string; senderType?: string; senderName?: string; ttlSeconds?: number };
  conversationReadEvent?: { conversationId?: string; ticketId?: string; readerType?: string; lastReadAt?: string };
}

export function conversationStatus(raw: string | undefined): ConversationStatus {
  switch (raw) {
    case "waiting_on_customer":
      return "awaiting_reply";
    case "resolved":
    case "closed":
      return "solved";
    default:
      return "open";
  }
}

export function viewForStatus(status: ConversationStatus | "any" | undefined): string | undefined {
  switch (status) {
    case "open":
      return "CUSTOMER_TICKET_VIEW_OPEN";
    case "awaiting_reply":
      return "CUSTOMER_TICKET_VIEW_AWAITING_REPLY";
    case "solved":
      return "CUSTOMER_TICKET_VIEW_SOLVED";
    case "any":
      return "CUSTOMER_TICKET_VIEW_ANY";
    default:
      return undefined;
  }
}

export function senderType(raw: string | undefined): SenderType {
  const v = (raw ?? "").toLowerCase().replace(/^sender_type_/, "");
  if (v === "agent" || v === "bot") return v;
  return "customer";
}

export function absoluteUrl(baseUrl: string, url: string | undefined): string | undefined {
  if (!url) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  return baseUrl + (url.startsWith("/") ? url : `/${url}`);
}

function date(raw: string | undefined, fallback = 0): Date {
  const t = raw ? Date.parse(raw) : NaN;
  return new Date(Number.isNaN(t) ? fallback : t);
}

function avatar(baseUrl: string, urls: WireProfilePictureUrls | undefined): string | undefined {
  return absoluteUrl(baseUrl, urls?.medium || urls?.small || urls?.large || urls?.original);
}

export function toAttachment(baseUrl: string, a: WireAttachment): Attachment {
  const out: Attachment = {
    id: a.id ?? "",
    filename: a.filename ?? "",
    contentType: a.contentType ?? a.content_type ?? "",
    size: Number(a.size ?? 0),
  };
  const download = absoluteUrl(baseUrl, a.downloadUrl);
  const inline = absoluteUrl(baseUrl, a.inlineUrl);
  if (download) out.downloadUrl = download;
  if (inline) out.inlineUrl = inline;
  return out;
}

export function toConversation(baseUrl: string, t: WireTicket): Conversation {
  const created = date(t.createdAt);
  const c: Conversation = {
    id: t.id ?? "",
    ticketNumber: Number(t.ticketNumber ?? 0),
    subject: t.subject ?? "",
    status: conversationStatus(t.status),
    rawStatus: t.status ?? "",
    lastActivityAt: date(t.lastActivityAt ?? t.updatedAt, created.getTime()),
    createdAt: created,
    messageCount: t.messageCount ?? 0,
    unreadCount: t.unreadCount ?? 0,
    context: { ...(t.context ?? {}) },
  };
  if (t.latestMessage !== undefined || t.latestMessageAt !== undefined) {
    c.lastMessage = {
      body: t.latestMessage ?? "",
      senderName: t.latestMessageSender ?? "",
      at: date(t.latestMessageAt, c.lastActivityAt.getTime()),
    };
  }
  if (t.assignedAgentId || t.assignedAgentName) {
    const agent: Conversation["assignedAgent"] = { id: t.assignedAgentId ?? "", name: t.assignedAgentName ?? "" };
    const url = avatar(baseUrl, t.assignedAgentProfilePictureUrls);
    if (url) agent.avatarUrl = url;
    c.assignedAgent = agent;
  }
  const agentRead = t.agentLastReadAt ? Date.parse(t.agentLastReadAt) : NaN;
  if (!Number.isNaN(agentRead)) c.agentLastReadAt = new Date(agentRead);
  return c;
}

export function toMessage(baseUrl: string, conversationId: string, m: WireMessage): Message {
  const msg: Message = {
    id: m.id ?? "",
    conversationId,
    senderType: senderType(m.senderType),
    senderName: m.senderName ?? "",
    body: m.body ?? "",
    createdAt: date(m.createdAt, Date.now()),
    attachments: (m.attachments ?? []).map((a) => toAttachment(baseUrl, a)),
    status: "sent",
    isAI: m.metadata?.ai_attribution === "true",
  };
  if (m.clientMessageId) msg.clientMessageId = m.clientMessageId;
  const url = avatar(baseUrl, m.profilePictureUrls);
  if (url) msg.senderAvatarUrl = url;
  return msg;
}
