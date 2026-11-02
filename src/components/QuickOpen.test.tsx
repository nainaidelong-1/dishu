import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryStorageProvider } from "../storage/memory";
import { fuzzyMatch, indexFiles, QuickOpen } from "./QuickOpen";
import { DEFAULT_SETTINGS, parseSettings } from "../settings/settings";

describe("P0 navigation and settings", () => {
  it("fuzzy matching preserves character order and ignores case", () => {
    expect(fuzzyMatch("docs/ReadMe.md", "rdm")).toBe(true);
    expect(fuzzyMatch("docs/ReadMe.md", "zrd")).toBe(false);
    expect(fuzzyMatch("中文说明.md", "中明")).toBe(true);
  });
  it("indexes nested files across roots without requiring expanded trees", async () => {
    const provider = new MemoryStorageProvider({ "docs/deep/a.md": "a", "b.txt": "b" });
    const result = await indexFiles([{ root: "a", name: "A" }, { root: "b", name: "B" }], () => provider);
    expect(result).toHaveLength(4);
    expect(result.filter(item => item.path === "docs/deep/a.md")).toHaveLength(2);
    expect(await indexFiles([{ root: "a", name: "A" }], () => provider, () => true)).toEqual([]);
  });
  it("filters and opens a keyboard-selected result", async () => {
    const provider = new MemoryStorageProvider({ "docs/ReadMe.md": "a", "other.md": "b", "ReadMe.txt": "c" });
    const onOpen = vi.fn();
    const onClose = vi.fn();
    render(<QuickOpen roots={[{ root: "a", name: "A" }]} providerFor={() => provider} onlyMarkdown onOpen={onOpen} onClose={onClose} />);
    await screen.findByRole("button", { name: "A/docs/ReadMe.md" });
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "rdm" } });
    expect(screen.queryByRole("button", { name: "A/ReadMe.txt" })).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith({ root: "a", path: "docs/ReadMe.md", label: "A/docs/ReadMe.md" });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
  it("shows a useful empty state and keyboard hints without opening a missing result", async () => {
    const provider = new MemoryStorageProvider({ "a.md": "a" });
    const onOpen = vi.fn();
    render(<QuickOpen roots={[{ root: "a", name: "A" }]} providerFor={() => provider} onlyMarkdown onOpen={onOpen} onClose={vi.fn()} />);
    await screen.findByRole("button", { name: "A/a.md" });
    const input = screen.getByRole("textbox", { name: "搜索文件名" });
    fireEvent.change(input, { target: { value: "missing" } });
    expect(screen.getByTestId("quick-empty")).toHaveTextContent("没有找到匹配的文件");
    expect(screen.getByRole("status")).toHaveTextContent("0 个文件");
    expect(screen.getByText("打开", { exact: false, selector: ".quick-footer span" })).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onOpen).not.toHaveBeenCalled();
  });
  it("marks exactly one keyboard-selected result and opens it", async () => {
    const provider = new MemoryStorageProvider({ "a.md": "a", "b.md": "b" });
    const onOpen = vi.fn();
    render(<QuickOpen roots={[{ root: "a", name: "A" }]} providerFor={() => provider} onlyMarkdown onOpen={onOpen} onClose={vi.fn()} />);
    const first = await screen.findByRole("button", { name: "A/a.md" });
    const second = screen.getByRole("button", { name: "A/b.md" });
    expect(first).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "ArrowDown" });
    expect(first).not.toHaveAttribute("aria-current");
    expect(second).toHaveAttribute("aria-current", "true");
    expect(document.querySelectorAll(".quick-results [aria-current=true]")).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith({ root: "a", path: "b.md", label: "A/b.md" });
  });
  it("migrates old settings and validates added values", () => {
    expect(parseSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ tabSize: 999, lineHeight: -4, verticalSplit: true, showTree: false, treeSort: "modified" })).toMatchObject({ tabSize: 8, lineHeight: 1.2, verticalSplit: true, sidebarVisible: false, sidebarPanel: "outline", treeSort: "modified" });
    expect(parseSettings({ lineHeight: NaN, tabSize: null, showOutline: "false" })).toMatchObject({ lineHeight: 1.8, tabSize: 2, sidebarPanel: "files" });
  });
  it("鼠标移动和键盘选择保持同步，Enter打开当前高亮文件", async () => {
    const provider = new MemoryStorageProvider({ "docs/a.md": "a", "b.md": "b" });
    const onOpen = vi.fn();
    render(<QuickOpen roots={[{ root: "a", name: "A" }]} providerFor={() => provider} onlyMarkdown onOpen={onOpen} onClose={vi.fn()} />);
    const target = await screen.findByRole("button", { name: "A/docs/a.md" });
    expect(target.querySelector(".quick-file-name")).toHaveTextContent("a.md");
    expect(target.querySelector(".quick-file-location")).toHaveTextContent("A/docs");
    const event = new MouseEvent("pointermove", { bubbles: true });
    Object.defineProperty(event, "pointerType", { value: "mouse" }); fireEvent(target, event);
    expect(target).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith({ root: "a", path: "docs/a.md", label: "A/docs/a.md" });
  });
});
