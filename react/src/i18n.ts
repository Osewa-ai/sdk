export interface WidgetStrings {
  openChat: string;
  closeChat: string;
  chatTitle: string;
  openPortal: string;
  closePortal: string;
  portalTitle: string;
}

const EN: WidgetStrings = {
  openChat: "Open support chat",
  closeChat: "Close support chat",
  chatTitle: "Support chat",
  openPortal: "Open support portal",
  closePortal: "Close support portal",
  portalTitle: "Support portal",
};

const ES: WidgetStrings = {
  openChat: "Abrir chat de soporte",
  closeChat: "Cerrar chat de soporte",
  chatTitle: "Chat de soporte",
  openPortal: "Abrir portal de soporte",
  closePortal: "Cerrar portal de soporte",
  portalTitle: "Portal de soporte",
};

const STRINGS: Record<string, WidgetStrings> = { en: EN, es: ES };

export function primarySubtag(locale?: string): string {
  return (locale || "").toLowerCase().split("-")[0] ?? "";
}

export function widgetStrings(locale?: string): WidgetStrings {
  return STRINGS[primarySubtag(locale)] ?? EN;
}

export function resolveLocale(explicit?: string): string | undefined {
  if (explicit) return explicit;
  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language;
  }
  return undefined;
}
