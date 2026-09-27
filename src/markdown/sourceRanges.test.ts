import { describe, expect, it } from "vitest";

import { renderMarkdown } from "./render";
import { previewSelectionToSource, syncPreviewToSource } from "./sourceRanges";

function previewFor(source: string): HTMLDivElement {
  const preview = document.createElement("div");
  preview.innerHTML = renderMarkdown(source);
  document.body.append(preview);
  return preview;
}

function selectText(node: Text, from: number, to: number): void {
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

describe("Markdown source ranges (R-40)", () => {
  it("maps a partial selection in formatted CJK text to the exact source interval", () => {
    const source = "中文 **半句定位** 后文";
    const preview = previewFor(source);
    const textSpan = Array.from(preview.querySelectorAll(".md-source-text")).find(
      (element) => element.textContent === "半句定位",
    );
    const text = textSpan?.firstChild;
    expect(text?.nodeType).toBe(Node.TEXT_NODE);
    selectText(text as Text, 1, 3);

    expect(previewSelectionToSource(preview, document.getSelection())).toEqual({
      from: source.indexOf("半句定位") + 1,
      to: source.indexOf("半句定位") + 3,
    });
    preview.remove();
  });

  it("maps escaped punctuation and HTML character references to their full source tokens", () => {
    const source = "转义 \\* 字符 &amp; 结束";
    const preview = previewFor(source);
    const textSpan = Array.from(preview.querySelectorAll(".md-source-text")).find(
      (element) => element.textContent?.includes("&"),
    );
    expect(textSpan?.getAttribute("data-source-map")).not.toBeNull();
    const text = textSpan?.firstChild as Text;
    const visibleOffset = text.textContent?.indexOf("&") ?? -1;
    selectText(text, visibleOffset, visibleOffset + 1);

    const start = source.indexOf("&amp;");
    expect(previewSelectionToSource(preview, document.getSelection())).toEqual({
      from: start,
      to: start + "&amp;".length,
    });
    preview.remove();
  });

  it("maps highlighted fenced-code text and highlights only the matching characters", () => {
    const source = "```ts\nconst value = 1;\n```";
    const preview = previewFor(source);
    const phrase = "value";
    const from = source.indexOf(phrase) + 1;
    const to = from + 3;

    syncPreviewToSource(preview, { from, to });

    expect(preview.querySelector(".md-source-selection")?.textContent).toBe("alu");
    expect(preview.querySelector("pre")?.classList.contains("md-source-active-block")).toBe(true);
    preview.remove();
  });

  it("maps a KaTeX selection to the exact formula token in the source", () => {
    const source = "算式 $x+1$ 结束";
    const preview = previewFor(source);
    const formula = preview.querySelector('[data-source-kind="token"]');
    expect(formula).not.toBeNull();
    const walker = document.createTreeWalker(formula as Element, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text | null;
    expect(text).not.toBeNull();
    selectText(text as Text, 0, Math.min(1, text?.textContent?.length ?? 0));

    const start = source.indexOf("$x+1$");
    expect(previewSelectionToSource(preview, document.getSelection())).toEqual({
      from: start,
      to: start + "$x+1$".length,
    });
    preview.remove();
  });

  it("maps an escaped TeX delimiter formula to its complete source token", () => {
    const source = String.raw`结果 \(P_{\mathrm{flex}}(t)\) 完成`;
    const preview = previewFor(source);
    const formula = preview.querySelector('[data-source-kind="token"]');
    expect(formula).not.toBeNull();
    const walker = document.createTreeWalker(formula as Element, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text | null;
    expect(text).not.toBeNull();
    selectText(text as Text, 0, 1);

    const start = source.indexOf(String.raw`\(P_{\mathrm{flex}}(t)\)`);
    expect(previewSelectionToSource(preview, document.getSelection())).toEqual({
      from: start,
      to: start + String.raw`\(P_{\mathrm{flex}}(t)\)`.length,
    });
    preview.remove();
  });

  it("maps an inferred variable to its exact unwrapped source token", () => {
    const source = String.raw`结果 P_{\mathrm{flex}}(t) 完成`;
    const preview = previewFor(source);
    const formula = preview.querySelector('[data-source-kind="token"]');
    expect(formula).not.toBeNull();
    const walker = document.createTreeWalker(formula as Element, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text | null;
    expect(text).not.toBeNull();
    selectText(text as Text, 0, 1);

    const token = String.raw`P_{\mathrm{flex}}(t)`;
    const start = source.indexOf(token);
    expect(previewSelectionToSource(preview, document.getSelection())).toEqual({
      from: start,
      to: start + token.length,
    });
    preview.remove();
  });

  it("maps a display equation across Markdown list-like lines to the full source block", () => {
    const source = String.raw`\[
P_{\mathrm{flex}}(t)
= P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
+ P_{\mathrm{TSTI}}(t)
\]`;
    const preview = previewFor(source);
    const formula = preview.querySelector('.katex-display[data-source-kind="token"]');
    expect(formula).not.toBeNull();
    const walker = document.createTreeWalker(formula as Element, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text | null;
    expect(text).not.toBeNull();
    selectText(text as Text, 0, 1);

    expect(previewSelectionToSource(preview, document.getSelection())).toEqual({ from: 0, to: source.length });
    preview.remove();
  });
});
