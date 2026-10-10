import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { ReadingStyle } from "../settings/settings";
import { renderMarkdown } from "../markdown/render";
import { createWordDocument } from "./docx";

function exportHost(markdown: string): HTMLElement {
  const host = document.createElement("div");
  const article = document.createElement("article"); article.className = "export-document";
  article.innerHTML = renderMarkdown(markdown);
  host.append(article);
  return host;
}

async function packageParts(host: HTMLElement, style: ReadingStyle) {
  const blob = await createWordDocument(host, style);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const [documentXml, stylesXml] = await Promise.all([zip.file("word/document.xml")!.async("string"), zip.file("word/styles.xml")!.async("string")]);
  return { blob, zip, documentXml, stylesXml };
}

describe("Word export", () => {
  it("writes Markdown equations as editable native Office Math and preserves common structures", async () => {
    const host = exportHost([
      "# Power flexibility",
      "Text with **bold**, *italic*, ~~deleted~~, `code` and $P_{\\mathrm{flex}}(t)$.",
      String.raw`\[
P_{\mathrm{flex}}(t)
= P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
= P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t) + P_{\mathrm{TSTI}}(t)
\]`,
      "- first item",
      "- second item",
      "| Name | Value |\n| --- | ---: |\n| P | 12 |",
      "```ts",
      "const value = 12;",
      "```",
    ].join("\n\n"));
    const { blob, zip, documentXml } = await packageParts(host, "standard");
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(zip.file("[Content_Types].xml")).toBeTruthy();
    expect(documentXml.match(/<m:oMath(?:\s|>)/g)?.length).toBe(2);
    expect(documentXml).toContain("Power flexibility");
    expect(documentXml).toContain("first item");
    expect(documentXml).toContain("const value = 12;");
    expect(documentXml).toContain("<w:tbl");
  });

  it.each([
    ["standard", "Aptos", "Microsoft YaHei"],
    ["editorial", "Georgia", "Noto Serif CJK SC"],
    ["technical", "Arial", "Microsoft YaHei"],
    ["academic", "Times New Roman", "SimSun"],
  ] as const)("applies the %s typography preset", async (style, latin, eastAsia) => {
    const { stylesXml } = await packageParts(exportHost("# Heading\n\nA paragraph."), style);
    expect(stylesXml).toContain(`ascii=\"${latin}\"`);
    expect(stylesXml).toContain(`eastAsia=\"${eastAsia}\"`);
  });

  it("limits academic indentation and justification to body paragraphs", async () => {
    const { documentXml } = await packageParts(exportHost("A body paragraph.\n\n```\nconst x = 1;\n```"), "academic");
    expect(documentXml).toContain('<w:ind w:firstLine="420"/>');
    expect(documentXml).toContain('<w:jc w:val="both"/>');
    expect(documentXml).toContain('<w:ind w:left="180" w:right="180"/>');
  });

  it("refuses an unsupported equation instead of silently rasterizing or dropping it", async () => {
    const host = document.createElement("div");
    host.innerHTML = '<article class="export-document"><p><span class="katex"><math><semantics><annotation encoding="application/x-tex">\\notARealCommand{x}</annotation></semantics></math></span></p></article>';
    await expect(createWordDocument(host)).rejects.toThrow("公式暂不支持转为 Word 可编辑格式");
  });

  it("keeps inlined PNG images inside the DOCX package", async () => {
    const host = document.createElement("div");
    host.innerHTML = '<article class="export-document"><p><img alt="sample" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/c2cAAAAASUVORK5CYII="></p></article>';
    const { zip } = await packageParts(host, "standard");
    expect(Object.keys(zip.files).some(name => name.startsWith("word/media/"))).toBe(true);
  });
});
