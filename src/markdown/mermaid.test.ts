import { describe, expect, it, vi } from "vitest";
import { loadMermaid, MAX_MERMAID_DIAGRAMS, MAX_MERMAID_SOURCE, renderMermaidBlocks, sanitizeMermaidSvg, validateMermaidSource, type MermaidApi } from "./mermaid";
import { renderMarkdown } from "./render";

const diagram = "flowchart LR\n A[开始] --> B[完成]";
const fence = (text: string) => `\`\`\`mermaid\n${text}\n\`\`\``;
function article(text = fence(diagram)) { const root = document.createElement("article"); root.innerHTML = renderMarkdown(text); return root; }
function api(): MermaidApi { return { initialize: vi.fn(), render: vi.fn(async id => ({ svg: `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" viewBox="0 0 200 80"><text x="10" y="20">开始</text></svg>` })) }; }

describe("offline Mermaid", () => {
  it("loads one bundled classic script only on demand with fixed strict configuration", async () => {
    const mock = api();
    (globalThis as typeof globalThis & { mermaid?: MermaidApi }).mermaid = mock;
    const first = loadMermaid(), second = loadMermaid();
    expect(first).toBe(second);
    const script = document.head.querySelector<HTMLScriptElement>("script[data-mdreader-mermaid]")!;
    expect(script.getAttribute("src")).toContain("mermaid.tiny.js");
    expect(script.getAttribute("src")).not.toMatch(/^https?:/);
    script.dispatchEvent(new Event("load"));
    await expect(first).resolves.toBe(mock);
    expect(mock.initialize).toHaveBeenCalledWith(expect.objectContaining({ securityLevel: "strict", startOnLoad: false, htmlLabels: false, maxEdges: 200 }));
    script.remove();
  });
  it("does not load a diagram runtime for ordinary Markdown", async () => {
    const loader = vi.fn();
    expect(await renderMermaidBlocks(article("# 普通文档"), { loader })).toEqual({ rendered: 0, failed: 0 });
    expect(loader).not.toHaveBeenCalled();
  });
  it("keeps original code and editable source coordinates behind the generated graphic", async () => {
    const root = article();
    const pre = root.querySelector("pre")!, code = pre.querySelector("code")!;
    const result = await renderMermaidBlocks(root, { loader: async () => api() });
    expect(result).toEqual({ rendered: 1, failed: 0 });
    expect(code.textContent).toBe(`${diagram}\n`);
    expect(code.hidden).toBe(true);
    expect(pre.getAttribute("data-editable")).toBe("true");
    const visual = pre.querySelector(".mermaid-diagram")!;
    expect(visual.getAttribute("data-source-start")).toBe(code.getAttribute("data-source-start"));
    expect(visual.textContent).toBe("开始");
  });
  it("shows original code and safe local feedback on parser or loading failure", async () => {
    const root = article();
    await renderMermaidBlocks(root, { loader: async () => { throw new Error("<img src=x onerror=alert(1)>"); } });
    expect(root.querySelector("code")!.hidden).toBe(false);
    expect(root.querySelector(".mermaid-error")!.textContent).toContain("<img src=x");
    expect(root.querySelector("img")).toBeNull();
  });
  it("rejects source-controlled configuration and resources before loading", async () => {
    for (const source of ["%%{init: {}}%%\n" + diagram, "---\nconfig: {}\n---\n" + diagram, diagram + "\nclassDef bad fill:url(https://evil.test/x)", diagram + "\nclassDef bad fill:u\\72l(https://evil.test/x)", "flowchart LR\nA@{img: 'x'}", "flowchart LR\nA[<img src=x>]"]) {
      const loader = vi.fn(async () => api()), root = article(fence(source));
      expect(await renderMermaidBlocks(root, { loader })).toEqual({ rendered: 0, failed: 1 });
      expect(loader).not.toHaveBeenCalled();
    }
    expect(() => validateMermaidSource(diagram)).not.toThrow();
  });
  it("bounds text, statement and diagram counts", async () => {
    expect(() => validateMermaidSource("a".repeat(MAX_MERMAID_SOURCE + 1))).toThrow("过大");
    expect(() => validateMermaidSource("a;".repeat(501))).toThrow("过大");
    const root = article(Array.from({ length: MAX_MERMAID_DIAGRAMS + 1 }, () => fence(diagram)).join("\n\n"));
    const mock = api();
    expect(await renderMermaidBlocks(root, { loader: async () => mock })).toEqual({ rendered: MAX_MERMAID_DIAGRAMS, failed: 1 });
    expect(root.querySelectorAll("code:not([hidden])")).toHaveLength(1);
  });
  it("blocks non-hex CSS escapes and protocol-relative paint URLs before rendering", async () => {
    for (const value of ["u\\rl(//example.test/paint.svg#x)", "\\u\\r\\l(//example.test/x)", "u/**/rl(//example.test/x)", "u\\\nrl(//example.test/x)"]) {
      const loader = vi.fn(async () => api());
      expect(await renderMermaidBlocks(article(fence(diagram + `\nclassDef bad fill:${value}`)), { loader })).toEqual({ rendered: 0, failed: 1 });
      expect(loader).not.toHaveBeenCalled();
    }
  });
  it("discards a render after abort or a replaced preview", async () => {
    for (const abort of [true, false]) {
      const root = article(), controller = new AbortController();
      let done!: (result: { svg: string }) => void;
      const mock = api(); mock.render = vi.fn(() => new Promise<{ svg: string }>(resolve => { done = resolve; }));
      const job = renderMermaidBlocks(root, { loader: async () => mock, signal: controller.signal });
      await vi.waitFor(() => expect(mock.render).toHaveBeenCalled());
      if (abort) controller.abort(); else root.innerHTML = "新文档";
      done({ svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>旧图表</text></svg>' });
      expect(await job).toEqual({ rendered: 0, failed: 0 });
      expect(root.querySelector(".mermaid-diagram")).toBeNull();
    }
  });
  it("removes unsafe SVG, scopes styles and remaps local marker IDs", () => {
    const raw = '<svg xmlns="http://www.w3.org/2000/svg" id="original" onload="bad()"><style>body{color:red}#original .node{fill:red; background:url(https://evil.test/x)}@import url(x);</style><defs><marker id="arrow"><path d="M0 0"/></marker></defs><path marker-end="url(#arrow)"/><script>bad()</script><foreignObject>bad</foreignObject><image href="https://evil.test/x"/><text onclick="bad()">安全</text></svg>';
    const root = document.createElement("div"); root.innerHTML = sanitizeMermaidSvg(raw, "mdr-mermaid-test");
    expect(root.querySelector("script, foreignObject, image")).toBeNull();
    expect(root.innerHTML).not.toMatch(/onload|onclick|https:|@import|background/);
    expect(root.querySelector("style")!.textContent).toContain("#mdr-mermaid-test body");
    expect(root.querySelector("style")!.textContent).toContain("fill:red");
    const marker = root.querySelector("marker")!;
    expect(root.querySelector("path[marker-end]")!.getAttribute("marker-end")).toBe(`url(#${marker.id})`);
    expect(() => sanitizeMermaidSvg("<svg>", "mdr-mermaid-test")).toThrow();
    expect(() => sanitizeMermaidSvg("<svg/>", "invalid")).toThrow();
  });
});
