import { describe, expect, it, vi } from "vitest";
import { exportDocument } from "./exportDocument";
import type { ExportRuntime } from "./runtime";
import type { ExportSnapshot } from "./snapshot";
import { createWordDocument } from "./docx";
vi.mock("./docx", () => ({ createWordDocument: vi.fn(async () => new Blob([new Uint8Array([80, 75, 3, 4, 1])])) }));
function setup() {
  const dispose = vi.fn(), snapshot = vi.fn(async (): Promise<ExportSnapshot> => ({ html: "<!doctype html>中文草稿", host: document.createElement("div"), dispose }));
  const runtime: ExportRuntime = { readImage: vi.fn(), prepare: vi.fn(async (_format, suggestedName) => ({ grant: "opaque", name: suggestedName })), writeHtml: vi.fn(async () => {}), writePng: vi.fn(async () => {}), writeDocx: vi.fn(async () => {}), printPdf: vi.fn(async () => {}) };
  return { snapshot, runtime, notice: vi.fn(), dispose };
}
describe("export orchestration", () => {
  it("rasterizes PNG before asking for its destination and writes only through a grant", async () => {
    const s = setup(), bytes = new Uint8Array([137,80,78,71]), rasterize = vi.fn(async () => bytes);
    expect(await exportDocument("selected", "x.md", "png", s.runtime, s.notice, s.snapshot, rasterize)).toBe(true);
    expect(s.runtime.prepare).toHaveBeenCalledWith("png", "x.png");
    expect(s.runtime.writePng).toHaveBeenCalledWith("opaque", bytes); expect(s.runtime.printPdf).not.toHaveBeenCalled(); expect(s.dispose).toHaveBeenCalledOnce();
    s.runtime.prepare = vi.fn();
    expect(await exportDocument("huge", "x.md", "png", s.runtime, s.notice, s.snapshot, async () => { throw Error("上限"); })).toBe(false);
    expect(s.runtime.prepare).not.toHaveBeenCalled();
  });
  it("exports captured unsaved content through a grant without saving the source", async () => {
    const s = setup(); expect(await exportDocument("最新未保存", "folder/草稿.md", "html", s.runtime, s.notice, s.snapshot)).toBe(true);
    expect(s.snapshot).toHaveBeenCalledWith("最新未保存", "草稿.md", s.runtime.readImage);
    expect(s.runtime.prepare).toHaveBeenCalledWith("html", "草稿.html"); expect(s.runtime.writeHtml).toHaveBeenCalledWith("opaque", "<!doctype html>中文草稿"); expect(s.dispose).toHaveBeenCalledOnce(); expect(s.notice).toHaveBeenLastCalledWith("已导出：草稿.html");
  });
  it("builds a Word package with the active reading style before requesting a destination", async () => {
    const s = setup();
    expect(await exportDocument("equation", "folder/论文.md", "docx", s.runtime, s.notice, s.snapshot, undefined, "academic")).toBe(true);
    expect(s.runtime.prepare).toHaveBeenCalledWith("docx", "论文.docx");
    expect(createWordDocument).toHaveBeenCalledWith(expect.any(HTMLElement), "academic");
    expect(s.runtime.writeDocx).toHaveBeenCalledWith("opaque", new Uint8Array([80, 75, 3, 4, 1]));
    expect(s.runtime.writeHtml).not.toHaveBeenCalled(); expect(s.runtime.printPdf).not.toHaveBeenCalled();
    expect(s.dispose).toHaveBeenCalledOnce(); expect(s.notice).toHaveBeenLastCalledWith("已导出：论文.docx");
  });
  it("does not request a save destination when Word equation conversion fails", async () => {
    const s = setup(); vi.mocked(createWordDocument).mockRejectedValueOnce(new Error("公式暂不支持转为 Word 可编辑格式"));
    expect(await exportDocument("equation", "paper.md", "docx", s.runtime, s.notice, s.snapshot)).toBe(false);
    expect(s.runtime.prepare).not.toHaveBeenCalled(); expect(s.runtime.writeDocx).not.toHaveBeenCalled();
    expect(s.notice).toHaveBeenLastCalledWith("导出失败：公式暂不支持转为 Word 可编辑格式"); expect(s.dispose).toHaveBeenCalledOnce();
  });
  it("cancellation and overwrite refusal never call write or print", async () => {
    const s = setup(); s.runtime.prepare = vi.fn(async () => null);
    expect(await exportDocument("text", "x.md", "pdf", s.runtime, s.notice, s.snapshot)).toBe(false);
    expect(s.runtime.printPdf).not.toHaveBeenCalled(); expect(s.runtime.writeHtml).not.toHaveBeenCalled(); expect(s.dispose).toHaveBeenCalledOnce();
  });
  it("PDF success waits for native completion and restores snapshot", async () => {
    const s = setup(); let complete!: () => void; s.runtime.printPdf = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
    const pending = exportDocument("text", "x.md", "pdf", s.runtime, s.notice, s.snapshot);
    await vi.waitFor(() => expect(s.runtime.printPdf).toHaveBeenCalled()); expect(s.dispose).not.toHaveBeenCalled(); complete(); expect(await pending).toBe(true); expect(s.dispose).toHaveBeenCalledOnce();
  });
  it("native, write and snapshot failures surface errors and clean up", async () => {
    for (const phase of ["html", "pdf", "docx", "snapshot"] as const) {
      const s = setup(); const fail = async () => { throw new Error("保存失败"); };
      if (phase === "html") s.runtime.writeHtml = fail; if (phase === "pdf") s.runtime.printPdf = fail; if (phase === "docx") s.runtime.writeDocx = fail; if (phase === "snapshot") s.snapshot = vi.fn(fail);
      const format = phase === "pdf" ? "pdf" : phase === "docx" ? "docx" : "html";
      expect(await exportDocument("text", "x.md", format, s.runtime, s.notice, s.snapshot)).toBe(false);
      expect(s.notice).toHaveBeenLastCalledWith("导出失败：保存失败"); expect(s.dispose).toHaveBeenCalledTimes(phase === "snapshot" ? 0 : 1);
    }
  });
  it("prevents concurrent snapshot replacement", async () => {
    const s = setup(); let complete!: () => void; s.runtime.printPdf = () => new Promise(resolve => { complete = resolve; });
    const pending = exportDocument("first", "first.md", "pdf", s.runtime, s.notice, s.snapshot);
    await vi.waitFor(() => expect(s.runtime.prepare).toHaveBeenCalled());
    expect(await exportDocument("second", "second.md", "html", s.runtime, s.notice, s.snapshot)).toBe(false); expect(s.snapshot).toHaveBeenCalledTimes(1);
    complete(); await pending;
  });
});
