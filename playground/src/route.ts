import { useEffect, useState } from "react";

export type View = "components" | "playground";

export interface Route {
  view: View;
  section: string | null;
}

export function parseRoute(hash: string): Route {
  const [first, second] = hash.replace(/^#\/?/, "").split("/");
  if (first === "playground") return { view: "playground", section: null };
  return { view: "components", section: second || null };
}

export function sectionHref(id: string): string {
  return `#/components/${id}`;
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
