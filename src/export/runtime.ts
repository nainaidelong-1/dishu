import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { dirnameOf, joinRelPath } from "../storage/paths";
import type { StorageProvider } from "../storage/types";
import { imageDataUri, type ImageAsset } from "./snapshot";
export type ExportFormat = "html" | "pdf" | "png" | "docx";
export interface ExportRuntime {
  readImage(relative: string): Promise<ImageAsset>;
  prepare(format: ExportFormat, suggestedName: string): Promise<{ grant: string; name: string } | null>;
  writeHtml(grant: string, html: string): Promise<void>;
  writePng(grant: string, bytes: Uint8Array): Promise<void>;
  writeDocx(grant: string, bytes: Uint8Array): Promise<void>;
  printPdf(grant: string, onNotice: (message: string) => void): Promise<void>;
}
export function createExportRuntime(kind: "tauri" | "browser", root: string, path: string, provider: StorageProvider): ExportRuntime {
  return {
    async readImage(relative) {
      const assetPath = joinRelPath(dirnameOf(path), relative);
      if (kind === "tauri") {
        const asset = await invoke<{ bytes: number[]; mime: string }>("read_export_asset", { root, path: assetPath });
        return { bytes: new Uint8Array(asset.bytes), mime: asset.mime };
      }
      const uri = provider.resolveAssetUrl(assetPath); if (!uri) throw new Error(`图片无法读取：${relative}`);
      return imageDataUri(uri);
    },
    async prepare(format, suggestedName) {
      if (kind === "browser") return format !== "pdf" ? { grant: "browser-download", name: suggestedName } : (() => { throw new Error("PDF 导出仅在 Windows 桌面版可用"); })();
      return invoke("prepare_export_destination", { format, suggestedName, root, sourcePath: path });
    },
    async writeHtml(grant, html) {
      if (kind === "tauri") { await invoke("write_export_html", { grant, html }); return; }
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = path.split(/[\\/]/).pop()!.replace(/\.[^.]*$/, "") + ".html";
      anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    async writePng(grant, bytes) {
      if (kind === "tauri") { await invoke("write_export_png", { grant, bytes: Array.from(bytes) }); return; }
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = path.split(/[\\/]/).pop()!.replace(/\.[^.]*$/, "") + ".png";
      anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    async writeDocx(grant, bytes) {
      if (kind === "tauri") { await invoke("write_export_docx", { grant, bytes: Array.from(bytes) }); return; }
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = path.split(/[\\/]/).pop()!.replace(/\.[^.]*$/, "") + ".docx";
      anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    async printPdf(grant, onNotice) {
      const current = getCurrentWebviewWindow(); let settle!: () => void;
      const settled = new Promise<void>(resolve => { settle = resolve; });
      const unlisten = await current.listen("export://pdf-settled", settle);
      try { await invoke("print_export_pdf", { grant }); }
      catch (error) {
        if (String(error).includes("PDF_TIMEOUT_PENDING")) { onNotice("PDF 导出超时，正在等待后台打印结束；原文件未覆盖"); await settled; }
        throw error;
      } finally { unlisten(); }
    },
  };
}
