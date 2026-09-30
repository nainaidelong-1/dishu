import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText, fullDocumentPath } from "./clipboard";

afterEach(() => vi.unstubAllGlobals());
describe("context clipboard actions", () => {
  it("confirms only after the actual write resolves", async () => {
    let finish!: () => void;
    const writeText = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const notice = vi.fn();
    const pending = copyText("  原文\n", notice, "路径已复制");
    expect(notice).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith("  原文\n");
    finish();
    expect(await pending).toBe(true);
    expect(notice).toHaveBeenCalledWith("路径已复制");
  });
  it("reports denied permissions without claiming success", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) } });
    const notice = vi.fn();
    expect(await copyText("内容", notice)).toBe(false);
    expect(notice).toHaveBeenCalledWith(expect.stringContaining("剪贴板访问被拒绝"));
  });
  it("handles an unavailable clipboard", async () => {
    vi.stubGlobal("navigator", {});
    const notice = vi.fn();
    expect(await copyText("内容", notice)).toBe(false);
    expect(notice).toHaveBeenCalledWith(expect.stringContaining("复制失败"));
  });
  it.each([
    ["D:\\文档\\", "docs/示例.md", "D:\\文档\\docs\\示例.md"],
    ["D:/文档", "README.md", "D:\\文档\\README.md"],
    ["\\\\server\\share", "a/b.md", "\\\\server\\share\\a\\b.md"],
    ["memory://sample-workspace", "docs/guide.md", "memory://sample-workspace/docs/guide.md"],
  ])("joins %s and %s", (root, path, expected) => expect(fullDocumentPath(root, path)).toBe(expected));
});
