// Tiny is a classic-script IIFE, so loading it as an ES/CommonJS module would
// hide its top-level namespace. ?url bundles the local script without eager execution.
import mermaidScriptUrl from "@mermaid-js/tiny/dist/mermaid.tiny.js?url";

export const MAX_MERMAID_SOURCE = 20_000;
export const MAX_MERMAID_DIAGRAMS = 30;
export interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<{ svg: string }>;
}
const STRICT_CONFIG = {
  startOnLoad: false, securityLevel: "strict", theme: "neutral",
  htmlLabels: false, flowchart: { htmlLabels: false },
  fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
  maxTextSize: MAX_MERMAID_SOURCE, maxEdges: 200, suppressErrorRendering: true,
  secure: ["securityLevel", "startOnLoad", "maxTextSize", "maxEdges", "theme", "themeCSS", "fontFamily", "htmlLabels", "flowchart", "suppressErrorRendering"],
};
let loadPromise: Promise<MermaidApi> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();
let sequence = 0;
export function loadMermaid(): Promise<MermaidApi> {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<MermaidApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = mermaidScriptUrl; script.async = true; script.dataset.mdreaderMermaid = "true";
    const fail = (): void => { script.remove(); loadPromise = null; reject(new Error("本地图表组件加载失败")); };
    script.onerror = fail;
    script.onload = () => {
      const api = (globalThis as typeof globalThis & { mermaid?: MermaidApi }).mermaid;
      if (!api?.render || !api.initialize) { fail(); return; }
      try { api.initialize(STRICT_CONFIG); resolve(api); } catch { fail(); }
    };
    document.head.append(script);
  });
  return loadPromise;
}

function normalizedCss(text: string): string {
  return text.replace(/\\\r?\n/g, "").replace(/\\([0-9a-f]{1,6})\s?/gi, (_, hex: string) => String.fromCodePoint(Math.min(0x10ffff, Number.parseInt(hex, 16))))
    .replace(/\\([^\r\n])/g, "$1")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/[\u0000-\u001f\u007f]/g, "");
}
/** Reject document-owned configuration and resource directives before Mermaid touches live DOM. */
export function validateMermaidSource(source: string): void {
  if (source.length > MAX_MERMAID_SOURCE || (source.match(/[;\n]/g)?.length ?? 0) > 500) throw new Error("图表过大，请拆分为较小的图表");
  if (/%%\s*\{|^\s*---/m.test(source)) throw new Error("暂不支持图表内配置，请使用普通 Mermaid 语法");
  const clean = normalizedCss(source);
  if (/\burl\s*\(|@(?:import|font-face)|(?:https?|data|javascript|file|mdasset)\s*:|\bimg\s*:|<\s*(?:script|img|iframe|image|style|link)\b/i.test(clean)) {
    throw new Error("图表中的外部资源或嵌入内容不受支持");
  }
}

const SVG_TAGS = new Set("svg g path line rect circle ellipse polygon polyline text tspan defs marker clippath title desc style lineargradient radialgradient stop pattern use".split(" "));
const SVG_ATTRS = new Set("id class xmlns role aria-label aria-labelledby aria-roledescription viewbox width height preserveaspectratio x y x1 y1 x2 y2 cx cy rx ry r d points transform dx dy fill stroke stroke-width stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit fill-rule clip-rule opacity fill-opacity stroke-opacity font-family font-size font-weight font-style text-anchor dominant-baseline alignment-baseline marker-start marker-mid marker-end markerwidth markerheight markerunits refx refy orient clip-path gradientunits gradienttransform offset stop-color stop-opacity patternunits patterntransform href xlink:href style".split(" "));
const CSS_PROPERTIES = new Set("font font-family font-size font-weight font-style color fill fill-rule fill-opacity stroke stroke-width stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity opacity text-anchor dominant-baseline alignment-baseline display visibility white-space text-align overflow paint-order vector-effect marker-start marker-mid marker-end clip-path".split(" "));
function localResourcesOnly(value: string): boolean {
  const clean = normalizedCss(value);
  if (/(?:https?|data|javascript|file|mdasset)\s*:|@|expression\s*\(/i.test(clean)) return false;
  return !/url\s*\(/i.test(clean.replace(/url\(\s*["']?#[\w-]+["']?\s*\)/gi, ""));
}
function sanitizeDeclarations(raw: string): string {
  const style = document.createElement("span").style;
  style.cssText = raw;
  const declarations: string[] = [];
  for (let i = 0; i < style.length; i++) {
    const property = style.item(i), value = style.getPropertyValue(property);
    if (CSS_PROPERTIES.has(property.toLowerCase()) && localResourcesOnly(value)) declarations.push(`${property}:${value}`);
  }
  return declarations.join(";");
}
/** This applies only to app-generated Mermaid SVG; Markdown's sanitizer remains unchanged. */
export function sanitizeMermaidSvg(raw: string, scope: string): string {
  if (raw.length > 4_194_304 || !/^mdr-mermaid-[\w-]+$/.test(scope)) throw new Error("图表输出超出限制");
  const parsed = new DOMParser().parseFromString(raw, "image/svg+xml");
  const svg = parsed.documentElement;
  if (svg.localName !== "svg" || parsed.querySelector("parsererror")) throw new Error("图表输出无效");
  for (const element of Array.from(svg.querySelectorAll("*"))) if (!SVG_TAGS.has(element.localName.toLowerCase())) element.remove();
  const nodes = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const ids = new Map<string, string>();
  if (svg.id) ids.set(svg.id, scope);
  svg.id = scope;
  for (const node of nodes.slice(1)) if (node.id) {
    const next = `${scope}-${node.id.replace(/[^\w-]/g, "_")}-${ids.size}`;
    ids.set(node.id, next); node.id = next;
  }
  const rewrite = (value: string): string => value.replace(/url\(\s*["']?#([^\s)'";]+)["']?\s*\)/gi, (_all, id: string) => `url(#${ids.get(id) ?? `${scope}-missing`})`);
  for (const node of nodes) {
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      if (!SVG_ATTRS.has(name) || name.startsWith("on") || !localResourcesOnly(attr.value)) { node.removeAttribute(attr.name); continue; }
      if (name === "href" || name === "xlink:href") {
        if (!attr.value.startsWith("#") || !ids.has(attr.value.slice(1))) node.removeAttribute(attr.name);
        else node.setAttribute(attr.name, `#${ids.get(attr.value.slice(1))}`);
      } else if (name === "aria-labelledby") node.setAttribute(attr.name, attr.value.split(/\s+/).map(id => ids.get(id) ?? "").filter(Boolean).join(" "));
      else if (name === "style") node.setAttribute(attr.name, sanitizeDeclarations(rewrite(attr.value)));
      else if (name !== "id") node.setAttribute(attr.name, rewrite(attr.value));
    }
    if (node.localName === "style") {
      const rules: string[] = [];
      const css = normalizedCss(node.textContent ?? "");
      for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (match[1].includes("@")) continue;
        const declarations = sanitizeDeclarations(rewrite(match[2]));
        if (!declarations) continue;
        const selectors = match[1].split(",").map(selector => {
          const mapped = selector.trim().replace(/#([\w-]+)/g, (_all, id: string) => `#${ids.get(id) ?? id}`);
          return new RegExp(`^#${scope}(?=[\\s.:#>+~\\[]|$)`).test(mapped) ? mapped : `#${scope} ${mapped}`;
        });
        rules.push(`${selectors.join(",")}{${declarations}}`);
      }
      node.textContent = rules.join("\n");
    }
  }
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Mermaid 图表");
  return new XMLSerializer().serializeToString(svg);
}

async function renderOne(source: string, signal: AbortSignal | undefined, loader: () => Promise<MermaidApi>): Promise<string> {
  validateMermaidSource(source);
  const id = `mdr-mermaid-${++sequence}`;
  const task = renderQueue.then(async () => {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const api = await loader();
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const { svg } = await api.render(id, source);
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return sanitizeMermaidSvg(svg, id);
  });
  renderQueue = task.catch(() => {});
  return task;
}
export interface MermaidResult { rendered: number; failed: number }
export async function renderMermaidBlocks(container: HTMLElement, { signal, loader = loadMermaid }: { signal?: AbortSignal; loader?: () => Promise<MermaidApi> } = {}): Promise<MermaidResult> {
  const result = { rendered: 0, failed: 0 };
  const blocks = Array.from(container.querySelectorAll<HTMLElement>("pre > code.language-mermaid"));
  for (let index = 0; index < blocks.length; index++) {
    if (signal?.aborted) break;
    const code = blocks[index], pre = code.parentElement!;
    const source = code.textContent ?? "";
    // React StrictMode can restart an effect on the same DOM. Clear any owned
    // feedback/visual before beginning so each fence has a single representation.
    pre.querySelectorAll(":scope > .mermaid-status, :scope > .mermaid-diagram").forEach(node => node.remove());
    code.hidden = false; pre.classList.remove("mermaid-block--error");
    pre.classList.add("mermaid-block");
    const blockStart = pre.getAttribute("data-block-start"), blockEnd = pre.getAttribute("data-block-end");
    if (blockStart !== null && blockEnd !== null) {
      pre.dataset.editable = "true"; pre.dataset.editKind = "code";
      pre.dataset.editStart = blockStart; pre.dataset.editEnd = blockEnd;
    }
    const visual = document.createElement("div"); visual.className = "mermaid-diagram";
    visual.dataset.sourceKind = "token";
    for (const attr of ["data-source-start", "data-source-end"]) if (code.hasAttribute(attr)) visual.setAttribute(attr, code.getAttribute(attr)!);
    const status = document.createElement("span"); status.className = "mermaid-status"; status.setAttribute("role", "status"); status.textContent = "正在渲染图表…";
    pre.append(status);
    try {
      if (index >= MAX_MERMAID_DIAGRAMS) throw new Error(`每篇文档最多渲染 ${MAX_MERMAID_DIAGRAMS} 个图表`);
      const svg = await renderOne(source, signal, loader);
      if (signal?.aborted || !container.contains(pre)) { status.remove(); break; }
      visual.innerHTML = svg; code.hidden = true; pre.append(visual); status.remove(); result.rendered++;
    } catch (error) {
      if (signal?.aborted || !container.contains(pre)) { status.remove(); break; }
      code.hidden = false; pre.classList.add("mermaid-block--error"); status.className = "mermaid-status mermaid-error";
      status.textContent = `图表未渲染：${error instanceof Error ? error.message.slice(0, 500) : "语法错误"}`;
      result.failed++;
    }
  }
  return result;
}
