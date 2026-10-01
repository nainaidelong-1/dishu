import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Bookmark } from "../workspace/readingState";
import { BookmarksPanel, type BookmarksPanelProps } from "./BookmarksPanel";

function bookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return { id: "bookmark-1", root: "D:/notes", path: "research/report.md", label: "返回论证",
    anchor: { offset: 120, line: 8, context: "下一段的内容" }, createdAt: 1, ...overrides };
}

function mount(overrides: Partial<BookmarksPanelProps> = {}) {
  const props: BookmarksPanelProps = { bookmarks: [bookmark()], loadedRoots: ["D:/notes"],
    onOpen: vi.fn(), onRename: vi.fn(), onRemove: vi.fn(), onAdd: vi.fn(), ...overrides };
  return { ...render(<BookmarksPanel {...props} />), props };
}

function rename(label = "返回论证") {
  fireEvent.click(screen.getByRole("button", { name: `修改书签名称：${label}` }));
  return screen.getByRole("textbox", { name: `修改书签名称：${label}` });
}

describe("BookmarksPanel", () => {
  it("offers a compact empty state and an explicit add action", () => {
    const { props } = mount({ bookmarks: [] });
    expect(screen.getByText("还没有阅读书签")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "添加当前位置书签" }));
    expect(props.onAdd).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("omits the add action when the active document cannot be bookmarked", () => {
    mount({ bookmarks: [], onAdd: undefined });
    expect(screen.queryByRole("button", { name: "添加当前位置书签" })).not.toBeInTheDocument();
  });

  it("shows the label, file, relative path, root, target line and native jump control", () => {
    const item = bookmark();
    const { props } = mount({ bookmarks: [item] });
    expect(screen.getByText("report.md")).toBeInTheDocument();
    expect(screen.getByText("research/report.md")).toBeInTheDocument();
    expect(screen.getByText("D:/notes")).toBeInTheDocument();
    expect(screen.getByText("第 8 行")).toBeInTheDocument();
    const jump = screen.getByRole("button", { name: "打开书签：返回论证" });
    expect(jump).toHaveAttribute("type", "button");
    expect(jump.tabIndex).toBe(0);
    jump.focus();
    expect(jump).toHaveFocus();
    fireEvent.click(jump);
    expect(props.onOpen).toHaveBeenCalledExactlyOnceWith(item);
  });

  it("groups by document identity, merging Windows spelling variants without mixing roots", () => {
    mount({ bookmarks: [bookmark(), bookmark({ id: "second", root: "d:\\NOTES\\", path: "RESEARCH\\REPORT.md", label: "下一节" }),
      bookmark({ id: "third", root: "E:/notes", label: "其他资料" })], loadedRoots: ["d:\\notes\\", "E:/notes"] });
    expect(document.querySelectorAll(".bookmark-document")).toHaveLength(2);
    const first = screen.getByRole("list", { name: "D:/notes / research/report.md 的书签" });
    expect(within(first).getAllByRole("button", { name: /^打开书签/ })).toHaveLength(2);
    const second = screen.getByRole("list", { name: "E:/notes / research/report.md 的书签" });
    expect(within(second).getByRole("button", { name: "打开书签：其他资料" })).toBeInTheDocument();
  });

  it("hides unloaded directories without deleting their bookmarks and restores them on reload", () => {
    const second = bookmark({ id: "hidden", root: "E:/archive", label: "存档" });
    const { props, rerender } = mount({ bookmarks: [bookmark(), second] });
    expect(screen.queryByRole("button", { name: "打开书签：存档" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("另有 1 个书签，重新加载对应目录后可查看");
    expect(props.onRemove).not.toHaveBeenCalled();
    rerender(<BookmarksPanel {...props} loadedRoots={["D:/notes", "E:/archive"]} />);
    expect(screen.getByRole("button", { name: "打开书签：存档" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("focuses and selects the name, trims Enter submission, and submits only once", () => {
    const { props } = mount();
    const input = rename();
    expect(input).toHaveFocus();
    expect((input as HTMLInputElement).selectionStart).toBe(0);
    expect((input as HTMLInputElement).selectionEnd).toBe("返回论证".length);
    expect(input).toHaveAttribute("maxlength", "80");
    fireEvent.change(input, { target: { value: "  新的名字  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith("bookmark-1", "新的名字");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("commits on blur and clamps a programmatic value to the 80 character limit", () => {
    const { props } = mount();
    const input = rename();
    fireEvent.change(input, { target: { value: "x".repeat(120) } });
    expect(input).toHaveValue("x".repeat(80));
    fireEvent.blur(input);
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith("bookmark-1", "x".repeat(80));
  });

  it("cancels with Escape even if blur follows", () => {
    const { props } = mount();
    const input = rename();
    fireEvent.change(input, { target: { value: "取消的内容" } });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(props.onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("does not submit blank or unchanged names", () => {
    const { props } = mount();
    const empty = rename();
    fireEvent.change(empty, { target: { value: "   " } });
    fireEvent.keyDown(empty, { key: "Enter" });
    expect(props.onRename).not.toHaveBeenCalled();
    const unchanged = rename();
    fireEvent.blur(unchanged);
    expect(props.onRename).not.toHaveBeenCalled();
  });

  it("deletes an item being renamed without first committing its unfinished draft", () => {
    const { props } = mount();
    const input = rename();
    fireEvent.change(input, { target: { value: "不应提交" } });
    const remove = screen.getByRole("button", { name: "删除书签：返回论证" });
    expect(fireEvent.pointerDown(remove)).toBe(false);
    fireEvent.click(remove);
    fireEvent.blur(input);
    expect(props.onRemove).toHaveBeenCalledExactlyOnceWith("bookmark-1");
    expect(props.onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("cancels an edit when another window removes the bookmark", () => {
    const { props, rerender } = mount();
    const input = rename();
    fireEvent.change(input, { target: { value: "旧的编辑" } });
    rerender(<BookmarksPanel {...props} bookmarks={[]} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.blur(input);
    expect(props.onRename).not.toHaveBeenCalled();
  });

  it("cancels stale edits when bookmark props change instead of overwriting an external rename", () => {
    const { props, rerender } = mount();
    const input = rename();
    fireEvent.change(input, { target: { value: "旧的编辑" } });
    rerender(<BookmarksPanel {...props} bookmarks={[bookmark({ label: "外部修改" })]} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "打开书签：外部修改" })).toBeInTheDocument();
    fireEvent.blur(input);
    expect(props.onRename).not.toHaveBeenCalled();
  });

  it("cancels editing when its root is unloaded and keeps the hidden reminder", () => {
    const { props, rerender } = mount();
    const input = rename();
    fireEvent.change(input, { target: { value: "未加载目录" } });
    rerender(<BookmarksPanel {...props} loadedRoots={[]} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("另有 1 个书签");
    fireEvent.blur(input);
    expect(props.onRename).not.toHaveBeenCalled();
    expect(props.onRemove).not.toHaveBeenCalled();
  });
});
