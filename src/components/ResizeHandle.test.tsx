/**
 * 面板尺寸手柄测试（R-39）。
 *
 * 与 R-36 的分隔条同样的分层：几何计算（纯函数）与键盘/双击行为在 jsdom 里测，
 * **真实的指针拖拽**交给端到端（jsdom 没有指针捕获，也没有真实布局）。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ResizeHandle, clampSize, sizeFromPointer } from "./ResizeHandle";

describe("clampSize", () => {
  it("夹在上下限之间", () => {
    expect(clampSize(300, 180, 480)).toBe(300);
    expect(clampSize(10, 180, 480)).toBe(180);
    expect(clampSize(9999, 180, 480)).toBe(480);
  });

  it("非法值与颠倒的区间都退回下限（不能让面板变成负宽）", () => {
    expect(clampSize(Number.NaN, 180, 480)).toBe(180);
    expect(clampSize(300, 480, 180)).toBe(480);
  });
});

describe("sizeFromPointer", () => {
  const rect = { left: 0, top: 0, width: 1200, height: 800 };

  it("竖条：尺寸 = 指针到容器左边的距离", () => {
    expect(sizeFromPointer("vertical", 320, 0, rect, 180, 480, 360)).toBe(320);
  });

  it("横条：尺寸 = 容器底边到指针的距离（往上拖变高）", () => {
    expect(sizeFromPointer("horizontal", 0, 600, rect, 120, 420, 160)).toBe(200);
    expect(sizeFromPointer("horizontal", 0, 400, rect, 120, 420, 160)).toBe(400);
  });

  it("上限同时受「另一侧至少留 otherMin」约束", () => {
    // 容器只有 600 宽、另一侧至少 360 → 侧栏最多 240（即便配置允许 480）
    const narrow = { left: 0, top: 0, width: 600, height: 800 };
    expect(sizeFromPointer("vertical", 500, 0, narrow, 180, 480, 360)).toBe(240);
  });

  it("容器比两侧下限之和还小时，退回下限而不是崩", () => {
    const tiny = { left: 0, top: 0, width: 200, height: 200 };
    expect(sizeFromPointer("vertical", 190, 0, tiny, 180, 480, 360)).toBe(180);
  });

  it("低于下限时夹回下限", () => {
    expect(sizeFromPointer("vertical", 20, 0, rect, 180, 480, 360)).toBe(180);
  });
});

describe("ResizeHandle 组件", () => {
  function setup(overrides: Partial<Parameters<typeof ResizeHandle>[0]> = {}) {
    const container = document.createElement("div");
    document.body.append(container);
    const containerRef = { current: container };
    const onCommit = vi.fn();
    render(
      <ResizeHandle
        orientation="vertical"
        containerRef={containerRef}
        cssVariable="--sidebar-w"
        value={300}
        min={180}
        max={480}
        otherMin={360}
        resetValue={272}
        label="调整工作区面板宽度"
        testId="sidebar-resize"
        onCommit={onCommit}
        {...overrides}
      />,
    );
    return { onCommit, container };
  }

  it("是可访问的分隔条并暴露当前尺寸", () => {
    setup();
    const handle = screen.getByTestId("sidebar-resize");
    expect(handle).toHaveAttribute("role", "separator");
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    expect(handle).toHaveAttribute("aria-valuenow", "300");
    expect(handle).toHaveAttribute("aria-valuemin", "180");
    expect(handle).toHaveAttribute("aria-valuemax", "480");
  });

  it("方向键调整，按 Shift 加速", () => {
    const { onCommit } = setup();
    const handle = screen.getByTestId("sidebar-resize");

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onCommit).toHaveBeenLastCalledWith(308);

    fireEvent.keyDown(handle, { key: "ArrowLeft", shiftKey: true });
    expect(onCommit).toHaveBeenLastCalledWith(268);
  });

  it("方向键不会越界", () => {
    const { onCommit } = setup({ value: 185 });
    fireEvent.keyDown(screen.getByTestId("sidebar-resize"), { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenLastCalledWith(180);
  });

  it("双击复位到默认值", () => {
    const { onCommit } = setup();
    fireEvent.doubleClick(screen.getByTestId("sidebar-resize"));
    expect(onCommit).toHaveBeenCalledWith(272);
  });

  it("非主键按下不进入拖动状态", () => {
    const { container } = setup();
    fireEvent.pointerDown(screen.getByTestId("sidebar-resize"), { button: 2, pointerId: 1 });
    expect(container.classList.contains("is-resizing")).toBe(false);
  });

  it("横条的方向键语义是「上=变大」", () => {
    const { onCommit } = setup({
      orientation: "horizontal",
      testId: "outline-resize",
      value: 200,
    });
    const handle = screen.getByTestId("outline-resize");

    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onCommit).toHaveBeenLastCalledWith(208);

    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(onCommit).toHaveBeenLastCalledWith(192);
  });

  it("其它按键不触发调整", () => {
    const { onCommit } = setup();
    fireEvent.keyDown(screen.getByTestId("sidebar-resize"), { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
  });
});
