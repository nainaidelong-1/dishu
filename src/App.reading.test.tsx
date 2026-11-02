import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import { SAMPLE_WORKSPACE } from "./storage/environment";
import { MemoryStorageProvider } from "./storage/memory";
import { DEFAULT_DOCUMENT_VIEW, DOCUMENT_LAYOUT_KEY } from "./workspace/documentTabs";
import { SETTINGS_KEY } from "./settings/settings";
import { READING_STATE_KEY, addReadingBookmark, emptyReadingState, getReadingPosition, loadReadingState, putReadingPosition, saveReadingState } from "./workspace/readingState";
import { previewReadingOffset } from "./workspace/readingDom";

vi.mock("./components/SourceEditor", () => import("./test/FakeSourceEditor"));
const reference = { root: "memory://sample-workspace", path: "README.md" };
async function open(): Promise<HTMLTextAreaElement> {
  fireEvent.click(screen.getByTestId("open-workspace"));
  fireEvent.click(await screen.findByTestId("tree-item-README.md"));
  return screen.findByTestId("editor") as Promise<HTMLTextAreaElement>;
}
function select(editor: HTMLTextAreaElement, offset: number): void {
  fireEvent.focus(editor);
  editor.setSelectionRange(offset, offset);
  fireEvent.keyUp(editor, { key: "ArrowRight" });
}
describe("App reading library", () => {
  beforeEach(() => {
    for (const key of [READING_STATE_KEY, DOCUMENT_LAYOUT_KEY, SETTINGS_KEY]) localStorage.removeItem(key);
  });
  it("adds, deduplicates, renames and deletes bookmarks without editing the document", async () => {
    render(<App />); const editor = await open();
    const initial = editor.value;
    select(editor, initial.indexOf("## 图片渲染"));
    fireEvent.click(screen.getByTestId("add-bookmark"));
    expect(screen.getByRole("region", { name: "书签列表" })).toBeInTheDocument();
    expect(loadReadingState().bookmarks).toHaveLength(1);
    fireEvent.keyDown(window, { key: "B", ctrlKey: true, shiftKey: true });
    expect(loadReadingState().bookmarks).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /修改书签名称/ }));
    const input = screen.getByRole("textbox", { name: /修改书签名称/ });
    fireEvent.change(input, { target: { value: "重要图片" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(loadReadingState().bookmarks[0].label).toBe("重要图片");
    expect(editor.value).toBe(initial);
    expect(screen.getByTestId("save")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "删除书签：重要图片" }));
    expect(loadReadingState().bookmarks).toHaveLength(0);
  });
  it("restores a closed document's selection on reopening", async () => {
    render(<App />); const editor = await open();
    const offset = editor.value.indexOf("## 图片渲染");
    select(editor, offset);
    expect(getReadingPosition(loadReadingState(), reference)?.view.selection.from).toBe(offset);
    fireEvent.click(screen.getByRole("button", { name: "关闭 README.md" }));
    await waitFor(() => expect(screen.queryByTestId("editor")).toBeNull());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    const reopened = await screen.findByTestId("editor") as HTMLTextAreaElement;
    fireEvent.focus(reopened);
    expect(reopened.selectionStart).toBe(offset);
  });
  it("uses the visible preview for bookmarks after deleting and recreating a source-focused path", async () => {
    const replacement = "First replacement paragraph.\n\nVisible replacement paragraph.\n";
    const visibleOffset = replacement.indexOf("Visible replacement paragraph.");
    const createFile = MemoryStorageProvider.prototype.createFile;
    const createSpy = vi.spyOn(MemoryStorageProvider.prototype, "createFile").mockImplementation(function (this: MemoryStorageProvider, path, text) {
      return createFile.call(this, path, path === reference.path ? replacement : text);
    });
    render(<App />);
    const original = await open();
    select(original, 0);
    expect(getReadingPosition(loadReadingState(), reference)?.view.selection.from).toBe(0);

    fireEvent.click(screen.getByTestId("tree-remove-README.md"));
    fireEvent.click(await screen.findByRole("button", { name: "移到回收站" }));
    await waitFor(() => {
      expect(screen.queryByTestId("tree-item-README.md")).toBeNull();
      expect(screen.queryByTestId("editor")).toBeNull();
    });
    expect(getReadingPosition(loadReadingState(), reference)).toBeNull();

    fireEvent.click(screen.getByTestId("new-file"));
    const nameInput = screen.getByTestId("tree-create-input");
    fireEvent.change(nameInput, { target: { value: reference.path } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    const recreated = await screen.findByTestId("editor") as HTMLTextAreaElement;
    await waitFor(() => expect(recreated.value).toBe(replacement));
    expect(createSpy).toHaveBeenCalledWith(reference.path);
    expect(recreated.selectionStart).toBe(0);
    await screen.findByText("Visible replacement paragraph.");
    const preview = screen.getByTestId("preview");
    expect(preview.querySelector(`[data-source-start="${visibleOffset}"]`)).not.toBeNull();

    const bounds = HTMLElement.prototype.getBoundingClientRect;
    const rectangle = (top: number, height: number): DOMRect => ({ x: 0, y: top, top, bottom: top + height, left: 0, right: 600, width: 600, height, toJSON: () => ({}) });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === preview) return rectangle(100, 400);
      if (preview.contains(this) && this.hasAttribute("data-source-start")) {
        return rectangle(Number(this.getAttribute("data-source-start")) >= visibleOffset ? 120 : -100, 30);
      }
      return bounds.call(this);
    });
    expect(previewReadingOffset(preview, 0)).toBe(visibleOffset);
    // Leave the new document untouched: focusing its source would replace the stale surface and mask the regression.
    fireEvent.click(screen.getByTestId("add-bookmark"));
    const bookmarks = loadReadingState().bookmarks;
    expect(bookmarks).toHaveLength(1);
    expect(bookmarks[0]).toMatchObject({ ...reference, anchor: { offset: visibleOffset, line: 3 } });
    expect(recreated.selectionStart).toBe(0);
  });
  it("relocates an old reading anchor when disk text has changed", async () => {
    const text = SAMPLE_WORKSPACE[reference.path]; const old = "新增旧行\n" + text;
    const offset = old.indexOf("## 图片渲染");
    saveReadingState(putReadingPosition(emptyReadingState(), reference, old,
      { ...DEFAULT_DOCUMENT_VIEW, mode: "source", selection: { from: offset, to: offset }, sourceScrollTop: 700 }));
    render(<App />); const editor = await open(); fireEvent.focus(editor);
    expect(editor.selectionStart).toBe(text.indexOf("## 图片渲染"));
    expect(getReadingPosition(loadReadingState(), reference)?.view.sourceScrollTop).toBe(0);
  });
  it("reads another window's newer bookmarks immediately before mutation", async () => {
    render(<App />); const editor = await open();
    const remote = addReadingBookmark(loadReadingState(), reference, editor.value, editor.value.indexOf("## 图片渲染"), "另一个窗口");
    saveReadingState(remote.state);
    select(editor, 0); fireEvent.click(screen.getByTestId("add-bookmark"));
    expect(loadReadingState().bookmarks.map(bookmark => bookmark.label)).toContain("另一个窗口");
    expect(loadReadingState().bookmarks).toHaveLength(2);
    const changed = { ...loadReadingState(), bookmarks: [] };
    saveReadingState(changed);
    fireEvent(window, new StorageEvent("storage", { key: READING_STATE_KEY }));
    expect(screen.queryByRole("button", { name: "打开书签：另一个窗口" })).toBeNull();
  });
  it("keeps session bookmarks usable after consecutive quota failures", async () => {
    render(<App />); const editor = await open();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === READING_STATE_KEY) throw new DOMException("quota", "QuotaExceededError");
      original.call(this, key, value);
    });
    select(editor, 0); fireEvent.click(screen.getByTestId("add-bookmark"));
    select(editor, editor.value.indexOf("## 图片渲染")); fireEvent.click(screen.getByTestId("add-bookmark"));
    expect(screen.getAllByRole("button", { name: /打开书签：/ })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: /删除书签：/ })[0]);
    expect(screen.getAllByRole("button", { name: /打开书签：/ })).toHaveLength(1);
  });
  it("retains bookmarks when a root is removed from the application", async () => {
    render(<App />); await open(); fireEvent.click(screen.getByTestId("add-bookmark"));
    fireEvent.click(screen.getByTestId("sidebar-tab-files"));
    fireEvent.click(screen.getByRole("button", { name: "从程序中移除 sample-workspace" }));
    await waitFor(() => expect(screen.queryByTestId("tree-item-README.md")).toBeNull());
    expect(loadReadingState().bookmarks).toHaveLength(1);
  });
  it("ignores corrupt storage and continues to open files", async () => {
    localStorage.setItem(READING_STATE_KEY, "{bad json");
    render(<App />); const editor = await open();
    expect(editor.value).toContain("示例工作区");
    fireEvent.click(screen.getByTestId("add-bookmark"));
    expect(loadReadingState().bookmarks).toHaveLength(1);
  });
  it("never overwrites a future-version reading record", async () => {
    const future = JSON.stringify({ version: 2, important: "future format" });
    localStorage.setItem(READING_STATE_KEY, future);
    render(<App />); const editor = await open();
    select(editor, 0); fireEvent.click(screen.getByTestId("add-bookmark"));
    expect(screen.getAllByRole("button", { name: /打开书签：/ })).toHaveLength(1);
    expect(localStorage.getItem(READING_STATE_KEY)).toBe(future);
  });
  it("shows bookmark management for headingless documents", async () => {
    render(<App />); const editor = await open();
    fireEvent.change(editor, { target: { value: "没有标题的普通段落", selectionStart: 0, selectionEnd: 0 } });
    fireEvent.click(screen.getByTestId("add-bookmark"));
    expect(screen.getByRole("region", { name: "书签列表" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /打开书签：/ })).toHaveLength(1);
  });
  it("stores baseline-only automatic anchors while a draft is dirty", async () => {
    render(<App />); const editor = await open();
    const secret = "尚未保存并准备丢弃的独特片段";
    fireEvent.change(editor, { target: { value: secret, selectionStart: 5, selectionEnd: 5 } });
    select(editor, 5);
    const stored = localStorage.getItem(READING_STATE_KEY)!;
    expect(stored).not.toContain(secret);
    expect(getReadingPosition(loadReadingState(), reference)?.textLength).toBe(SAMPLE_WORKSPACE[reference.path].length);
  });
});
