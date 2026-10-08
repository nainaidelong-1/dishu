/**
 * 文件树交互测试（R-06）。
 *
 * 重点在**行内编辑的状态流转**：开始新建/重命名 → 输入 → Enter 提交 / Esc 取消，
 * 以及非法名字的本地拦截。真实文件写入由 `useWorkspace.test.ts` 覆盖，
 * 这里只验证"界面把正确的信息交给了上层"。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DirEntry } from "../storage/types";
import { FileTree, type TreeEdit } from "./FileTree";

const ROOT_ENTRIES: DirEntry[] = [
  { path: "README.md", name: "README.md", kind: "file" },
  { path: "docs", name: "docs", kind: "directory" },
];
const DOCS_ENTRIES: DirEntry[] = [{ path: "docs/guide.md", name: "guide.md", kind: "file" }];

function setup(overrides: Partial<Parameters<typeof FileTree>[0]> = {}) {
  const handlers = {
    onToggle: vi.fn(),
    onOpen: vi.fn(),
    onEditChange: vi.fn(),
    onCreate: vi.fn(),
    onCreateMarkdown: vi.fn(),
    onRename: vi.fn(),
    onRemove: vi.fn(),
  };

  render(
    <FileTree
      entriesFor={(path) => (path === "" ? ROOT_ENTRIES : path === "docs" ? DOCS_ENTRIES : [])}
      isExpanded={(path) => path === "docs"}
      currentPath="README.md"
      {...handlers}
      {...overrides}
    />,
  );

  return handlers;
}

describe("FileTree · 浏览（R-03 / R-04）", () => {
  it("routes mouse and keyboard context menus to the nested entry without opening it", () => {
    const onContextMenu = vi.fn();
    const handlers = setup({ onContextMenu });
    const item = screen.getByTestId("tree-item-docs/guide.md");
    fireEvent.contextMenu(item);
    expect(onContextMenu.mock.calls[0][1]).toEqual(DOCS_ENTRIES[0]);
    fireEvent.keyDown(item, { key: "F10", shiftKey: true });
    expect(onContextMenu).toHaveBeenCalledTimes(2);
    expect(handlers.onOpen).not.toHaveBeenCalled();
  });
  it("点击文件打开、点击目录展开", () => {
    const { onOpen, onToggle } = setup();

    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    expect(onOpen).toHaveBeenCalledWith("README.md");

    fireEvent.click(screen.getByTestId("tree-item-docs"));
    expect(onToggle).toHaveBeenCalledWith("docs");
  });

  it("展开的目录会渲染子项", () => {
    setup();
    expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument();
  });
});

describe("FileTree · 新建（R-06）", () => {
  it("没有编辑状态时不渲染输入框", () => {
    setup();
    expect(screen.queryByTestId("tree-create-input")).toBeNull();
  });

  it("新建文件：输入名字回车后把（父目录、名字、类型）交给上层", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "", entryKind: "file" } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    fireEvent.change(input, { target: { value: "notes.md" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).toHaveBeenCalledWith("", "notes.md", "file");
  });

  it("在子目录里新建时，父目录是那个子目录", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "docs", entryKind: "directory" } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    fireEvent.change(input, { target: { value: "assets" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).toHaveBeenCalledWith("docs", "assets", "directory");
  });

  it("文件夹行内操作会把该文件夹设为 Markdown 新建位置", () => {
    const { onCreateMarkdown } = setup();

    fireEvent.click(screen.getByTestId("tree-new-markdown-docs"));

    expect(onCreateMarkdown).toHaveBeenCalledWith("docs");
  });

  it("Markdown 名称没写扩展名时自动补全 .md", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "docs", entryKind: "file", markdown: true } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    expect(input).toHaveValue("新建文档.md");
    fireEvent.change(input, { target: { value: "会议记录" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).toHaveBeenCalledWith("docs", "会议记录.md", "file");
  });

  it("工作区新建入口默认补全 .md，但保留用户显式输入的其他扩展名", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "", entryKind: "file", defaultMarkdown: true } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    expect(input).toHaveValue("新建文档.md");
    expect(input).toHaveAttribute("placeholder", "文件名（默认 .md；可写 .txt 等扩展名）");
    fireEvent.change(input, { target: { value: "plain.txt" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).toHaveBeenCalledWith("", "plain.txt", "file");
  });

  it("已有 .MD 扩展名时不重复追加", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "docs", entryKind: "file", markdown: true } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    fireEvent.change(input, { target: { value: "会议记录.MD" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).toHaveBeenCalledWith("docs", "会议记录.MD", "file");
  });

  it("Markdown 名称为空时仍按空名拦截，不创建名为 .md 的隐藏文件", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "docs", entryKind: "file", markdown: true } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("tree-create-input-error")).toHaveTextContent("名字不能为空");
  });

  it("非法名字在本地就被拦下：不提交，并给出原因", () => {
    const { onCreate } = setup({
      edit: { kind: "create", parent: "", entryKind: "file" } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    fireEvent.change(input, { target: { value: "a/b.md" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("tree-create-input-error")).toHaveTextContent("路径分隔符");
  });

  it("Esc 取消编辑（不提交任何东西）", () => {
    const { onCreate, onEditChange } = setup({
      edit: { kind: "create", parent: "", entryKind: "file" } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-create-input");
    fireEvent.change(input, { target: { value: "notes.md" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onCreate).not.toHaveBeenCalled();
    expect(onEditChange).toHaveBeenCalledWith(null);
  });

  it("失焦等同取消（避免留下一个悬空的输入框）", () => {
    const { onCreate, onEditChange } = setup({
      edit: { kind: "create", parent: "", entryKind: "file" } satisfies TreeEdit,
    });

    fireEvent.blur(screen.getByTestId("tree-create-input"));

    expect(onCreate).not.toHaveBeenCalled();
    expect(onEditChange).toHaveBeenCalledWith(null);
  });
});

describe("FileTree · 重命名与删除（R-06）", () => {
  it("点重命名按钮进入行内编辑，且预填原名", () => {
    const { onEditChange } = setup();

    fireEvent.click(screen.getByTestId("tree-rename-README.md"));
    expect(onEditChange).toHaveBeenCalledWith({
      kind: "rename",
      path: "README.md",
      currentName: "README.md",
    });
  });

  it("重命名提交时把新名字交给上层", () => {
    const { onRename } = setup({
      edit: { kind: "rename", path: "README.md", currentName: "README.md" } satisfies TreeEdit,
    });

    const input = screen.getByTestId("tree-rename-input");
    expect(input).toHaveValue("README.md");

    fireEvent.change(input, { target: { value: "GUIDE.md" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onRename).toHaveBeenCalledWith("README.md", "GUIDE.md");
  });

  it("重命名时那一行不再渲染普通按钮（避免点错又触发打开）", () => {
    setup({ edit: { kind: "rename", path: "README.md", currentName: "README.md" } });
    expect(screen.queryByTestId("tree-item-README.md")).toBeNull();
  });

  it("点删除按钮把路径交给上层（确认对话框在上层）", () => {
    const { onRemove } = setup();

    fireEvent.click(screen.getByTestId("tree-remove-docs"));
    expect(onRemove).toHaveBeenCalledWith("docs");
  });

  it("没有提供回调时不渲染操作按钮（保持组件可复用）", () => {
    setup({ onCreateMarkdown: undefined, onRename: undefined, onRemove: undefined });

    expect(screen.queryByTestId("tree-new-markdown-docs")).toBeNull();
    expect(screen.queryByTestId("tree-rename-README.md")).toBeNull();
    expect(screen.queryByTestId("tree-remove-README.md")).toBeNull();
  });
});
