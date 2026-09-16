/**
 * 分屏分隔条测试（R-36）。
 *
 * 分两层：
 *   - **纯函数**（比例夹取、指针→比例换算、列定义生成）——jsdom 量不到真实布局，
 *     所以把几何计算抽出来用合成矩形验证；
 *   - **组件行为**（a11y 属性、双击复位、方向键调整、非主键不启动拖动）。
 *
 * 真实的拖拽（指针捕获 + 布局变化）由端到端在真实浏览器里覆盖。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  MAX_SPLIT_RATIO,
  MIN_SIDE_PX,
  MIN_SPLIT_RATIO,
  SplitHandle,
  clampSplitRatio,
  ratioFromPointer,
  splitColumns,
} from "./SplitHandle";

describe("clampSplitRatio", () => {
  it("夹到 [0.15, 0.85]", () => {
    expect(clampSplitRatio(0.5)).toBe(0.5);
    expect(clampSplitRatio(0)).toBe(MIN_SPLIT_RATIO);
    expect(clampSplitRatio(1)).toBe(MAX_SPLIT_RATIO);
    expect(clampSplitRatio(-3)).toBe(MIN_SPLIT_RATIO);
  });

  it("非法数值回落均分", () => {
    expect(clampSplitRatio(Number.NaN)).toBe(0.5);
    expect(clampSplitRatio(Number.POSITIVE_INFINITY)).toBe(0.5);
  });
});

describe("ratioFromPointer", () => {
  it("按容器内的相对位置换算", () => {
    const rect = { left: 100, width: 1000 };
    expect(ratioFromPointer(600, rect)).toBeCloseTo(0.5);
    expect(ratioFromPointer(700, rect)).toBeCloseTo(0.6);
  });

  it("两侧都留够最小像素宽度——窄容器里可用区间自动收窄", () => {
    // 容器只有 600px：minSide 240px → 比例被限制在 [0.4, 0.6]
    const rect = { left: 0, width: 600 };
    expect(ratioFromPointer(0, rect)).toBeCloseTo(MIN_SIDE_PX / 600);
    expect(ratioFromPointer(600, rect)).toBeCloseTo(1 - MIN_SIDE_PX / 600);
    expect(ratioFromPointer(300, rect)).toBeCloseTo(0.5);
  });

  it("容器窄到放不下两侧最小宽度时退回均分", () => {
    expect(ratioFromPointer(10, { left: 0, width: 300 })).toBe(0.5);
  });

  it("容器宽度为 0（未布局）时不崩", () => {
    expect(ratioFromPointer(10, { left: 0, width: 0 })).toBe(0.5);
  });
});

describe("splitColumns", () => {
  it("生成三列定义，中间是分隔条", () => {
    expect(splitColumns(0.5)).toBe(
      "minmax(0, 0.5fr) var(--split-handle-w) minmax(0, 0.5fr)",
    );
    expect(splitColumns(0.7)).toBe(
      "minmax(0, 0.7fr) var(--split-handle-w) minmax(0, 0.3fr)",
    );
  });

  it("越界比例先夹取再生成", () => {
    expect(splitColumns(3)).toBe(
      `minmax(0, ${MAX_SPLIT_RATIO}fr) var(--split-handle-w) minmax(0, 0.15fr)`,
    );
  });

  it("浮点尾数不泄漏进 CSS（1 - 0.7 会算出 0.30000000000000004）", () => {
    expect(splitColumns(0.7)).not.toContain("0000000");
    expect(splitColumns(0.7)).toBe("minmax(0, 0.7fr) var(--split-handle-w) minmax(0, 0.3fr)");
  });
});

describe("SplitHandle 组件", () => {
  function setup(ratio = 0.5) {
    const container = document.createElement("div");
    document.body.append(container);
    const containerRef = { current: container };
    const onChange = vi.fn();
    render(<SplitHandle containerRef={containerRef} ratio={ratio} onChange={onChange} />);
    return { onChange, container };
  }

  it("是可访问的竖直分隔条，并暴露当前比例", () => {
    setup(0.35);
    const handle = screen.getByTestId("split-handle");
    expect(handle).toHaveAttribute("role", "separator");
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    expect(handle).toHaveAttribute("aria-valuenow", "35");
  });

  it("双击复位为均分", () => {
    const { onChange } = setup(0.3);
    fireEvent.doubleClick(screen.getByTestId("split-handle"));
    expect(onChange).toHaveBeenCalledWith(0.5);
  });

  it("方向键微调，且不会越界", () => {
    const { onChange } = setup(0.5);
    const handle = screen.getByTestId("split-handle");

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith(0.48);

    fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(0.6);

    // 已在边界上继续按，仍然夹在范围内
    const { onChange: onChangeMin } = setup(MIN_SPLIT_RATIO);
    fireEvent.keyDown(screen.getAllByTestId("split-handle")[1], { key: "ArrowLeft" });
    expect(onChangeMin).toHaveBeenLastCalledWith(MIN_SPLIT_RATIO);
  });

  it("其它按键不触发调整", () => {
    const { onChange } = setup(0.5);
    fireEvent.keyDown(screen.getByTestId("split-handle"), { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("非主键按下不进入拖动状态", () => {
    const { container } = setup(0.5);
    fireEvent.pointerDown(screen.getByTestId("split-handle"), { button: 2, pointerId: 1 });
    expect(container.classList.contains("is-resizing")).toBe(false);
  });
});
