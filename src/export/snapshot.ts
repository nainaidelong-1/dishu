import { renderMarkdown } from "../markdown/render";
import { renderMermaidBlocks } from "../markdown/mermaid";
import katexCss from "katex/dist/katex.min.css?raw";
import exportCss from "./export.css?raw";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGES_BYTES = 32 * 1024 * 1024;
export const MAX_HTML_BYTES = 64 * 1024 * 1024;
export interface ImageAsset { bytes: Uint8Array; mime: string }
export interface ExportSnapshot { host: HTMLElement; html: string; dispose(): void }
const imageMime = /^image\/(?:png|jpeg|gif|webp|avif|bmp|x-icon|svg\+xml)$/;
const fontUrls = import.meta.glob<string>("../../node_modules/katex/dist/fonts/*.woff2", { eager: true, query: "?url", import: "default" });
let fontsPromise: Promise<string> | null = null;
export function bytesDataUri(bytes: Uint8Array, mime: string): string {
  let binary = ""; for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return `data:${mime};base64,${btoa(binary)}`;
}
export function imageDataUri(source: string): ImageAsset {
  const match = /^data:(image\/[\w+.-]+);base64,([a-z0-9+/=\s]+)$/i.exec(source);
  if (!match || !imageMime.test(match[1].toLowerCase()) || match[2].length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 1024) throw new Error("图片格式不受支持或超过 8 MiB");
  let binary: string; try { binary = atob(match[2]); } catch { throw new Error("内嵌图片数据无效"); }
  if (binary.length > MAX_IMAGE_BYTES) throw new Error("图片超过 8 MiB");
  return { mime: match[1].toLowerCase(), bytes: Uint8Array.from(binary, char => char.charCodeAt(0)) };
}
function validateImage(asset: ImageAsset): void {
  if (!imageMime.test(asset.mime) || asset.bytes.length > MAX_IMAGE_BYTES) throw new Error("图片格式不受支持或超过 8 MiB");
  if (asset.mime !== "image/svg+xml") return;
  const parsed = new DOMParser().parseFromString(new TextDecoder().decode(asset.bytes), "image/svg+xml");
  if (parsed.documentElement.localName !== "svg" || parsed.querySelector("parsererror, script, foreignObject, image, iframe, link")) throw new Error("SVG 图片含有不支持的嵌入资源或脚本");
  for (const node of [parsed.documentElement, ...Array.from(parsed.querySelectorAll("*"))]) {
    for (const attr of Array.from(node.attributes)) {
      if (attr.name.startsWith("on") || /^(?:href|xlink:href|src)$/i.test(attr.name) && !attr.value.startsWith("#")) throw new Error("SVG 图片含有外部资源");
    }
    const css = ((node.getAttribute("style") ?? "") + (node.localName === "style" ? node.textContent ?? "" : "") + Array.from(node.attributes).filter(attr => /^(?:fill|stroke|filter|mask|clip-path|marker-start|marker-mid|marker-end)$/i.test(attr.name)).map(attr => attr.value).join(";"))
      .replace(/\\\r?\n/g, "").replace(/\\([0-9a-f]{1,6})\s?/gi, (_, hex: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(hex, 16)))).replace(/\\([^\r\n])/g, "$1").replace(/\/\*[\s\S]*?\*\//g, "").replace(/[\u0000-\u001f\u007f]/g, "");
    if (/@|url\s*\(/i.test(css.replace(/url\(\s*["']?#[\w-]+["']?\s*\)/gi, ""))) throw new Error("SVG 图片含有外部样式资源");
  }
}
export function inlineKatexFonts(): Promise<string> {
  fontsPromise ??= (async () => {
    const faces = Array.from(katexCss.matchAll(/@font-face\{[^}]*\}/g));
    let css = katexCss;
    for (const face of faces) {
      const name = /url\([^)]*\/([^/()]+\.woff2)\)/.exec(face[0])?.[1];
      const url = Object.entries(fontUrls).find(([path]) => path.endsWith(`/${name}`))?.[1];
      if (!name || !url) throw new Error("本地公式字体缺失");
      const response = await fetch(url); if (!response.ok) throw new Error("本地公式字体加载失败");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 1024 * 1024) throw new Error("公式字体超出大小限制");
      css = css.replace(face[0], face[0].replace(/src:[^;}]+/, `src:url(${bytesDataUri(bytes, "font/woff2")}) format("woff2")`));
    }
    if (/@import|url\((?!["']?data:)/i.test(css)) throw new Error("导出样式仍引用外部资源");
    return css;
  })().catch(error => { fontsPromise = null; throw error; });
  return fontsPromise;
}
function timeout<T>(job: Promise<T>, label: string, ms = 30_000): Promise<T> {
  return new Promise((resolve, reject) => { const timer = window.setTimeout(() => reject(new Error(`${label}超时`)), ms); job.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); }); });
}
export async function createExportSnapshot(source: string, title: string, readImage: (relative: string) => Promise<ImageAsset>, options: { fonts?: () => Promise<string>; diagrams?: typeof renderMermaidBlocks; ready?: (host: HTMLElement) => Promise<void> } = {}): Promise<ExportSnapshot> {
  if (new TextEncoder().encode(source).length > 20 * 1024 * 1024) throw new Error("文档超过导出上限 20 MiB");
  const host = document.createElement("div"); host.className = "mdreader-export-host"; host.id = "mdreader-export-print"; host.setAttribute("aria-hidden", "true");
  const article = document.createElement("article"); article.className = "export-document";
  const sources = new Map<string, string>();
  const rendered = renderMarkdown(source, { imageSrc: path => { const marker = `data:image/png;base64,export${sources.size}`; sources.set(marker, path); return marker; } });
  // Parse off document: all image references are replaced before any attachment.
  article.innerHTML = rendered;
  if (article.querySelector(".md-blocked-image")) throw new Error("文档包含远程图片，请改用工作区内的图片后导出");
  let total = 0; const loaded = new Map<string, ImageAsset>();
  for (const image of Array.from(article.querySelectorAll("img"))) {
    const raw = image.getAttribute("src") ?? "", relative = sources.get(raw);
    let asset: ImageAsset;
    if (relative !== undefined) {
      const cached = loaded.get(relative);
      asset = cached ?? await readImage(relative);
      if (!cached) loaded.set(relative, asset);
    } else { asset = imageDataUri(raw); }
    validateImage(asset);
    total += asset.bytes.length; if (total > MAX_IMAGES_BYTES) throw new Error("图片总大小超过 32 MiB，请减少图片后导出");
    image.src = bytesDataUri(asset.bytes, asset.mime);
  }
  const css = `${await (options.fonts ?? inlineKatexFonts)()}\n${exportCss}`;
  const style = document.createElement("style"); style.textContent = css;
  host.append(style, article); document.body.append(host);
  const controller = new AbortController();
  try {
    const diagrams = await timeout((options.diagrams ?? renderMermaidBlocks)(article, { signal: controller.signal }), "图表渲染");
    if (diagrams.failed) throw new Error("部分 Mermaid 图表无法渲染，请修正图表后导出");
    await timeout(options.ready ? options.ready(host) : Promise.all([document.fonts.ready, ...Array.from(article.querySelectorAll("img")).map(image => image.decode())]).then(() => {}), "字体或图片加载");
    // Editing metadata and retained hidden Mermaid source are unnecessary in exports.
    const output = article.cloneNode(true) as HTMLElement;
    output.querySelectorAll("code[hidden], .mermaid-status").forEach(node => node.remove());
    for (const node of [output, ...Array.from(output.querySelectorAll<HTMLElement>("*"))]) {
      for (const attr of Array.from(node.attributes)) if (attr.name.startsWith("data-") || attr.name === "title" && attr.value.startsWith("双击")) node.removeAttribute(attr.name);
    }
    const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
    const html = `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"><title>${escape(title)}</title><style>body{margin:0;background:white;}\n${css.replace(/<\/style/gi, "<\\/style")}</style></head><body><div id="mdreader-export-print">${output.outerHTML}</div></body></html>`;
    if (new TextEncoder().encode(html).length > MAX_HTML_BYTES) throw new Error("导出 HTML 超过 64 MiB");
    return { host, html, dispose: () => { controller.abort(); host.remove(); } };
  } catch (error) { controller.abort(); host.remove(); throw error; }
}
