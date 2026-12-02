import type { CSSProperties } from "react";

export interface Theme {
  accent?: string;
  accentText?: string;
  background?: string;
  surface?: string;
  text?: string;
  mutedText?: string;
  border?: string;
  customerBubble?: string;
  customerBubbleText?: string;
  agentBubble?: string;
  agentBubbleText?: string;
  danger?: string;
  radius?: string;
  bubbleRadius?: string;
  fontFamily?: string;
  fontSize?: string;
  spacing?: string;
}

export type ColorScheme = "light" | "dark" | "auto";

const variableByKey: Record<keyof Theme, string> = {
  accent: "--osw-accent",
  accentText: "--osw-accent-text",
  background: "--osw-bg",
  surface: "--osw-surface",
  text: "--osw-text",
  mutedText: "--osw-muted",
  border: "--osw-border",
  customerBubble: "--osw-customer-bubble",
  customerBubbleText: "--osw-customer-bubble-text",
  agentBubble: "--osw-agent-bubble",
  agentBubbleText: "--osw-agent-bubble-text",
  danger: "--osw-danger",
  radius: "--osw-radius",
  bubbleRadius: "--osw-bubble-radius",
  fontFamily: "--osw-font",
  fontSize: "--osw-font-size",
  spacing: "--osw-space",
};

export function themeStyle(theme: Theme | undefined): CSSProperties {
  const style: Record<string, string> = {};
  if (!theme) return style;
  for (const [key, value] of Object.entries(theme)) {
    const variable = variableByKey[key as keyof Theme];
    if (variable && value) style[variable] = value;
  }
  return style as CSSProperties;
}
