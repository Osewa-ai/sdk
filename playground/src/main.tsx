import "@osewa/messaging-ui/styles.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PlaygroundView } from "./demo.tsx";
import { ComponentsView } from "./docs/ComponentsView.tsx";
import "./playground.css";
import { useHashRoute } from "./route.ts";
import { SettingsControls, uiProps, type Settings } from "./settings.tsx";

function App() {
  const route = useHashRoute();
  const [settings, setSettings] = useState<Settings>({ theme: "Default", scheme: "auto", locale: "en" });
  useEffect(() => {
    document.documentElement.dataset.scheme = settings.scheme;
  }, [settings.scheme]);
  return (
    <>
      <header className="site-header">
        <div className="site-title">
          <h1>Osewa messaging UI</h1>
          <p>
            <code>@osewa/messaging-ui</code> running on the in-memory fake
          </p>
        </div>
        <nav className="site-tabs" aria-label="Views">
          <a href="#/components" aria-current={route.view === "components" ? "page" : undefined}>
            Components
          </a>
          <a href="#/playground" aria-current={route.view === "playground" ? "page" : undefined}>
            Playground
          </a>
        </nav>
        <SettingsControls settings={settings} onChange={setSettings} />
      </header>
      <main>
        {route.view === "playground" ? (
          <PlaygroundView ui={uiProps(settings)} />
        ) : (
          <ComponentsView section={route.section} settings={settings} onSettings={setSettings} />
        )}
      </main>
      <footer className="site-footer">
        <a href="https://docs.osewa.ai/embedded-support/messaging-sdk/">Guide</a>
        <a href="https://github.com/osewa-ai/sdk">Source</a>
        <a href="https://www.npmjs.com/package/@osewa/messaging-ui">npm</a>
      </footer>
    </>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
