/**
 * 工具栏测试（R-38）。
 *
 * 要验证的是"按钮把正确的命令交出去"，以及两个容易被忽略的细节：
 * 当前格式要显示出来（否则用户不知道按下去会发生什么）、菜单要能收起。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EditorToolbar } from "./EditorToolbar";

function setup(headingLevel: Parameters<typeof EditorToolbar>[0]["headingLevel"] = 0, compact = false, embedded = false) {
  const onCommand = vi.fn();
  render(<EditorToolbar headingLevel={headingLevel} compact={compact} embedded={embedded} onCommand={onCommand} />);
  return { onCommand };
}

describe("EditorToolbar", () => {
  it("紧凑图标按钮保留清楚的名称、提示和格式命令", () => {
    setup(0, true, true);
    for (const [label, glyph] of [["加粗", "bold"], ["斜体", "italic"], ["下划线", "underline"], ["链接", "link"]]) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveAttribute("title");
      expect(button).toHaveClass("toolbar-icon-button");
      expect(button.querySelector("svg")).toHaveAttribute("data-icon", glyph);
      expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("合并工具栏时保留格式按钮并省去额外的快捷键提示", () => {
    setup(0, false, true);
    expect(screen.getByRole("toolbar", { name: "文字格式" })).toHaveClass("editor-toolbar--embedded");
    expect(screen.getByTestId("format-menu")).toBeInTheDocument();
    expect(screen.getByTestId("insert-menu")).toBeInTheDocument();
    expect(screen.getByTestId("format-bold")).toBeInTheDocument();
    expect(screen.queryByText("Ctrl+Alt+M")).toBeNull();
  });

  it("按钮上显示当前行的格式", () => {
    setup(2);
    expect(screen.getByTestId("format-menu")).toHaveTextContent("格式：标题 2");
  });

  it("正文行显示「正文」", () => {
    setup(0);
    expect(screen.getByTestId("format-menu")).toHaveTextContent("格式：正文");
  });

  it("展开格式菜单，当前级别被标记，点击后抛出对应命令并收起", () => {
    const { onCommand } = setup(1);

    fireEvent.click(screen.getByTestId("format-menu"));
    expect(screen.getByTestId("heading-1")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("heading-3")).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByTestId("heading-3"));
    expect(onCommand).toHaveBeenCalledWith({ type: "heading", level: 3 });
    // 菜单收起
    expect(screen.queryByTestId("heading-3")).toBeNull();
  });

  it("下拉触发器公开展开状态，当前行格式保留 radio 语义", () => {
    setup(2);
    const trigger = screen.getByTestId("format-menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitemradio", { name: "标题 2" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "标题 1" })).toHaveAttribute("aria-checked", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu", { name: "标题格式" })).toBeNull();
  });

  it("可以还原为正文（level 0）", () => {
    const { onCommand } = setup(3);
    fireEvent.click(screen.getByTestId("format-menu"));
    fireEvent.click(screen.getByTestId("heading-0"));
    expect(onCommand).toHaveBeenCalledWith({ type: "heading", level: 0 });
  });

  it("插入菜单里的每一项都抛出正确的命令", () => {
    const { onCommand } = setup();

    const cases: Array<[string, string]> = [
      ["insert-mathBlock", "mathBlock"],
      ["insert-inlineMath", "inlineMath"],
      ["insert-table", "table"],
      ["insert-codeBlock", "codeBlock"],
      ["insert-quote", "quote"],
      ["insert-taskList", "taskList"],
      ["insert-link", "link"],
      ["insert-image", "image"],
      ["insert-horizontalRule", "horizontalRule"],
    ];

    for (const [testId, type] of cases) {
      fireEvent.click(screen.getByTestId("insert-menu"));
      fireEvent.click(screen.getByTestId(testId));
      expect(onCommand, testId).toHaveBeenLastCalledWith({ type });
    }
  });

  it("加粗/斜体/链接是独立按钮，各抛各的命令", () => {
    const { onCommand } = setup();

    fireEvent.click(screen.getByTestId("format-bold"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "wrap", marker: "**" });

    fireEvent.click(screen.getByTestId("format-italic"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "wrap", marker: "*" });

    fireEvent.click(screen.getByTestId("format-link"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "link" });
  });

  it("下划线命令可从工具栏执行", () => {
    const { onCommand } = setup();
    fireEvent.click(screen.getByTestId("format-underline"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "wrapTag", tag: "u" });
  });

  it("预览模式保留文字格式工具并隐藏源码结构操作", () => {
    setup(0, true);
    expect(screen.getByTestId("format-underline")).toBeInTheDocument();
    expect(screen.getByTestId("text-style-menu")).toBeInTheDocument();
    expect(screen.queryByTestId("format-menu")).toBeNull();
    expect(screen.queryByTestId("insert-menu")).toBeNull();
  });

  it("文字样式面板支持字号、语义色板、自定义颜色与高亮", () => {
    const { onCommand } = setup();
    fireEvent.click(screen.getByTestId("text-style-menu"));
    expect(screen.getByRole("dialog", { name: "文字样式" })).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("format-font-size"), { target: { value: "24" } });
    expect(onCommand).toHaveBeenLastCalledWith({ type: "textStyle", property: "font-size", value: "24px" });
    expect(screen.getByTestId("text-style-popover")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("format-color-blue"));
    expect(onCommand).toHaveBeenLastCalledWith({
      type: "textStyle", property: "color", value: "light-dark(#0b57d0, #a8c7fa)",
    });

    fireEvent.change(screen.getByTestId("format-color-custom"), { target: { value: "#123456" } });
    expect(onCommand).toHaveBeenLastCalledWith({ type: "textStyle", property: "color", value: "#123456" });

    fireEvent.click(screen.getByTestId("format-color-reset"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "textStyle", property: "color", value: null });

    fireEvent.click(screen.getByTestId("format-highlight"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "wrapTag", tag: "mark" });
  });

  it("Esc 收起菜单", () => {
    setup();
    fireEvent.click(screen.getByTestId("insert-menu"));
    expect(screen.getByTestId("insert-mathBlock")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("insert-mathBlock")).toBeNull();
  });

  it("再次点击同一个按钮也收起菜单（切换行为）", () => {
    setup();
    fireEvent.click(screen.getByTestId("format-menu"));
    expect(screen.getByTestId("heading-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("format-menu"));
    expect(screen.queryByTestId("heading-1")).toBeNull();
  });

  it("提示行告知常用快捷键（R-25 的可发现性）", () => {
    setup();
    expect(screen.getByTestId("editor-toolbar")).toHaveTextContent("Ctrl+Alt+M");
    expect(screen.getByTestId("editor-toolbar")).toHaveTextContent("Ctrl+1");
  });
});
