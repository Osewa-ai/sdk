import { Fragment, type ReactNode } from "react";

const SAFE_URL = /^(https?:\/\/|mailto:)/i;
const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|_[^_\n]+_)|(\[[^\]\n]+\]\([^)\s]+\))|((?:https?:\/\/|mailto:)[^\s<>()]+[^\s<>().,;:!?'"])/g;

export function isSafeUrl(url: string): boolean {
  return SAFE_URL.test(url.trim());
}

export function renderMessageText(text: string): ReactNode {
  const blocks = text.replace(/\r\n?/g, "\n").split(/(```[\s\S]*?```)/g);
  const out: ReactNode[] = [];
  blocks.forEach((block, bi) => {
    if (block.startsWith("```") && block.endsWith("```") && block.length >= 6) {
      const code = block.slice(3, -3).replace(/^[a-z0-9_-]*\n/i, "");
      out.push(
        <pre key={`b${bi}`} data-osw="code-block">
          <code>{code.replace(/\n$/, "")}</code>
        </pre>,
      );
      return;
    }
    block
      .split(/\n{2,}/)
      .filter((p) => p.trim() !== "")
      .forEach((para, pi) => {
        const lines = para.split("\n");
        out.push(
          <p key={`b${bi}p${pi}`}>
            {lines.map((line, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {renderInline(line, `${bi}.${pi}.${li}`)}
              </Fragment>
            ))}
          </p>,
        );
      });
  });
  return out;
}

function renderInline(line: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of line.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > last) nodes.push(line.slice(last, start));
    const key = `${keyBase}.${i++}`;
    const [whole, code, bold, italic, link, bare] = m;
    if (code) nodes.push(<code key={key}>{code.slice(1, -1)}</code>);
    else if (bold) nodes.push(<strong key={key}>{bold.slice(2, -2)}</strong>);
    else if (italic) nodes.push(<em key={key}>{italic.slice(1, -1)}</em>);
    else if (link) {
      const close = link.indexOf("](");
      const label = link.slice(1, close);
      const href = link.slice(close + 2, -1);
      nodes.push(isSafeUrl(href) ? externalLink(key, href, label) : whole);
    } else if (bare) nodes.push(externalLink(key, bare, bare));
    last = start + whole.length;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes;
}

function externalLink(key: string, href: string, label: string): ReactNode {
  return (
    <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow">
      {label}
    </a>
  );
}

export function plainText(text: string): string {
  return text
    .replace(/```[a-z0-9_-]*\n?([\s\S]*?)```/gi, "$1")
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(^|[^\w])[*_]([^*_\n]+)[*_](?=$|[^\w])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
