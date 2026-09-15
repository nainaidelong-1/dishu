/**
 * 大纲组件测试（R-22）。
 *
 * 数据来自预览渲染后的真实 DOM（见 PreviewPane 的 onHeadings），
 * 这里验证的是展示层：层级缩进、点击回调、空态提示。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Outline } from "./Outline";

describe("Outline", () => {
  it("渲染标题列表并按层级缩进", () => {
    render(
      <Outline
        headings={[
          { id: "a", text: "第一章", level: 1 },
          { id: "b", text: "小节", level: 2 },
          { id: "c", text: "另一章", level: 1 },
        ]}
        onSelect={vi.fn()}
      />,
    );

    const items = screen.getAllByRole("button");
    expect(items).toHaveLength(3);
    const indentOf = (index: number) =>
      Number(getComputedStyle(items[index]).paddingLeft.replace("px", ""));
    expect(indentOf(1)).toBeGreaterThan(indentOf(0));
    expect(indentOf(2)).toBe(indentOf(0));
  });

  it("点击回调对应的 id", () => {
    const onSelect = vi.fn();
    render(<Outline headings={[{ id: "abc", text: "标题", level: 1 }]} onSelect={onSelect} />);

    fireEvent.click(screen.getByText("标题"));
    expect(onSelect).toHaveBeenCalledWith("abc");
  });

  it("没有标题时给出提示而不是空白", () => {
    render(<Outline headings={[]} onSelect={vi.fn()} />);
    expect(screen.getByText("本文档没有标题")).toBeInTheDocument();
  });

  it("标题过长时截断显示，完整内容放在 title 里", () => {
    render(
      <Outline headings={[{ id: "x", text: "很长".repeat(40), level: 1 }]} onSelect={vi.fn()} />,
    );
    const item = screen.getByRole("button");
    expect(item).toHaveAttribute("title");
  });
});
