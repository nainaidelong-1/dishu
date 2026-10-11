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
    expect(await zip.file("docProps/core.xml")!.async("string")).toContain("<dc:creator>地书</dc:creator>");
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
    expect(documentXml).toContain('<w:ind w:firstLine="480"/>');
    expect(documentXml).toContain('<w:jc w:val="both"/>');
    expect(documentXml).toContain('<w:ind w:left="180" w:right="180"/>');
  });

  it.each(["standard", "editorial", "technical", "academic"] as const)("allows tall equations to expand line height in every %s context", async style => {
    const formula = String.raw`\sum_{i=1}^{n}\frac{x_i^2}{1+x_i}`;
    const host = exportHost(`# Title\n\nInline $${formula}$ text.\n\n$$\n${formula}\n$$\n\n- $${formula}$\n\n| Formula |\n| --- |\n| $${formula}$ |`);
    const { documentXml, stylesXml } = await packageParts(host, style);
    expect(documentXml.match(/<m:oMath(?:\s|>)/g)).toHaveLength(4);
    expect(documentXml).toContain("<m:nary>");
    expect(documentXml).toContain("<m:f>");
    for (const xml of [documentXml, stylesXml]) {
      const parsed = new DOMParser().parseFromString(xml, "application/xml");
      expect(parsed.querySelector("parsererror")).toBeNull();
      for (const spacing of Array.from(parsed.getElementsByTagName("w:spacing"))) {
        if (spacing.hasAttribute("w:line")) expect(spacing.getAttribute("w:lineRule")).toBe("auto");
      }
      expect(xml).not.toContain('w:lineRule="exact"');
    }
    const parsed = new DOMParser().parseFromString(documentXml, "application/xml");
    const display = Array.from(parsed.getElementsByTagName("w:p")).find(p => p.getElementsByTagName("w:jc")[0]?.getAttribute("w:val") === "center" && p.getElementsByTagName("m:oMath").length);
    expect(display?.getElementsByTagName("w:spacing")[0]?.getAttribute("w:lineRule")).toBe("auto");
    expect(display?.getElementsByTagName("w:ind")[0]?.getAttribute("w:firstLine") ?? "0").toBe("0");
  });

  it("exports academic papers with a centered title, black headings, A4 margins, page numbers and three-line tables", async () => {
    const { documentXml, stylesXml, zip } = await packageParts(exportHost("# 论文标题\n\n## 1 引言\n\n研究正文。\n\n| 参数 | 值 |\n| --- | --- |\n| x | 1 |\n| y | 2 |"), "academic");
    expect(documentXml).toContain('<w:pStyle w:val="Title"/>');
    expect(stylesXml).toContain('w:eastAsia="SimHei"');
    expect(stylesXml).toContain('<w:sz w:val="36"/>');
    expect(stylesXml).toContain('<w:color w:val="000000"/>');
    expect(stylesXml).toContain('w:line="360" w:lineRule="auto"');
    expect(documentXml).toContain('w:w="11906" w:h="16838"');
    expect(documentXml).toContain('w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"');
    expect(documentXml).toContain('<w:footerReference');
    const footer = await zip.file("word/footer1.xml")!.async("string");
    expect(footer).toContain("PAGE");
    expect(footer).toContain('<w:jc w:val="center"/>');
    expect(documentXml).not.toContain('w:fill="EAF0F6"');
    expect(documentXml).toContain('<w:insideV w:val="none"');
    expect(documentXml).toContain('<w:insideH w:val="none"');
    const xml = new DOMParser().parseFromString(documentXml, "application/xml");
    const top = xml.getElementsByTagName("w:tblBorders")[0].getElementsByTagName("w:top")[0];
    expect(top.getAttribute("w:sz")).toBe("12");
    expect(top.getAttribute("w:color")).toBe("000000");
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
