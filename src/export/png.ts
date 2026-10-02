import type { ExportSnapshot } from "./snapshot";

export const PNG_WIDTH = 1080;
export const MAX_PNG_PIXELS = 32_000_000;
export function pngDimensions(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1
    || width > 8192 || height > 32767 || Math.ceil(width) * Math.ceil(height) > MAX_PNG_PIXELS) {
    throw new Error("内容超过长图尺寸上限，请选中部分段落后导出（最多 3200 万像素）");
  }
  return { width: Math.ceil(width), height: Math.ceil(height) };
}

/** The isolated export snapshot already contains data URLs for images and fonts. */
export async function renderPng(snapshot: ExportSnapshot): Promise<Uint8Array> {
  const article = snapshot.host.querySelector<HTMLElement>(".export-document");
  if (!article) throw new Error("导出内容不可用");
  const original = snapshot.host.style.width;
  const originalArticleStyle = article.getAttribute("style");
  try {
    snapshot.host.style.width = `${PNG_WIDTH}px`;
    article.style.cssText += ";box-sizing:border-box;max-width:none;width:100%;margin:0;overflow:visible";
    await document.fonts.ready;
    const { width, height } = pngDimensions(Math.max(PNG_WIDTH, article.scrollWidth), Math.max(article.scrollHeight, article.getBoundingClientRect().height));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(width)); svg.setAttribute("height", String(height));
    const foreign = document.createElementNS(svg.namespaceURI, "foreignObject");
    foreign.setAttribute("width", "100%"); foreign.setAttribute("height", "100%");
    const body = document.createElement("div");
    body.style.cssText = `width:${PNG_WIDTH}px;background:white;color:#202124;`;
    const style = document.createElement("style");
    style.textContent = snapshot.host.querySelector("style")?.textContent ?? "";
    body.append(style, article.cloneNode(true)); foreign.append(body); svg.append(foreign);
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { img.src = ""; reject(new Error("长图渲染超时")); }, 30_000);
      img.onload = () => { clearTimeout(timer); resolve(); };
      img.onerror = () => { clearTimeout(timer); reject(new Error("长图渲染失败")); };
      img.src = uri;
    });
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    try {
      const context = canvas.getContext("2d"); if (!context) throw new Error("无法创建长图画布");
      context.fillStyle = "#ffffff"; context.fillRect(0, 0, width, height); context.drawImage(img, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("PNG 编码失败")), "image/png"));
      if (blob.size > 64 * 1024 * 1024) throw new Error("PNG 超过 64 MiB，请选中部分段落后导出");
      return new Uint8Array(await blob.arrayBuffer());
    } finally { canvas.width = 0; canvas.height = 0; img.src = ""; }
  } finally {
    snapshot.host.style.width = original;
    if (originalArticleStyle === null) article.removeAttribute("style"); else article.setAttribute("style", originalArticleStyle);
  }
}
