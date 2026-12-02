import type { PropRow } from "./kit.tsx";

export const uiOptionRows: PropRow[] = [
  {
    name: "client",
    type: "OsewaMessaging",
    required: true,
    description: "The client from createOsewaMessaging (or createFakeMessaging in tests).",
  },
  {
    name: "locale",
    type: "string",
    fallback: "client.locale, then navigator.language, then \"en\"",
    description: "Picks the built-in strings (en, es) and formats dates and times. Also set as lang on the root element.",
  },
  {
    name: "strings",
    type: "Partial<Strings>",
    description: "Overrides for individual strings, merged over the built-in set for the locale.",
  },
  {
    name: "theme",
    type: "Theme",
    description: "Theme values, written as --osw-* CSS variables on the root element.",
  },
  {
    name: "colorScheme",
    type: "\"light\" | \"dark\" | \"auto\"",
    fallback: "\"auto\"",
    description: "auto follows prefers-color-scheme.",
  },
  {
    name: "components",
    type: "ComponentOverrides",
    description: "Replace the message bubble, the avatar or the empty state with your own components.",
  },
];

export const providerOnlyRows: PropRow[] = [
  {
    name: "className",
    type: "string",
    description: "Added next to osw-root on the wrapping element.",
  },
  {
    name: "children",
    type: "ReactNode",
    required: true,
    description: "The kit components to render inside the provider.",
  },
];

export const messengerRows: PropRow[] = [
  {
    name: "initialView",
    type: "MessengerView",
    fallback: "{ screen: \"list\" }",
    description: "Screen to open on: { screen: \"list\" }, { screen: \"new\" } or { screen: \"thread\", conversationId }.",
  },
  {
    name: "filter",
    type: "ListConversationsInput",
    fallback: "{ status: \"any\" }",
    description: "Which conversations the list shows: status, query, pageSize, pageToken.",
  },
  {
    name: "context",
    type: "Record<string, string>",
    description: "Sent with every conversation started from the new conversation form. Agents see it on the ticket as App context.",
  },
  {
    name: "onClose",
    type: "() => void",
    description: "When set, the header shows a close button that calls it.",
  },
  {
    name: "title",
    type: "string",
    fallback: "strings.title",
    description: "Header title on the conversation list.",
  },
  {
    name: "allowAttachments",
    type: "boolean",
    fallback: "true",
    description: "Passed to the composer and the new conversation form.",
  },
  {
    name: "onViewChange",
    type: "(view: MessengerView) => void",
    description: "Called every time the messenger moves to another screen.",
  },
];

export const osewaMessengerOnlyRows: PropRow[] = [
  {
    name: "className",
    type: "string",
    description: "Added next to osw-root on the wrapping element. Use it to size the messenger.",
  },
];

export const panelRows: PropRow[] = [
  {
    name: "position",
    type: "\"bottom-right\" | \"bottom-left\"",
    fallback: "\"bottom-right\"",
    description: "Corner of the viewport the launcher and panel sit in.",
  },
  {
    name: "launcher",
    type: "boolean",
    fallback: "true",
    description: "Set to false to hide the built-in launcher and open the panel from your own button.",
  },
];

export const floatingOnlyRows: PropRow[] = [
  {
    name: "defaultOpen",
    type: "boolean",
    fallback: "false",
    description: "Initial open state when uncontrolled.",
  },
  {
    name: "open",
    type: "boolean",
    description: "Controls the open state. Leave undefined to let the component manage it.",
  },
  {
    name: "onOpenChange",
    type: "(open: boolean) => void",
    description: "Called when the launcher, the close button or Escape changes the open state.",
  },
  ...panelRows,
  {
    name: "children",
    type: "ReactNode",
    description: "Accepted by the type. The component does not render it.",
  },
];

export const messengerPanelRows: PropRow[] = [
  {
    name: "open",
    type: "boolean",
    required: true,
    description: "Whether the panel is shown.",
  },
  {
    name: "onOpenChange",
    type: "(open: boolean) => void",
    required: true,
    description: "Called by the launcher, the close button and Escape.",
  },
  ...panelRows,
];

export const conversationListRows: PropRow[] = [
  {
    name: "onSelect",
    type: "(conversation: Conversation) => void",
    required: true,
    description: "Called when a conversation row is activated.",
  },
  {
    name: "onStart",
    type: "() => void",
    required: true,
    description: "Called by the empty state's New conversation button.",
  },
  {
    name: "filter",
    type: "ListConversationsInput",
    fallback: "{ status: \"any\" }",
    description: "status (\"open\", \"awaiting_reply\", \"solved\" or \"any\"), query, pageSize, pageToken.",
  },
  {
    name: "selectedId",
    type: "string",
    description: "Marks that conversation's row with aria-current, for layouts that keep the list visible next to the thread.",
  },
];

export const messageListRows: PropRow[] = [
  {
    name: "conversationId",
    type: "string",
    required: true,
    description: "The conversation whose messages to show.",
  },
  {
    name: "markRead",
    type: "boolean",
    fallback: "true",
    description: "Marks the conversation as read while the list is on screen. Set to false for previews.",
  },
];

export const composerRows: PropRow[] = [
  {
    name: "conversationId",
    type: "string",
    required: true,
    description: "The conversation to send to.",
  },
  {
    name: "disabled",
    type: "boolean",
    description: "Disables the text area, the attach button and sending.",
  },
  {
    name: "allowAttachments",
    type: "boolean",
    fallback: "true",
    description: "Shows the attach button and accepts dropped and pasted files.",
  },
];

export const newConversationRows: PropRow[] = [
  {
    name: "onStarted",
    type: "(conversation: Conversation) => void",
    required: true,
    description: "Called with the new conversation once it has been created.",
  },
  {
    name: "context",
    type: "Record<string, string>",
    description: "Sent with the conversation. Agents see it on the ticket as App context.",
  },
  {
    name: "defaultSubject",
    type: "string",
    fallback: "\"\"",
    description: "Initial value of the subject field.",
  },
  {
    name: "allowAttachments",
    type: "boolean",
    fallback: "true",
    description: "Shows the attach button.",
  },
];

export const launcherRows: PropRow[] = [
  {
    name: "open",
    type: "boolean",
    required: true,
    description: "Shows the close icon when true, the chat icon and unread badge when false.",
  },
  {
    name: "onToggle",
    type: "() => void",
    required: true,
    description: "Called when the button is activated.",
  },
];

export const componentOverrideRows: PropRow[] = [
  {
    name: "Message",
    type: "ComponentType<MessageProps>",
    description: "Replaces the bubble for every message. You render the body, attachments, status and time.",
  },
  {
    name: "Avatar",
    type: "ComponentType<AvatarProps>",
    description: "Replaces the avatar in the conversation list and next to agent messages.",
  },
  {
    name: "EmptyState",
    type: "ComponentType<{ onStart: () => void }>",
    description: "Replaces the conversation list's empty state.",
  },
];

export const messagePropRows: PropRow[] = [
  {
    name: "message",
    type: "Message",
    required: true,
    description: "id, body, senderType, senderName, createdAt, attachments, status (\"sending\", \"sent\" or \"failed\"), isAI, clientMessageId.",
  },
  {
    name: "group",
    type: "MessageGroup",
    required: true,
    description: "The run of consecutive messages from one sender that this message belongs to.",
  },
  {
    name: "isFirstInGroup",
    type: "boolean",
    required: true,
    description: "True for the first message of the group.",
  },
  {
    name: "isLastInGroup",
    type: "boolean",
    required: true,
    description: "True for the last message of the group. The built-in bubble shows the time here.",
  },
  {
    name: "seen",
    type: "boolean",
    required: true,
    description: "True for the latest message from the customer that an agent has read or answered. The built-in bubble shows the Seen label here.",
  },
];

export const avatarPropRows: PropRow[] = [
  {
    name: "name",
    type: "string",
    required: true,
    description: "Sender name. The built-in avatar shows its initials.",
  },
  {
    name: "url",
    type: "string",
    description: "Avatar image URL, when the sender has one.",
  },
  {
    name: "isAI",
    type: "boolean",
    required: true,
    description: "True for the AI agent. The built-in avatar shows a spark icon.",
  },
  {
    name: "size",
    type: "number",
    fallback: "28",
    description: "Diameter in pixels.",
  },
];
