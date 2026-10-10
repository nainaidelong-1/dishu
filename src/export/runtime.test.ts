import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn(), off: vi.fn(), settle: (() => {}) as () => void }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({ getCurrentWebviewWindow: () => ({ listen: mocks.listen }) }));
import { createExportRuntime } from "./runtime";
import { MemoryStorageProvider } from "../storage/memory";
beforeEach(() => { mocks.invoke.mockReset(); mocks.off.mockReset(); mocks.listen.mockImplementation(async (_event, listener) => { mocks.settle = listener; return mocks.off; }); });
describe("native export boundary", () => {
  it("passes only grants to native writers and registered relative paths to assets", async () => {
    const runtime = createExportRuntime("tauri", "D:/work", "docs/a.md", new MemoryStorageProvider({}));
    mocks.invoke.mockResolvedValueOnce({ bytes: [1,2], mime: "image/png" }); expect(await runtime.readImage("../img.png")).toEqual({ bytes: new Uint8Array([1,2]), mime: "image/png" });
    expect(mocks.invoke).toHaveBeenLastCalledWith("read_export_asset", { root: "D:/work", path: "img.png" });
    mocks.invoke.mockResolvedValueOnce({ grant: "opaque", name: "a.html" }); await runtime.prepare("html", "a.html");
    expect(mocks.invoke).toHaveBeenLastCalledWith("prepare_export_destination", { format: "html", suggestedName: "a.html", root: "D:/work", sourcePath: "docs/a.md" });
    await runtime.writeHtml("opaque", "<!doctype html>"); expect(mocks.invoke).toHaveBeenLastCalledWith("write_export_html", { grant: "opaque", html: "<!doctype html>" });
    await runtime.writePng("png-grant", new Uint8Array([1, 2])); expect(mocks.invoke).toHaveBeenLastCalledWith("write_export_png", { grant: "png-grant", bytes: [1, 2] });
    await runtime.writeDocx("docx-grant", new Uint8Array([80, 75, 3, 4])); expect(mocks.invoke).toHaveBeenLastCalledWith("write_export_docx", { grant: "docx-grant", bytes: [80, 75, 3, 4] });
  });
  it("retains print waiting and listener until a timed-out COM callback settles", async () => {
    const runtime = createExportRuntime("tauri", "D:/work", "a.md", new MemoryStorageProvider({})), notice = vi.fn();
    mocks.invoke.mockRejectedValue("PDF_TIMEOUT_PENDING：打印超时");
    const pending = runtime.printPdf("opaque", notice); const rejected = expect(pending).rejects.toContain("PDF_TIMEOUT_PENDING");
    await vi.waitFor(() => expect(notice).toHaveBeenCalled()); expect(mocks.off).not.toHaveBeenCalled(); mocks.settle(); await rejected; expect(mocks.off).toHaveBeenCalledOnce();
  });
  it("cleans the listener on native success and ordinary failure", async () => {
    const runtime = createExportRuntime("tauri", "D:/work", "a.md", new MemoryStorageProvider({}));
    mocks.invoke.mockResolvedValueOnce(undefined); await runtime.printPdf("opaque", vi.fn()); expect(mocks.off).toHaveBeenCalledTimes(1);
    mocks.invoke.mockRejectedValueOnce("failed"); await expect(runtime.printPdf("opaque", vi.fn())).rejects.toBe("failed"); expect(mocks.off).toHaveBeenCalledTimes(2);
  });
  it("browser assets use memory data and PDF is explicitly unavailable", async () => {
    const runtime = createExportRuntime("browser", "memory://x", "docs/a.md", new MemoryStorageProvider({}, { "img.png": "data:image/png;base64,AQID" }));
    expect((await runtime.readImage("../img.png")).bytes).toEqual(new Uint8Array([1,2,3]));
    await expect(runtime.readImage("../../outside.png")).rejects.toThrow(); await expect(runtime.prepare("pdf", "a.pdf")).rejects.toThrow("Windows");
  });
  it("downloads Word files in browser mode with the correct extension and MIME", async () => {
    const runtime = createExportRuntime("browser", "memory://x", "folder/报告.md", new MemoryStorageProvider({}));
    const previousCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const previousRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const create = vi.fn(() => "blob:word"), revoke = vi.fn(); let clicked: HTMLAnchorElement | undefined;
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked = this; });
    try {
      await runtime.writeDocx("browser-download", new Uint8Array([80, 75, 3, 4]));
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
      expect(clicked?.download).toBe("报告.docx"); expect(clicked?.href).toBe("blob:word"); expect(click).toHaveBeenCalledOnce();
    } finally {
      click.mockRestore();
      if (previousCreate) Object.defineProperty(URL, "createObjectURL", previousCreate); else Reflect.deleteProperty(URL, "createObjectURL");
      if (previousRevoke) Object.defineProperty(URL, "revokeObjectURL", previousRevoke); else Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });
});
