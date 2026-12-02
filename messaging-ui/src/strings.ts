export interface Strings {
  title: string;
  newConversation: string;
  conversationsEmpty: string;
  conversationsEmptyHint: string;
  loadMore: string;
  loading: string;
  back: string;
  close: string;
  open: string;
  subjectLabel: string;
  subjectPlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  start: string;
  starting: string;
  send: string;
  attach: string;
  removeAttachment: (name: string) => string;
  dropFiles: string;
  earlier: string;
  jumpToLatest: (unseen: number) => string;
  typing: (names: string[]) => string;
  you: string;
  ai: string;
  sending: string;
  failed: string;
  seen: string;
  retry: string;
  discard: string;
  statusOpen: string;
  statusAwaitingReply: string;
  statusSolved: string;
  markSolved: string;
  reopen: string;
  connecting: string;
  reconnecting: string;
  offline: string;
  errorGeneric: string;
  unread: (n: number) => string;
  launcherLabel: (unread: number) => string;
  today: string;
  yesterday: string;
}

const en: Strings = {
  title: "Support",
  newConversation: "New conversation",
  conversationsEmpty: "No conversations yet",
  conversationsEmptyHint: "Ask us anything and we will reply here.",
  loadMore: "Show more",
  loading: "Loading…",
  back: "Back",
  close: "Close",
  open: "Open support",
  subjectLabel: "Subject",
  subjectPlaceholder: "What do you need help with?",
  messageLabel: "Message",
  messagePlaceholder: "Write a message…",
  start: "Start conversation",
  starting: "Starting…",
  send: "Send",
  attach: "Attach files",
  removeAttachment: (name) => `Remove ${name}`,
  dropFiles: "Drop files to attach",
  earlier: "Load earlier messages",
  jumpToLatest: (n) => (n > 0 ? `${n} new ${n === 1 ? "message" : "messages"}` : "Jump to latest"),
  typing: (names) =>
    names.length === 0 ? "" : names.length === 1 ? `${names[0]} is typing…` : `${names.join(", ")} are typing…`,
  you: "You",
  ai: "AI",
  sending: "Sending…",
  failed: "Not sent",
  seen: "Seen",
  retry: "Retry",
  discard: "Discard",
  statusOpen: "Open",
  statusAwaitingReply: "Awaiting your reply",
  statusSolved: "Solved",
  markSolved: "Mark as solved",
  reopen: "Reopen",
  connecting: "Connecting…",
  reconnecting: "Reconnecting…",
  offline: "You are offline. Messages will send when you reconnect.",
  errorGeneric: "Something went wrong. Try again.",
  unread: (n) => `${n} unread`,
  launcherLabel: (n) => (n > 0 ? `Open support, ${n} unread` : "Open support"),
  today: "Today",
  yesterday: "Yesterday",
};

const es: Strings = {
  title: "Soporte",
  newConversation: "Nueva conversación",
  conversationsEmpty: "Aún no hay conversaciones",
  conversationsEmptyHint: "Pregúntanos lo que necesites y te responderemos aquí.",
  loadMore: "Ver más",
  loading: "Cargando…",
  back: "Atrás",
  close: "Cerrar",
  open: "Abrir soporte",
  subjectLabel: "Asunto",
  subjectPlaceholder: "¿Con qué necesitas ayuda?",
  messageLabel: "Mensaje",
  messagePlaceholder: "Escribe un mensaje…",
  start: "Iniciar conversación",
  starting: "Iniciando…",
  send: "Enviar",
  attach: "Adjuntar archivos",
  removeAttachment: (name) => `Quitar ${name}`,
  dropFiles: "Suelta los archivos para adjuntarlos",
  earlier: "Cargar mensajes anteriores",
  jumpToLatest: (n) => (n > 0 ? `${n} ${n === 1 ? "mensaje nuevo" : "mensajes nuevos"}` : "Ir al final"),
  typing: (names) =>
    names.length === 0 ? "" : names.length === 1 ? `${names[0]} está escribiendo…` : `${names.join(", ")} están escribiendo…`,
  you: "Tú",
  ai: "IA",
  sending: "Enviando…",
  failed: "No enviado",
  seen: "Visto",
  retry: "Reintentar",
  discard: "Descartar",
  statusOpen: "Abierta",
  statusAwaitingReply: "Esperando tu respuesta",
  statusSolved: "Resuelta",
  markSolved: "Marcar como resuelta",
  reopen: "Reabrir",
  connecting: "Conectando…",
  reconnecting: "Reconectando…",
  offline: "Sin conexión. Los mensajes se enviarán al reconectar.",
  errorGeneric: "Algo salió mal. Inténtalo de nuevo.",
  unread: (n) => `${n} sin leer`,
  launcherLabel: (n) => (n > 0 ? `Abrir soporte, ${n} sin leer` : "Abrir soporte"),
  today: "Hoy",
  yesterday: "Ayer",
};

export const builtInStrings: Record<string, Strings> = { en, es };

export function resolveStrings(locale: string, overrides?: Partial<Strings>): Strings {
  const lang = locale.toLowerCase().split(/[-_]/)[0] ?? "en";
  return { ...(builtInStrings[lang] ?? en), ...overrides };
}

export function formatTime(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(d);
}

export function formatDay(d: Date, locale: string, strings: Strings, now = new Date()): string {
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return strings.today;
  if (diff === 1) return strings.yesterday;
  return new Intl.DateTimeFormat(locale, {
    weekday: diff < 7 ? "long" : undefined,
    month: diff < 7 ? undefined : "short",
    day: diff < 7 ? undefined : "numeric",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(d);
}

export function formatRelative(d: Date, locale: string, now = new Date()): string {
  const seconds = Math.round((d.getTime() - now.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86_400) return rtf.format(Math.round(seconds / 86_400), "day");
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(d);
}
