import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installSurfaceMotion } from "./surfaceMotion";

let dispose: (() => void) | undefined;
let fixture: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>;
let reduced: MediaQueryList;
let hover: MediaQueryList;

function media(query: string, initial: boolean): MediaQueryList {
  return Object.assign(new EventTarget(), { media: query, matches: initial }) as unknown as MediaQueryList;
}
function move(target: Element, options: { x?: number; y?: number; type?: string; buttons?: number } = {}): void {
  const event = new MouseEvent("pointermove", { bubbles: true, clientX: options.x ?? 40, clientY: options.y ?? 35, buttons: options.buttons ?? 0 });
  Object.defineProperty(event, "pointerType", { value: options.type ?? "mouse" });
  target.dispatchEvent(event);
}
function flush(): void {
  const current = [...frames.values()]; frames.clear();
  current.forEach(callback => callback(0));
}
function button(label: string, className = "btn"): HTMLButtonElement {
  const element = document.createElement("button");
  element.className = className; element.textContent = label; fixture.append(element);
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({ x: 10, y: 20, left: 10, top: 20, width: 100, height: 30, right: 110, bottom: 50, toJSON: () => ({}) });
  return element;
}

beforeEach(() => {
  fixture = document.createElement("div"); document.body.append(fixture);
  frames = new Map(); let id = 0;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { frames.set(++id, callback); return id; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(id => { frames.delete(id); });
  reduced = media("reduce", false); hover = media("hover", true);
  vi.spyOn(window, "matchMedia").mockImplementation(query => query.includes("reduced") ? reduced : hover);
  dispose = installSurfaceMotion();
});
afterEach(() => { dispose?.(); fixture.remove(); });

describe("surface motion", () => {
  it("只在动画帧中写入最新坐标，不为每次移动触发布局", () => {
    const target = button("搜索");
    move(target, { x: 15, y: 22 }); move(target, { x: 90, y: 42 });
    expect(frames.size).toBe(1);
    expect(target.getBoundingClientRect).not.toHaveBeenCalled();
    flush();
    expect(target.style.getPropertyValue("--motion-x")).toBe("80px");
    expect(target.style.getPropertyValue("--motion-y")).toBe("22px");
    expect(target.dataset.motionHover).toBe("true");
    expect(target.getBoundingClientRect).toHaveBeenCalledTimes(1);
  });
  it("在不同控件间切换后清理前一个光晕，离开界面清除当前光晕", () => {
    const first = button("一"); const second = button("二");
    move(first); flush(); move(second); flush();
    expect(first.dataset.motionHover).toBeUndefined();
    expect(first.style.getPropertyValue("--motion-x")).toBe("");
    expect(second.dataset.motionHover).toBe("true");
    fixture.dispatchEvent(new MouseEvent("pointerout", { bubbles: true }));
    expect(second.dataset.motionHover).toBeUndefined();
  });
  it("从 SVG 子节点定位最接近的控件并钳制坐标", () => {
    const target = button("图标");
    const child = document.createElementNS("http://www.w3.org/2000/svg", "svg"); target.append(child);
    move(child, { x: 150, y: 0 }); flush();
    expect(target.style.getPropertyValue("--motion-x")).toBe("100px");
    expect(target.style.getPropertyValue("--motion-y")).toBe("0px");
  });
  it("正文与未选择的元素没有悬浮光晕", () => {
    const text = document.createElement("p"); text.textContent = "正文"; fixture.append(text);
    move(text); flush();
    expect(text.dataset.motionHover).toBeUndefined(); expect(frames.size).toBe(0);
  });
  it("禁用、触屏与按住鼠标拖拽不触发光晕", () => {
    const target = button("禁用"); target.disabled = true;
    move(target); flush(); expect(target.dataset.motionHover).toBeUndefined();
    target.disabled = false;
    move(target, { type: "touch" }); flush(); expect(target.dataset.motionHover).toBeUndefined();
    move(target, { buttons: 1 }); flush(); expect(target.dataset.motionHover).toBeUndefined();
    target.classList.add("is-dragging"); move(target); flush(); expect(target.dataset.motionHover).toBeUndefined();
  });
  it("减少动画和粗指针偏好实时生效并取消待执行帧", () => {
    const target = button("一"); move(target);
    Object.assign(reduced, { matches: true }); reduced.dispatchEvent(new Event("change"));
    flush(); expect(target.dataset.motionHover).toBeUndefined();
    expect(document.documentElement.dataset.interfaceMotion).toBe("reduced");
    Object.assign(reduced, { matches: false }); reduced.dispatchEvent(new Event("change"));
    Object.assign(hover, { matches: false }); hover.dispatchEvent(new Event("change"));
    move(target); flush(); expect(target.dataset.motionHover).toBeUndefined();
    expect(document.documentElement.dataset.interfaceMotion).toBe("static");
  });
  it("按下、滚动、失焦和窗口大小变化会清除光晕", () => {
    const target = button("一");
    for (const [owner, name] of [[document, "pointerdown"], [document, "scroll"], [window, "blur"], [window, "resize"]] as const) {
      move(target); flush(); expect(target.dataset.motionHover).toBe("true");
      owner.dispatchEvent(new Event(name)); expect(target.dataset.motionHover).toBeUndefined();
    }
  });
  it("已移除节点不会在下一帧重新激活动效", () => {
    const target = button("一"); move(target); target.remove(); flush();
    expect(target.dataset.motionHover).toBeUndefined(); expect(frames.size).toBe(0);
  });
  it("卸载取消动画帧、移除监听器并还原根元素", () => {
    const target = button("一"); move(target); flush(); move(target);
    dispose?.(); dispose = undefined;
    expect(frames.size).toBe(0); expect(target.dataset.motionHover).toBeUndefined();
    expect(document.documentElement.dataset.interfaceMotion).toBeUndefined();
    move(target); flush(); expect(target.dataset.motionHover).toBeUndefined();
  });
});
