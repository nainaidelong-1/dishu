import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InterfaceHints, placeInterfaceHint } from "./InterfaceHints";

function pointer(element: Element, name = "pointerover", type = "mouse", relatedTarget: Node | null = null) {
  const event = new MouseEvent(name, { bubbles: true, relatedTarget });
  Object.defineProperty(event, "pointerType", { value: type });
  fireEvent(element, event);
}
function advance(ms = 220) { act(() => vi.advanceTimersByTime(ms)); }
function setup() {
  return render(<><button data-ui-hint="搜索文档" data-ui-shortcut="Ctrl P" aria-describedby="existing">搜索</button>
    <button data-ui-hint="设置" aria-expanded="false">设置</button><InterfaceHints /></>);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("InterfaceHints", () => {
  it("短暂划过不显示，停留后显示功能与快捷键并关联可访问描述", () => {
    setup(); const button = screen.getByText("搜索");
    pointer(button); advance(219); expect(screen.queryByRole("tooltip")).toBeNull();
    advance(1); expect(screen.getByRole("tooltip")).toHaveTextContent("搜索文档Ctrl P");
    expect(button.getAttribute("aria-describedby")).toContain(screen.getByRole("tooltip").id);
    pointer(button, "pointerout"); advance(120);
    expect(screen.queryByRole("tooltip")).toBeNull(); expect(button).toHaveAttribute("aria-describedby", "existing");
  });
  it("移到提示上可以继续阅读，离开后收起", () => {
    setup(); const button = screen.getByText("搜索"); pointer(button); advance();
    const tip = screen.getByRole("tooltip"); pointer(button, "pointerout", "mouse", tip); pointer(tip);
    advance(200); expect(tip).toBeInTheDocument();
    pointer(tip, "pointerout"); advance(120); expect(screen.queryByRole("tooltip")).toBeNull();
  });
  it("显示前离开又返回仍能显示，SVG内部移动不闪烁", () => {
    setup(); const button = screen.getByText("搜索");
    const child = document.createElementNS("http://www.w3.org/2000/svg", "svg"); button.append(child);
    pointer(child); advance(100); pointer(button, "pointerout"); advance(50); pointer(child); advance();
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    pointer(child, "pointerout", "mouse", button); advance(200); expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });
  it("触屏、禁用和已展开的菜单不显示提示", () => {
    setup(); const button = screen.getByText("搜索");
    pointer(button, "pointerover", "touch"); advance(); expect(screen.queryByRole("tooltip")).toBeNull();
    button.setAttribute("disabled", ""); pointer(button); advance(); expect(screen.queryByRole("tooltip")).toBeNull();
    const settings = screen.getByText("设置"); settings.setAttribute("aria-expanded", "true");
    pointer(settings); advance(); expect(screen.queryByRole("tooltip")).toBeNull();
  });
  it("点击、Escape、滚动、窗口缩放和失焦均清除提示", () => {
    setup(); const button = screen.getByText("搜索");
    for (const dismiss of [() => fireEvent.pointerDown(button), () => fireEvent.keyDown(document, { key: "Escape" }),
      () => fireEvent.scroll(window), () => fireEvent.resize(window), () => fireEvent.blur(window)]) {
      pointer(button); advance(); expect(screen.getByRole("tooltip")).toBeInTheDocument();
      dismiss(); expect(screen.queryByRole("tooltip")).toBeNull();
    }
  });
  it("移入禁用或已展开控件清理旧提示，拖拽经过不产生提示", () => {
    setup(); const search = screen.getByText("搜索"); const settings = screen.getByText("设置");
    pointer(search); advance(); expect(screen.getByRole("tooltip")).toBeInTheDocument();
    settings.setAttribute("disabled", ""); pointer(search, "pointerout", "mouse", settings); pointer(settings); advance(200);
    expect(screen.queryByRole("tooltip")).toBeNull();
    settings.removeAttribute("disabled"); pointer(search); advance();
    settings.setAttribute("aria-expanded", "true"); pointer(settings); advance(); expect(screen.queryByRole("tooltip")).toBeNull();
    const drag = new MouseEvent("pointerover", { bubbles: true, buttons: 1 });
    Object.defineProperty(drag, "pointerType", { value: "mouse" }); fireEvent(search, drag); advance();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
  it("正文内部移动不产生退出计时器，也不取消随后显示的控件提示", () => {
    setup(); const text = document.createElement("p"); document.body.append(text);
    pointer(text, "pointerout"); pointer(text, "pointerout"); expect(vi.getTimerCount()).toBe(0);
    pointer(screen.getByText("搜索")); advance(); expect(screen.getByRole("tooltip")).toBeInTheDocument();
    text.remove();
  });
  it("键盘聚焦立即显示，点击聚焦不留下提示", () => {
    setup(); const button = screen.getByText("搜索");
    fireEvent.focusIn(button); advance(0); expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.focusOut(button); expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerDown(button); fireEvent.focusIn(button); advance(); expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.keyDown(document, { key: "Tab" }); fireEvent.focusIn(button); advance(0); expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });
  it("切换目标不会把旧目标计时结果显示到新目标", () => {
    setup(); pointer(screen.getByText("搜索")); advance(100); pointer(screen.getByText("设置")); advance();
    expect(screen.getByRole("tooltip")).toHaveTextContent("设置");
    expect(screen.getByText("搜索")).toHaveAttribute("aria-describedby", "existing");
  });
  it("卸载清理计时器和临时描述，保留其它描述", () => {
    const view = setup(); const button = screen.getByText("搜索"); pointer(button); advance();
    button.setAttribute("aria-describedby", `${button.getAttribute("aria-describedby")} later`);
    view.unmount(); expect(button).toHaveAttribute("aria-describedby", "existing later"); expect(vi.getTimerCount()).toBe(0);
  });
});

describe("placeInterfaceHint", () => {
  it("左右屏边钳制位置，底部空间不足时置于控件上方", () => {
    expect(placeInterfaceHint({ left: 0, right: 30, width: 30, top: 10, bottom: 40 }, 180, 36, { width: 480, height: 600 })).toEqual({ left: 12, top: 48, placement: "bottom" });
    expect(placeInterfaceHint({ left: 450, right: 480, width: 30, top: 550, bottom: 580 }, 180, 36, { width: 480, height: 600 })).toEqual({ left: 288, top: 506, placement: "top" });
  });
});
