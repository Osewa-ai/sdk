import type { ConnectionState, OsewaMessaging } from "@osewa/messaging";
import { useConnectionState } from "@osewa/messaging-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { sectionHref } from "../route.ts";

export interface PropRow {
  name: string;
  type: string;
  required?: boolean;
  fallback?: string;
  description: ReactNode;
}

export function Section({ id, title, lead, children }: { id: string; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="docs-section">
      <h2>
        <a href={sectionHref(id)}>{title}</a>
      </h2>
      <p className="docs-lead">{lead}</p>
      {children}
    </section>
  );
}

export function Stage({ label, children, wide }: { label?: string; children: ReactNode; wide?: boolean }) {
  return (
    <figure className="docs-stage" data-wide={wide || undefined}>
      {label && <figcaption>{label}</figcaption>}
      {children}
    </figure>
  );
}

export function Stages({ children }: { children: ReactNode }) {
  return <div className="docs-stages">{children}</div>;
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="docs-note">{children}</p>;
}

export function Code({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const text = code.trim();
  const copy = () => {
    void navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => undefined,
    );
  };
  return (
    <div className="docs-code">
      <button type="button" onClick={copy} aria-live="polite">
        {copied ? "Copied" : "Copy"}
      </button>
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
    </div>
  );
}

export function DataTable({ caption, columns, rows }: { caption?: string; columns: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <div className="docs-table-wrap">
      <table className="docs-table">
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td key={columns[index]} data-label={columns[index]}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PropsTable({ caption, rows }: { caption?: string; rows: PropRow[] }) {
  return (
    <DataTable
      caption={caption}
      columns={["Prop", "Type", "Default", "Description"]}
      rows={rows.map((row) => ({
        key: row.name,
        cells: [
          <span className="docs-prop">
            <code>{row.name}</code>
            {row.required && <span className="docs-required">required</span>}
          </span>,
          <code className="docs-type">{row.type}</code>,
          row.fallback ? <code>{row.fallback}</code> : <span className="docs-none">none</span>,
          row.description,
        ],
      }))}
    />
  );
}

export function useOnceConnected(client: OsewaMessaging, action: () => void): ConnectionState {
  const state = useConnectionState(client);
  const done = useRef(false);
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    if (state !== "connected" || done.current) return;
    done.current = true;
    latest.current();
  }, [state]);
  return state;
}

export function MountWhenVisible({ children, placeholder }: { children: ReactNode; placeholder: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
      },
      { threshold: 0.9 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);
  return (
    <div ref={host} className="docs-lazy">
      {visible ? children : placeholder}
    </div>
  );
}
