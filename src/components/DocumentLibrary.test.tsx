import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DocumentLibrary, type DocumentLibraryProps } from "./DocumentLibrary";
import { emptyArchiveState, type DocumentDraft, type DocumentVersion } from "../workspace/documentArchive";

const draft: DocumentDraft = { id: "draft", owner: "window-a", root: "D:/notes", path: "folder/topic.md", text: "draft text", baselineText: "saved text",
  baselineEncoding: "utf-8", encoding: "utf-8", eol: "lf", mtimeMs: 10, updatedAt: 100 };
const version: DocumentVersion = { id: "old", root: "D:/notes", path: "folder/topic.md", text: "old text", encoding: "gbk", eol: "crlf", createdAt: 100, kind: "before-save" };
function mount(overrides: Partial<DocumentLibraryProps> = {}) {
  const props: DocumentLibraryProps = { state: emptyArchiveState(), onOpen: vi.fn(), onRestoreDraft: vi.fn(), onDiscardDraft: vi.fn(), onRestoreVersion: vi.fn(), ...overrides };
  return { ...render(<DocumentLibrary {...props} />), props };
}
describe("DocumentLibrary", () => {
  it("starts with navigation metadata when there is no draft, and keeps its compact empty state", () => {
    mount();
    expect(screen.getByText("还没有关闭的标签")).toBeInTheDocument();
    expect(screen.getByText("Ctrl + Shift + T")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers recovery and a bounded source comparison without writing or deleting automatically", () => {
    const { props } = mount({ state: { ...emptyArchiveState(), drafts: [draft] }, currentOwner: "window-a", onDownloadDraft: vi.fn() });
    expect(screen.getByText("当前窗口")).toBeInTheDocument();
    expect(screen.getByText("D:/notes", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看草稿源码：folder/topic.md" }));
    expect(screen.getByLabelText("草稿源码")).toHaveTextContent("draft text");
    fireEvent.click(screen.getByRole("button", { name: "另存源码（UTF-8）：folder/topic.md" }));
    expect(props.onDownloadDraft).toHaveBeenCalledExactlyOnceWith(draft);
    fireEvent.click(screen.getByRole("button", { name: "恢复草稿：folder/topic.md" }));
    expect(props.onRestoreDraft).toHaveBeenCalledExactlyOnceWith(draft);
    expect(props.onDiscardDraft).not.toHaveBeenCalled();
  });

  it("identifies another window and requires an explicit second action to remove its backup", () => {
    const { props } = mount({ state: { ...emptyArchiveState(), drafts: [draft] }, currentOwner: "window-b" });
    expect(screen.getByText("其他窗口或上次会话")).toBeInTheDocument();
    expect(screen.queryByText(/window-a/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "删除草稿备份：folder/topic.md" }));
    expect(props.onDiscardDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(props.onDiscardDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "删除草稿备份：folder/topic.md" }));
    fireEvent.click(screen.getByRole("button", { name: "确认删除此备份" }));
    expect(props.onDiscardDraft).toHaveBeenCalledExactlyOnceWith(draft);
  });

  it("opens recent and closed files via callbacks that preserve the record identity", () => {
    const recent = { id: "r", root: "D:/notes", path: "one.md", updatedAt: 20 };
    const closed = { id: "c", root: "E:/notes", path: "two.md", updatedAt: 30 };
    const { props } = mount({ state: { ...emptyArchiveState(), recent: [recent], closed: [closed] } });
    fireEvent.click(screen.getByRole("button", { name: "打开最近文件：one.md" }));
    expect(props.onOpen).toHaveBeenLastCalledWith(recent);
    fireEvent.click(screen.getByRole("button", { name: "恢复关闭标签：two.md" }));
    expect(props.onOpen).toHaveBeenLastCalledWith(closed);
  });

  it("filters versions to the current document and compares/restores the selected full version", () => {
    const { props } = mount({ state: { ...emptyArchiveState(), versions: [version, { ...version, id: "foreign", root: "E:/notes", text: "foreign" }] },
      current: { root: "d:\\NOTES", path: "FOLDER/topic.md", text: "current text" } });
    fireEvent.click(screen.getByRole("button", { name: "历史版本" }));
    expect(within(screen.getByRole("list", { name: "版本列表" })).getAllByRole("button")).toHaveLength(1);
    expect(screen.getByLabelText("历史版本源码")).toHaveTextContent("old text");
    expect(screen.getByLabelText("当前内容源码")).toHaveTextContent("current text");
    fireEvent.click(screen.getByRole("button", { name: "恢复此版本" }));
    expect(props.onRestoreVersion).toHaveBeenCalledExactlyOnceWith(version);
  });

  it("allows restoring an encoding-only version whose text matches the current document", () => {
    const { props } = mount({ state: { ...emptyArchiveState(), versions: [version] }, current: { root: version.root, path: version.path, text: version.text } });
    fireEvent.click(screen.getByRole("button", { name: "历史版本" }));
    expect(screen.getByText("与当前正文一致")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "恢复此版本" }));
    expect(props.onRestoreVersion).toHaveBeenCalledExactlyOnceWith(version);
  });

  it("does not keep a previously selected version visible after switching documents", () => {
    const { props, rerender } = mount({ state: { ...emptyArchiveState(), versions: [version] }, current: { root: version.root, path: version.path, text: "current" } });
    fireEvent.click(screen.getByRole("button", { name: "历史版本" }));
    rerender(<DocumentLibrary {...props} current={{ root: "D:/notes", path: "new.md", text: "new" }} />);
    expect(screen.queryByRole("button", { name: "恢复此版本" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("历史版本源码")).not.toBeInTheDocument();
  });

  it("shows storage failures and disables mutation controls during restoration", () => {
    const { props } = mount({ state: { ...emptyArchiveState(), drafts: [draft] }, error: "本地存储空间不足", busy: true });
    expect(screen.getByRole("alert")).toHaveTextContent("本地存储空间不足");
    expect(screen.getByRole("button", { name: "恢复草稿：folder/topic.md" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "恢复草稿：folder/topic.md" }));
    expect(props.onRestoreDraft).not.toHaveBeenCalled();
  });

  it("truncates only the comparison display, retaining the complete recovery payload", () => {
    const large = { ...draft, text: `${"x\n".repeat(1001)}last-line` };
    const { props } = mount({ state: { ...emptyArchiveState(), drafts: [large] } });
    fireEvent.click(screen.getByRole("button", { name: "查看草稿源码：folder/topic.md" }));
    expect(screen.getByText(/对比仅显示前/)).toBeInTheDocument();
    expect(screen.getByLabelText("草稿源码")).not.toHaveTextContent("last-line");
    fireEvent.click(screen.getByRole("button", { name: "恢复草稿：folder/topic.md" }));
    expect(props.onRestoreDraft).toHaveBeenCalledExactlyOnceWith(large);
  });
});
