import type { ColorScheme, Theme } from "@osewa/messaging-ui";

export const themes: Record<string, Theme> = {
  Default: {},
  Rose: { accent: "#9D3F5F", radius: "14px", bubbleRadius: "18px", fontFamily: "Inter, system-ui, sans-serif" },
  Square: { accent: "#0f766e", radius: "2px", bubbleRadius: "4px" },
};

export const locales: Record<string, string> = { en: "English", es: "Español" };

const schemes: ColorScheme[] = ["auto", "light", "dark"];

export interface Settings {
  theme: string;
  scheme: ColorScheme;
  locale: string;
}

export interface UiProps {
  theme: Theme | undefined;
  colorScheme: ColorScheme;
  locale: string;
}

export function uiProps(settings: Settings): UiProps {
  return { theme: themes[settings.theme], colorScheme: settings.scheme, locale: settings.locale };
}

export function SettingsControls({ settings, onChange }: { settings: Settings; onChange: (next: Settings) => void }) {
  return (
    <div className="pg-controls">
      <label>
        <span>Theme</span>
        <select value={settings.theme} onChange={(e) => onChange({ ...settings, theme: e.target.value })}>
          {Object.keys(themes).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Scheme</span>
        <select value={settings.scheme} onChange={(e) => onChange({ ...settings, scheme: e.target.value as ColorScheme })}>
          {schemes.map((scheme) => (
            <option key={scheme}>{scheme}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Language</span>
        <select value={settings.locale} onChange={(e) => onChange({ ...settings, locale: e.target.value })}>
          {Object.entries(locales).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
