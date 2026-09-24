import { describe, expect, it } from "vitest";

import { serializeEditableBlock } from "./editing";

function element(html: string, tagName: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  if (tagName === "td" || tagName === "th") {
    host.innerHTML = `<table><tbody><tr>${html}</tr></tbody></table>`;
  }
  const result = host.querySelector<HTMLElement>(tagName);
  if (!result) throw new Error(`Missing ${tagName}`);
  return result;
}

describe("serializeEditableBlock (R-41)", () => {
  it("keeps heading markers and inline emphasis", () => {
    const heading = element("<h1><strong>新题</strong></h1>", "h1");
    expect(serializeEditableBlock(heading, "heading", "# 原题 ###", 2)).toBe("**新题**");
  });

  it("keeps the list marker and indents continuation lines", () => {
    const item = element("<li><span>新项</span><div>续行</div></li>", "li");
    expect(serializeEditableBlock(item, "list", "- 原项\n- 下一项", 2)).toBe("新项\n  续行");
  });

  it("recreates quote markers for each edited line", () => {
    const quote = element("<blockquote>\n<p><strong>新文</strong></p>\n<p>第二行</p>\n</blockquote>", "blockquote");
    expect(serializeEditableBlock(quote, "quote", "> 原文\n> 旧文", 0)).toBe("> **新文**\n> 第二行");
  });

  it("escapes table pipes without replacing cell delimiters", () => {
    const cell = element("<td>左 | 右</td>", "td");
    expect(serializeEditableBlock(cell, "table-cell", "| 原内容 |\n|---|\n| 尾 |", 2)).toBe("左 \\| 右");
  });

  it("writes code text without escaping code characters", () => {
    const code = element("<code><span>const</span> x = `y`;</code>", "code");
    expect(serializeEditableBlock(code, "code", "```ts\nold\n```", 6)).toBe("const x = `y`; ".trim());
  });

  it("preserves the code block's newline before its closing fence", () => {
    const source = "```ts\nconst x = 1;\n```";
    const code = element("<code>const y = 2;</code>", "code");
    const start = source.indexOf("const x");
    const end = source.lastIndexOf("```");
    expect(serializeEditableBlock(code, "code", source, start, end)).toBe("const y = 2;\n");
  });
});
