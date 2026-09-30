import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenuProvider, isContextMenuKey, useContextMenu, type ContextMenuItem } from "./ContextMenu";

function Harness({ action = vi.fn() }: { action?: () => void }) {
  const open = useContextMenu();
  const items: ContextMenuItem[] = [
    { id: "first", label: "打开", onSelect: action },
    { id: "disabled", label: "不可用", disabled: true, onSelect: action },
    { separator: true },
    { id: "last", label: "删除", danger: true, onSelect: action },
  ];
  return <><button onContextMenu={event => open?.(event, "测试菜单", items, "README.md")}
    onKeyDown={event => { if (isContextMenuKey(event)) open?.(event, "测试菜单", items); }}>目标</button>
    <button onContextMenu={event => open?.(event, "另一菜单", items)}>另一个目标</button>
    <input aria-label="外部输入" /></>;
}
function setup(action?: () => void) { render(<ContextMenuProvider><Harness action={action} /></ContextMenuProvider>); }
function open() { fireEvent.contextMenu(screen.getByRole("button", { name: "目标" }), { clientX: 30, clientY: 40 }); }
afterEach(() => vi.restoreAllMocks());

describe("ContextMenu", () => {
  it("uses a body portal and focuses the first available action", () => {
    setup(); open();
    expect(screen.getByRole("menu", { name: "测试菜单" }).parentElement).toBe(document.body);
    expect(screen.getByRole("menuitem", { name: "打开" })).toHaveFocus();
    expect(screen.getByRole("menuitem", { name: "不可用" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "删除" })).toHaveClass("context-menu-item--danger");
    expect(screen.getByRole("menu")).toHaveTextContent("README.md");
  });
  it("navigates with arrows, skips disabled actions, and supports Home/End", () => {
    setup(); open();
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "删除" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "打开" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(screen.getByRole("menuitem", { name: "删除" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Home" });
    expect(screen.getByRole("menuitem", { name: "打开" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(screen.getByRole("menuitem", { name: "删除" })).toHaveFocus();
  });
  it("Escape restores the trigger focus without performing an action", () => {
    const action = vi.fn(); setup(action); open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "目标" })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
  });
  it.each([{ key: "ContextMenu" }, { key: "F10", shiftKey: true }])("opens using $key", keys => {
    setup();
    fireEvent.keyDown(screen.getByRole("button", { name: "目标" }), keys);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
  it("dismisses on an outside pointer without taking focus from the new target", () => {
    setup(); open();
    const input = screen.getByRole("textbox");
    input.focus();
    fireEvent.pointerDown(input);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(input).toHaveFocus();
  });
  it("runs actions once and replaces the menu when right clicking another target", () => {
    const action = vi.fn(); setup(action); open();
    fireEvent.contextMenu(screen.getByRole("button", { name: "另一个目标" }), { clientX: 100, clientY: 90 });
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    expect(screen.getByRole("menu")).toHaveAccessibleName("另一菜单");
    fireEvent.click(screen.getByRole("menuitem", { name: "打开" }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("clamps the menu inside the window and dismisses after outside scrolling", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(180);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 240, height: 180, left: 0, top: 0, right: 240, bottom: 180, x: 0, y: 0, toJSON: () => ({}) });
    setup();
    fireEvent.contextMenu(screen.getByRole("button", { name: "目标" }), { clientX: window.innerWidth, clientY: window.innerHeight });
    expect(screen.getByRole("menu")).toHaveStyle({ left: `${window.innerWidth - 248}px`, top: `${window.innerHeight - 188}px` });
    fireEvent.scroll(screen.getByRole("menu"));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.scroll(document);
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("使用最终尺寸定位，不受进入动画的缩放边界影响", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(180);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 230, height: 172, left: 0, top: 0, right: 230, bottom: 172, x: 0, y: 0, toJSON: () => ({}) });
    setup();
    fireEvent.contextMenu(screen.getByRole("button", { name: "目标" }), { clientX: window.innerWidth, clientY: window.innerHeight });
    expect(screen.getByRole("menu")).toHaveStyle({ left: `${window.innerWidth - 248}px`, top: `${window.innerHeight - 188}px` });
  });
});
