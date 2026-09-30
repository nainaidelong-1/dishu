import { afterEach, describe, expect, it, vi } from "vitest";
import { bytesDataUri, createExportSnapshot, imageDataUri, inlineKatexFonts, MAX_IMAGE_BYTES, MAX_IMAGES_BYTES } from "./snapshot";
const png = { bytes: new Uint8Array([1, 2, 3]), mime: "image/png" };
const options = { fonts: async () => "", ready: async () => {}, diagrams: vi.fn(async () => ({ rendered: 0, failed: 0 })) };
afterEach(() => { document.querySelectorAll(".mdreader-export-host").forEach(node => node.remove()); vi.unstubAllGlobals(); });
describe("standalone export snapshot", () => {
  it("renders current source, Chinese, math and inline styles without reader UI", async () => {
    const snapshot = await createExportSnapshot('# 未保存中文\n\n$x_1^2$ 和 <span style="font-size:24px;color:#123456">颜色</span>\n\n<u>下划线</u> <mark>高亮</mark>', '<文档>.md', async () => png, options);
    expect(snapshot.html).toContain("未保存中文"); expect(snapshot.html).toContain("katex"); expect(snapshot.html).toContain("24px"); expect(snapshot.html).toContain("&lt;文档&gt;.md");
    expect(snapshot.html).toContain("Content-Security-Policy"); expect(snapshot.html).not.toContain("data-edit");
    expect(snapshot.host.isConnected).toBe(true); snapshot.dispose(); expect(snapshot.host.isConnected).toBe(false);
  });
  it("embeds local assets and uses cached reads for duplicate paths", async () => {
    const reader = vi.fn(async () => png);
    const snapshot = await createExportSnapshot("![图](我%20的图.png)\n\n![图](我%20的图.png)", "a.md", reader, options);
    expect(reader).toHaveBeenCalledTimes(1); expect(reader).toHaveBeenCalledWith("我 的图.png");
    expect(snapshot.html.match(/data:image\/png;base64,AQID/g)).toHaveLength(2); expect(snapshot.html).not.toContain("我的图.png"); snapshot.dispose();
  });
  it("rejects remote, missing, malformed, oversized and excessive images", async () => {
    await expect(createExportSnapshot("![remote](https://evil.test/x.png)", "x", async () => png, options)).rejects.toThrow("远程图片");
    await expect(createExportSnapshot("![missing](missing.png)", "x", async () => { throw new Error("图片无法读取"); }, options)).rejects.toThrow("无法读取");
    expect(() => imageDataUri("data:text/html;base64,QQ==")).toThrow(); expect(() => imageDataUri("data:image/png;base64,%")).toThrow();
    await expect(createExportSnapshot("![large](large.png)", "x", async () => ({ ...png, bytes: new Uint8Array(MAX_IMAGE_BYTES + 1) }), options)).rejects.toThrow("8 MiB");
    const count = MAX_IMAGES_BYTES / MAX_IMAGE_BYTES + 1;
    await expect(createExportSnapshot(Array.from({ length: count }, (_, i) => `![x](x${i}.png)`).join("\n\n"), "x", async () => ({ ...png, bytes: new Uint8Array(MAX_IMAGE_BYTES) }), options)).rejects.toThrow("32 MiB");
    expect(document.querySelector(".mdreader-export-host")).toBeNull();
  });
  it("keeps scripts and hostile source out of HTML", async () => {
    const snapshot = await createExportSnapshot('<script>bad()</script><img src="x.png" onerror="bad()"><iframe src="https://evil.test"></iframe>', "x", async () => png, options);
    expect(snapshot.html).not.toMatch(/<script|onerror|<iframe/); expect(snapshot.html).not.toContain("https://evil.test"); snapshot.dispose();
  });
  it("refuses nested SVG resources, escaped external CSS and scripts", async () => {
    for (const svg of ['<svg xmlns="http://www.w3.org/2000/svg"><image href="remote.png"/></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><style>path{fill:u\\rl(//evil.test/x)}</style></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><script>bad()</script></svg>']) {
      await expect(createExportSnapshot("![SVG](x.svg)", "x.md", async () => ({ bytes: new TextEncoder().encode(svg), mime: "image/svg+xml" }), options)).rejects.toThrow("SVG 图片");
    }
  });
  it("waits for diagrams then font/image readiness and cleans all failure paths", async () => {
    const order: string[] = [];
    const snapshot = await createExportSnapshot("```mermaid\nflowchart LR\nA-->B\n```", "x", async () => png, { fonts: async () => "", diagrams: async root => { order.push("diagram"); root.innerHTML = '<div class="mermaid-diagram"><svg><text>图表</text></svg></div>'; return { rendered: 1, failed: 0 }; }, ready: async host => { expect(host.isConnected).toBe(true); order.push("ready"); } });
    expect(order).toEqual(["diagram", "ready"]); expect(snapshot.html).toContain("图表"); snapshot.dispose();
    await expect(createExportSnapshot("text", "x", async () => png, { ...options, diagrams: async () => ({ rendered: 0, failed: 1 }) })).rejects.toThrow("Mermaid");
    await expect(createExportSnapshot("text", "x", async () => png, { ...options, ready: async () => { throw new Error("decode failed"); } })).rejects.toThrow("decode failed");
    expect(document.querySelector(".mdreader-export-host")).toBeNull();
  });
  it("cleans the snapshot on render timeout", async () => {
    vi.useFakeTimers();
    const pending = createExportSnapshot("text", "x", async () => png, { ...options, diagrams: () => new Promise(() => {}) });
    const rejected = expect(pending).rejects.toThrow("图表渲染超时");
    await vi.advanceTimersByTimeAsync(30_001); await rejected; vi.useRealTimers();
    expect(document.querySelector(".mdreader-export-host")).toBeNull();
  });
  it("embeds every referenced KaTeX font without relative font resources", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1,2,3]).buffer })));
    const css = await inlineKatexFonts(); expect(css).toContain("data:font/woff2;base64,AQID"); expect(css).not.toMatch(/url\((?!data:)/);
    expect(css.match(/@font-face/g)!.length).toBeGreaterThan(10);
  });
  it("roundtrips image bytes without corruption", () => { expect(imageDataUri(bytesDataUri(png.bytes, png.mime))).toEqual(png); });
});
