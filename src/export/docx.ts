import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  ImageRun,
  LineRuleType,
  Paragraph,
  Packer,
  PageNumber,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  TableLayoutType,
  VerticalAlignTable,
  WidthType,
  type ParagraphChild,
} from "docx";
import { Math as WordMath, latexToMath } from "docx/math";
import type { ReadingStyle } from "../settings/settings";
import { APP_NAME } from "../brand";

const MAX_DOCX_BYTES = 64 * 1024 * 1024;
const A4_WIDTH_TWIPS = 11906;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_MAX_PIXELS = 16_000_000;

interface StylePreset {
  latin: string;
  eastAsia: string;
  fontSize: number;
  line: number;
  paragraphAfter: number;
  firstLine: number;
  justify: boolean;
  headingColor: string;
  codeBackground: string;
}

const STYLE_PRESETS: Record<ReadingStyle, StylePreset> = {
  standard: { latin: "Aptos", eastAsia: "Microsoft YaHei", fontSize: 22, line: 320, paragraphAfter: 140, firstLine: 0, justify: false, headingColor: "243447", codeBackground: "F2F4F7" },
  editorial: { latin: "Georgia", eastAsia: "Noto Serif CJK SC", fontSize: 23, line: 360, paragraphAfter: 220, firstLine: 0, justify: false, headingColor: "39546B", codeBackground: "F5F1EA" },
  technical: { latin: "Arial", eastAsia: "Microsoft YaHei", fontSize: 21, line: 290, paragraphAfter: 100, firstLine: 0, justify: false, headingColor: "145B63", codeBackground: "EDF2F5" },
  academic: { latin: "Times New Roman", eastAsia: "SimSun", fontSize: 24, line: 360, paragraphAfter: 0, firstLine: 480, justify: true, headingColor: "000000", codeBackground: "F3F4F6" },
};

type DocBlock = Paragraph | Table;
interface InlineStyle { bold?: boolean; italics?: boolean; strike?: boolean; underline?: boolean; code?: boolean; highlight?: boolean; superscript?: boolean; subscript?: boolean }

function font(preset: StylePreset) {
  return { ascii: preset.latin, hAnsi: preset.latin, eastAsia: preset.eastAsia, cs: preset.latin };
}

function documentStyles(preset: StylePreset) {
  const academic = preset === STYLE_PRESETS.academic;
  const runFont = font(preset);
  const headingFont = academic ? { ...runFont, eastAsia: "SimHei" } : runFont;
  const heading = (size: number, before: number, after: number) => ({
    run: { font: headingFont, size, bold: true, color: preset.headingColor },
    paragraph: { spacing: { before, after, line: preset.line, lineRule: LineRuleType.AUTO }, keepNext: true, keepLines: true },
  });
  return {
    default: {
      document: {
        run: { font: runFont, size: preset.fontSize, color: academic ? "000000" : "202124" },
        paragraph: {
          // AUTO uses 240ths of a line and expands for tall inline Office Math.
          // Exact twip heights clip fractions, summation limits and large scripts.
          spacing: { after: preset.paragraphAfter, line: preset.line, lineRule: LineRuleType.AUTO },
          widowControl: true,
        },
      },
      heading1: heading(academic ? 32 : preset.fontSize + 12, 320, 180),
      heading2: heading(academic ? 28 : preset.fontSize + 8, 260, 140),
      heading3: heading(academic ? 24 : preset.fontSize + 4, 220, 120),
      heading4: heading(academic ? 24 : preset.fontSize + 2, 180, 100),
      heading5: heading(preset.fontSize, 160, 80),
      heading6: heading(preset.fontSize, 140, 80),
      title: { run: { font: headingFont, size: academic ? 36 : preset.fontSize + 16, bold: true, color: preset.headingColor }, paragraph: { spacing: { after: 320, line: preset.line, lineRule: LineRuleType.AUTO }, alignment: AlignmentType.CENTER, keepNext: true, keepLines: true } },
    },
  };
}

function decodeDataUri(source: string): { mime: string; bytes: Uint8Array } {
  const match = /^data:(image\/[\w+.-]+);base64,([\s\S]+)$/i.exec(source);
  if (!match || match[2].length > Math.ceil(IMAGE_MAX_BYTES * 4 / 3) + 16) throw new Error("图片无法转换为 Word 文档");
  let binary: string;
  try { binary = atob(match[2]); } catch { throw new Error("图片数据无效，无法导出 Word"); }
  if (binary.length > IMAGE_MAX_BYTES) throw new Error("单张图片超过 Word 导出上限 8 MiB");
  return { mime: match[1].toLowerCase(), bytes: Uint8Array.from(binary, char => char.charCodeAt(0)) };
}

async function imageBytes(image: HTMLImageElement): Promise<{ type: "png" | "jpg" | "gif" | "bmp"; bytes: Uint8Array }> {
  const { mime, bytes } = decodeDataUri(image.src);
  const type = mime === "image/jpeg" ? "jpg" : mime.slice("image/".length);
  if (type === "png" || type === "jpg" || type === "gif" || type === "bmp") {
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (width && height && width * height > IMAGE_MAX_PIXELS) throw new Error("图片像素超过 Word 导出上限");
    return { type, bytes };
  }

  // Word does not consistently support SVG/WebP/AVIF. Rasterize the already-inlined,
  // sanitized local image in the WebView so the exported package stays self-contained.
  if (typeof Image === "undefined") throw new Error("当前环境无法转换此图片格式，请先将图片转为 PNG 或 JPEG");
  const raster = new Image();
  raster.src = image.src;
  try { await raster.decode(); } catch { throw new Error("图片解码失败，无法导出 Word"); }
  const originalWidth = raster.naturalWidth || image.naturalWidth;
  const originalHeight = raster.naturalHeight || image.naturalHeight;
  if (!originalWidth || !originalHeight || originalWidth * originalHeight > IMAGE_MAX_PIXELS) throw new Error("图片像素超过 Word 导出上限");
  const scale = Math.min(1, 4096 / originalWidth, 4096 / originalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(originalWidth * scale));
  canvas.height = Math.max(1, Math.round(originalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("图片画布初始化失败，无法导出 Word");
  context.drawImage(raster, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("图片转换失败，无法导出 Word")), "image/png"));
  if (png.size > IMAGE_MAX_BYTES) throw new Error("转换后的图片超过 Word 导出上限 8 MiB");
  return { type: "png", bytes: new Uint8Array(await png.arrayBuffer()) };
}

async function svgImageRun(svg: SVGSVGElement): Promise<ImageRun> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const viewBox = (clone.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const width = Number.parseFloat(clone.getAttribute("width") ?? "") || viewBox[2] || 640;
  const height = Number.parseFloat(clone.getAttribute("height") ?? "") || viewBox[3] || 400;
  if (!width || !height || width * height > IMAGE_MAX_PIXELS) throw new Error("图表尺寸超过 Word 导出上限");
  const encoded = encodeURIComponent(new XMLSerializer().serializeToString(clone));
  const raster = new Image(); raster.src = `data:image/svg+xml;charset=utf-8,${encoded}`;
  try { await raster.decode(); } catch { throw new Error("Mermaid 图表无法转换为 Word 图片"); }
  const scale = Math.min(1, 4096 / width, 4096 / height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d"); if (!context) throw new Error("图表画布初始化失败，无法导出 Word");
  context.drawImage(raster, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Mermaid 图表转换失败，无法导出 Word")), "image/png"));
  if (blob.size > IMAGE_MAX_BYTES) throw new Error("转换后的 Mermaid 图表超过 8 MiB");
  const fitted = Math.min(1, 540 / canvas.width, 680 / canvas.height);
  return new ImageRun({ data: new Uint8Array(await blob.arrayBuffer()), type: "png", transformation: { width: Math.max(1, Math.round(canvas.width * fitted)), height: Math.max(1, Math.round(canvas.height * fitted)) } });
}

function formulaFrom(element: Element): string | null {
  const annotation = element.querySelector('annotation[encoding="application/x-tex"]');
  return annotation?.textContent?.trim() || null;
}

function wordMath(element: Element): WordMath {
  const latex = formulaFrom(element);
  if (!latex) throw new Error("检测到无法识别的公式，未生成 Word 文件");
  try { return new WordMath({ children: latexToMath(latex) }); }
  catch (error) {
    const shortLatex = latex.length > 80 ? `${latex.slice(0, 77)}…` : latex;
    throw new Error(`公式暂不支持转为 Word 可编辑格式：${shortLatex}（${error instanceof Error ? error.message : String(error)}）`);
  }
}

async function inlineChildren(node: Node, preset: StylePreset, inherited: InlineStyle = {}): Promise<ParagraphChild[]> {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    const { underline, superscript, subscript, highlight, code, ...runStyle } = inherited;
    return text ? [new TextRun({
      text,
      ...runStyle,
      ...(underline ? { underline: { type: UnderlineType.SINGLE } } : {}),
      ...(superscript ? { superScript: true } : {}),
      ...(subscript ? { subScript: true } : {}),
      ...(code ? { font: "Consolas", color: "7A3E00" } : {}),
      ...(highlight ? { highlight: "yellow" } : {}),
    })] : [];
  }
  if (!(node instanceof Element)) return [];
  const element = node as HTMLElement;
  if (element.classList.contains("katex") || element.classList.contains("katex-display")) return [wordMath(element)];
  if (element.namespaceURI === "http://www.w3.org/2000/svg" && element.localName.toLowerCase() === "svg") return [await svgImageRun(element as unknown as SVGSVGElement)];
  if (element.tagName === "INPUT" && (element as HTMLInputElement).type === "checkbox") return [new TextRun({ text: (element as HTMLInputElement).checked ? "☑ " : "☐ " })];
  if (element.tagName === "IMG") {
    const image = element as HTMLImageElement;
    const { type, bytes } = await imageBytes(image);
    const naturalWidth = image.naturalWidth || 640;
    const naturalHeight = image.naturalHeight || 400;
    const maxWidth = 540;
    const maxHeight = 680;
    const scale = Math.min(1, maxWidth / naturalWidth, maxHeight / naturalHeight);
    return [new ImageRun({ data: bytes, type, transformation: { width: Math.max(1, Math.round(naturalWidth * scale)), height: Math.max(1, Math.round(naturalHeight * scale)) } })];
  }
  if (element.tagName === "BR") return [new TextRun({ text: "", break: 1 })];

  const style: InlineStyle = {
    ...inherited,
    ...(element.matches("strong, b") ? { bold: true } : {}),
    ...(element.matches("em, i") ? { italics: true } : {}),
    ...(element.matches("del, s, strike") ? { strike: true } : {}),
    ...(element.tagName === "U" ? { underline: true } : {}),
    ...(element.tagName === "CODE" ? { code: true } : {}),
    ...(element.tagName === "MARK" ? { highlight: true } : {}),
    ...(element.tagName === "SUP" ? { superscript: true } : {}),
    ...(element.tagName === "SUB" ? { subscript: true } : {}),
  };
  const children: ParagraphChild[] = [];
  for (const child of Array.from(element.childNodes)) children.push(...await inlineChildren(child, preset, style));
  if (element.tagName === "A") {
    const href = element.getAttribute("href") ?? "";
    if (/^(?:https?:|mailto:)/i.test(href) && children.length) return [new ExternalHyperlink({ link: href, children })];
  }
  return children;
}

async function paragraph(node: Element, preset: StylePreset, options: { heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]; centered?: boolean; quote?: boolean; list?: boolean; body?: boolean } = {}): Promise<Paragraph> {
  const children: ParagraphChild[] = [];
  for (const child of Array.from(node.childNodes)) children.push(...await inlineChildren(child, preset));
  return new Paragraph({
    children,
    ...(options.heading ? { heading: options.heading } : {}),
    ...(options.centered ? { alignment: AlignmentType.CENTER } : options.body && preset.justify ? { alignment: AlignmentType.JUSTIFIED } : {}),
    ...(options.quote ? { indent: { left: 420 }, border: { left: { style: BorderStyle.SINGLE, color: preset.headingColor, size: 12, space: 8 } } } : options.body && preset.firstLine ? { indent: { firstLine: options.centered ? 0 : preset.firstLine } } : {}),
    ...(options.list ? { spacing: { after: Math.max(40, preset.paragraphAfter / 2) } } : {}),
    ...(options.centered ? { spacing: { before: 120, after: 160, line: 240, lineRule: LineRuleType.AUTO }, keepLines: true } : {}),
    ...(options.heading ? { keepNext: true } : {}),
  });
}

function headingLevel(tagName: string): (typeof HeadingLevel)[keyof typeof HeadingLevel] | undefined {
  return ({ H1: HeadingLevel.HEADING_1, H2: HeadingLevel.HEADING_2, H3: HeadingLevel.HEADING_3, H4: HeadingLevel.HEADING_4, H5: HeadingLevel.HEADING_5, H6: HeadingLevel.HEADING_6 } as Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]>)[tagName];
}

async function listBlocks(list: HTMLOListElement | HTMLUListElement, preset: StylePreset, depth = 0): Promise<DocBlock[]> {
  const output: DocBlock[] = [];
  let number = list instanceof HTMLOListElement ? list.start || 1 : 1;
  for (const item of Array.from(list.children).filter(child => child.tagName === "LI")) {
    const paragraphs = Array.from(item.children).filter(child => child.tagName === "P") as HTMLElement[];
    const direct = paragraphs.length ? paragraphs : [item as HTMLElement];
    for (const child of direct) {
      const children: ParagraphChild[] = [];
      if (!(child === item)) {
        for (const inline of Array.from(child.childNodes)) children.push(...await inlineChildren(inline, preset));
      } else {
        for (const inline of Array.from(item.childNodes).filter(n => !(n instanceof Element && ["UL", "OL"].includes(n.tagName)))) children.push(...await inlineChildren(inline, preset));
      }
      if (list.tagName === "OL") children.unshift(new TextRun({ text: `${number}. `, bold: preset === STYLE_PRESETS.technical }));
      else children.unshift(new TextRun({ text: "•  ", color: preset.headingColor }));
      output.push(new Paragraph({ children, indent: { left: 360 + Math.min(depth, 6) * 260 }, spacing: { after: Math.max(40, preset.paragraphAfter / 2) } }));
      if (child === item) break;
    }
    for (const nested of Array.from(item.children).filter(child => child.tagName === "UL" || child.tagName === "OL") as (HTMLOListElement | HTMLUListElement)[]) output.push(...await listBlocks(nested, preset, depth + 1));
    number += 1;
  }
  return output;
}

async function tableBlock(table: HTMLTableElement, preset: StylePreset): Promise<Table> {
  const academic = preset === STYLE_PRESETS.academic;
  const none = { style: BorderStyle.NONE, size: 0, color: "000000" };
  const rows = Array.from(table.rows);
  const columnCount = Math.max(1, ...rows.map(row => Array.from(row.cells).reduce((sum, cell) => sum + Math.max(1, cell.colSpan), 0)));
  const widths = Array.from({ length: columnCount }, () => Math.floor((A4_WIDTH_TWIPS - 2 * (academic ? 1417 : 1134)) / columnCount));
  const wordRows: TableRow[] = [];
  for (const [rowIndex, row] of rows.entries()) {
    const cells: TableCell[] = [];
    for (const cell of Array.from(row.cells)) {
      const header = rowIndex === 0 && (cell.tagName === "TH" || table.tHead?.rows[0] === row);
      const children = await inlineChildren(cell, preset, { bold: academic && header });
      const cellChildren = [new Paragraph({ children, spacing: { after: 40 } })];
      cells.push(new TableCell({
        children: cellChildren,
        ...(cell.colSpan > 1 ? { columnSpan: cell.colSpan } : {}),
        verticalAlign: VerticalAlignTable.CENTER,
        margins: { top: 80, bottom: 80, left: 100, right: 100 },
        ...(academic ? { borders: { top: rowIndex === 0 ? { style: BorderStyle.SINGLE, color: "000000", size: 12 } : none, left: none, right: none, bottom: rowIndex === rows.length - 1 ? { style: BorderStyle.SINGLE, color: "000000", size: 12 } : header ? { style: BorderStyle.SINGLE, color: "000000", size: 6 } : none } } : header ? { shading: { fill: "EAF0F6", type: ShadingType.CLEAR } } : {}),
      }));
    }
    wordRows.push(new TableRow({ children: cells, tableHeader: rowIndex === 0 && Boolean(table.tHead?.rows[0] === row) }));
  }
  return new Table({
    rows: wordRows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: academic ? {
      top: { style: BorderStyle.SINGLE, color: "000000", size: 12 }, bottom: { style: BorderStyle.SINGLE, color: "000000", size: 12 },
      left: none, right: none, insideHorizontal: none, insideVertical: none,
    } : {
      top: { style: BorderStyle.SINGLE, color: "AEB8C4", size: 6 }, bottom: { style: BorderStyle.SINGLE, color: "AEB8C4", size: 6 },
      left: { style: BorderStyle.SINGLE, color: "D5DBE2", size: 4 }, right: { style: BorderStyle.SINGLE, color: "D5DBE2", size: 4 },
      insideHorizontal: { style: BorderStyle.SINGLE, color: "D5DBE2", size: 4 }, insideVertical: { style: BorderStyle.SINGLE, color: "D5DBE2", size: 4 },
    },
  });
}

async function blocks(parent: ParentNode, preset: StylePreset, quote = false, title?: Element): Promise<DocBlock[]> {
  const output: DocBlock[] = [];
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) output.push(new Paragraph({ text, ...(quote ? { indent: { left: 420 } } : {}) }));
      continue;
    }
    if (!(node instanceof Element)) continue;
    const element = node as HTMLElement;
    const tag = element.tagName;
    if (element.classList.contains("katex-display")) { output.push(new Paragraph({ children: [wordMath(element)], alignment: AlignmentType.CENTER, spacing: { before: 120, after: 160, line: 240, lineRule: LineRuleType.AUTO }, keepLines: true })); continue; }
    const heading = headingLevel(tag);
    if (heading) { output.push(await paragraph(element, preset, { heading: element === title ? HeadingLevel.TITLE : heading })); continue; }
    if (tag === "P") { output.push(await paragraph(element, preset, { centered: element.querySelector(".katex-display") !== null, quote, body: !quote })); continue; }
    if (tag === "PRE") {
      const diagram = element.querySelector<SVGSVGElement>(".mermaid-diagram svg");
      if (diagram) {
        output.push(new Paragraph({ children: await inlineChildren(diagram, preset), alignment: AlignmentType.CENTER, spacing: { before: 120, after: 160 } }));
        continue;
      }
      const code = element.querySelector("code") ?? element;
      const lines = (code.textContent ?? "").replace(/\r\n?/g, "\n").split("\n");
      const children = lines.map((line, index) => new TextRun({ text: line, font: "Consolas", size: Math.max(18, preset.fontSize - 2), color: "28323C", ...(index ? { break: 1 } : {}) }));
      output.push(new Paragraph({ children, shading: { fill: preset.codeBackground, type: ShadingType.CLEAR }, indent: { left: 180, right: 180 }, spacing: { before: 80, after: 140, line: preset.line, lineRule: LineRuleType.AUTO } }));
      continue;
    }
    if (tag === "UL" || tag === "OL") { output.push(...await listBlocks(element as HTMLOListElement | HTMLUListElement, preset)); continue; }
    if (tag === "TABLE") { output.push(await tableBlock(element as HTMLTableElement, preset)); continue; }
    if (tag === "BLOCKQUOTE") { output.push(...await blocks(element, preset, true)); continue; }
    if (tag === "HR") { output.push(new Paragraph({ text: "", border: { bottom: { style: BorderStyle.SINGLE, color: "B9C3CE", size: 6, space: 1 } }, spacing: { before: 120, after: 160 } })); continue; }
    if (tag === "IMG") { output.push(new Paragraph({ children: await inlineChildren(element, preset), alignment: AlignmentType.CENTER, spacing: { before: 120, after: 160 } })); continue; }
    if (tag === "DIV" && element.classList.contains("mermaid-diagram") && element.querySelector("svg")) { output.push(new Paragraph({ children: await inlineChildren(element.querySelector("svg")!, preset), alignment: AlignmentType.CENTER, spacing: { before: 120, after: 160 } })); continue; }
    if (tag === "DIV" && element.querySelector("table")) { output.push(await tableBlock(element.querySelector("table")!, preset)); continue; }
    const nested = await blocks(element, preset, quote);
    if (nested.length) output.push(...nested);
    else if (element.textContent?.trim()) output.push(await paragraph(element, preset, { quote }));
  }
  return output;
}

/** Convert the sanitized export snapshot into a self-contained DOCX with editable OMML equations. */
export async function createWordDocument(host: HTMLElement, readingStyle: ReadingStyle = "standard"): Promise<Blob> {
  const article = host.querySelector<HTMLElement>(".export-document");
  if (!article) throw new Error("Word 导出快照缺少文档内容");
  const preset = STYLE_PRESETS[readingStyle] ?? STYLE_PRESETS.standard;
  const academic = preset === STYLE_PRESETS.academic;
  const margin = academic ? 1417 : 1134;
  const title = academic && article.firstElementChild?.tagName === "H1" ? article.firstElementChild : undefined;
  const children = await blocks(article, preset, false, title);
  if (!children.length) children.push(new Paragraph({ text: "" }));
  const doc = new Document({
    title: article.querySelector("h1")?.textContent?.trim() || "Markdown 文档",
    creator: APP_NAME,
    styles: documentStyles(preset),
    sections: [{
      properties: { page: { size: { width: A4_WIDTH_TWIPS, height: 16838 }, margin: { top: margin, right: margin, bottom: margin, left: margin, header: 850, footer: 850 } } },
      ...(academic ? { footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { line: 240, lineRule: LineRuleType.AUTO }, children: [new TextRun({ children: [PageNumber.CURRENT], font: "Times New Roman", size: 20 })] })] }) } } : {}),
      children,
    }],
  });
  const blob = await Packer.toBlob(doc);
  if (blob.size > MAX_DOCX_BYTES) throw new Error("Word 文档超过 64 MiB 导出上限");
  return blob;
}
