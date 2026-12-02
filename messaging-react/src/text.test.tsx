import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { plainText, renderMessageText } from "./text.tsx";

const html = (s: string) => renderToStaticMarkup(<>{renderMessageText(s)}</>);

describe("plainText", () => {
  test("strips formatting for previews", () => {
    expect(plainText("the export **timed out**,\nsee [docs](https://x.test) and `code` _now_")).toBe(
      "the export timed out, see docs and code now",
    );
    expect(plainText("snake_case_name stays")).toBe("snake_case_name stays");
  });
});

describe("renderMessageText", () => {
  test("formats paragraphs, line breaks, emphasis, and code", () => {
    expect(html("Hi **there**\nline _two_\n\nnext `x()`")).toBe(
      "<p>Hi <strong>there</strong><br/>line <em>two</em></p><p>next <code>x()</code></p>",
    );
  });

  test("renders fenced code blocks verbatim", () => {
    expect(html("```js\nconst a = '<b>';\n```")).toBe("<pre data-osw=\"code-block\"><code>const a = &#x27;&lt;b&gt;&#x27;;</code></pre>");
  });

  test("links only safe schemes and opens them safely", () => {
    expect(html("see [docs](https://x.test/a) or https://y.test/b.")).toBe(
      '<p>see <a href="https://x.test/a" target="_blank" rel="noopener noreferrer nofollow">docs</a> or <a href="https://y.test/b" target="_blank" rel="noopener noreferrer nofollow">https://y.test/b</a>.</p>',
    );
    expect(html("[x](javascript:alert(1))")).not.toContain("href");
  });

  test("never emits raw HTML from the message", () => {
    const out = html('<img src=x onerror="alert(1)"><script>alert(1)</script>');
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<script");
    expect(out).toContain("&lt;script&gt;");
  });
});
