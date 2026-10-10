import { createExportSnapshot, type ExportSnapshot } from "./snapshot";
import type { ExportFormat, ExportRuntime } from "./runtime";
import { renderPng } from "./png";
import type { ReadingStyle } from "../settings/settings";
let exporting = false;
export async function exportDocument(source: string, path: string, format: ExportFormat, runtime: ExportRuntime, onNotice: (text: string) => void, snapshot = createExportSnapshot, rasterize = renderPng, readingStyle: ReadingStyle = "standard"): Promise<boolean> {
  if (exporting) { onNotice("当前窗口已有导出任务，请稍候"); return false; }
  exporting = true; let document: ExportSnapshot | undefined;
  try {
    onNotice("正在准备导出…");
    document = await snapshot(source, path.split(/[\\/]/).pop() ?? path, runtime.readImage);
    // Render before requesting a destination so size/render failures do not open a save dialog.
    const png = format === "png" ? await rasterize(document) : null;
    let word: Uint8Array | null = null;
    if (format === "docx") {
      const blob = await (await import("./docx")).createWordDocument(document.host, readingStyle);
      word = new Uint8Array(await blob.arrayBuffer());
    }
    const suggestedName = (path.split(/[\\/]/).pop() ?? "document").replace(/\.[^.]*$/, "") + `.${format}`;
    const prepared = await runtime.prepare(format, suggestedName);
    if (!prepared) { onNotice("已取消导出"); return false; }
    onNotice(format === "pdf" ? "正在生成 PDF…" : format === "png" ? "正在保存 PNG 长图…" : format === "docx" ? "正在保存 Word 文档…" : "正在保存 HTML…");
    if (format === "html") await runtime.writeHtml(prepared.grant, document.html);
    else if (png) await runtime.writePng(prepared.grant, png);
    else if (word) await runtime.writeDocx(prepared.grant, word);
    else await runtime.printPdf(prepared.grant, onNotice);
    onNotice(`已导出：${prepared.name}`); return true;
  } catch (error) { onNotice(`导出失败：${error instanceof Error ? error.message : String(error)}`); return false; }
  finally { document?.dispose(); exporting = false; }
}
