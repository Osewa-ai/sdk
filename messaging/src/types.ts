export type ConnectionState = "idle" | "connecting" | "connected" | "reconnecting" | "offline";

export type ConversationStatus = "open" | "awaiting_reply" | "solved";

export type SenderType = "customer" | "agent" | "bot";

export type MessageStatus = "sending" | "sent" | "failed";

export interface Customer {
  id: string;
  email: string;
  name: string;
}

export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  downloadUrl?: string;
  inlineUrl?: string;
}

export interface Message {
  id: string;
  conversationId: string;
  clientMessageId?: string;
  senderType: SenderType;
  senderName: string;
  senderAvatarUrl?: string;
  body: string;
  createdAt: Date;
  attachments: Attachment[];
  status: MessageStatus;
  isAI: boolean;
  error?: Error;
}

export interface AssignedAgent {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface Conversation {
  id: string;
  ticketNumber: number;
  subject: string;
  status: ConversationStatus;
  rawStatus: string;
  lastMessage?: { body: string; senderName: string; at: Date };
  lastActivityAt: Date;
  createdAt: Date;
  messageCount: number;
  unreadCount: number;
  agentLastReadAt?: Date;
  context: Record<string, string>;
  assignedAgent?: AssignedAgent;
}

export interface UnreadSummary {
  total: number;
  conversations: number;
}

export interface Typist {
  senderType: SenderType;
  name: string;
  expiresAt: number;
}

export interface Page<T> {
  items: T[];
  nextPageToken?: string;
  totalCount: number;
}

export interface SessionGrant {
  token: string;
  expiresAt: number;
  customer: Customer;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SessionCacheOptions {
  userKey: string;
  storage?: KeyValueStorage | null;
}

export interface SessionStrategy {
  obtain(): Promise<SessionGrant>;
}

export interface StartConversationInput {
  subject: string;
  body: string;
  description?: string;
  attachments?: Blob[];
  clientMessageId?: string;
  context?: Record<string, string>;
}

export interface SendInput {
  body: string;
  attachments?: Blob[];
  clientMessageId?: string;
}

export interface ListConversationsInput {
  status?: ConversationStatus | "any";
  query?: string;
  pageSize?: number;
  pageToken?: string;
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
