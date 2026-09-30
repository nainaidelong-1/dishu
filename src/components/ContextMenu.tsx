import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState,
  type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";

export type ContextMenuItem = {
  id: string;
  label: string;
  icon?: IconName;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onSelect(): void;
} | { separator: true };
export type ContextMenuTrigger = MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>;
type OpenMenu = (event: ContextMenuTrigger, label: string, items: ContextMenuItem[], title?: string) => void;
interface MenuRequest {
  x: number;
  y: number;
  label: string;
  title?: string;
  items: ContextMenuItem[];
  trigger: HTMLElement;
}
const MenuContext = createContext<OpenMenu | null>(null);
export const useContextMenu = () => useContext(MenuContext);
export function isContextMenuKey(event: KeyboardEvent<HTMLElement>): boolean {
  return event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");
}

/** One menu for the whole window. Opening a new target replaces the previous menu. */
export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<MenuRequest | null>(null);
  const open = useCallback<OpenMenu>((event, label, items, title) => {
    event.preventDefault();
    event.stopPropagation();
    const target = event.target instanceof Element ? event.target : event.currentTarget;
    const trigger = target.closest<HTMLElement>('button, a[href], [tabindex], [contenteditable="true"]') ?? event.currentTarget;
    const bounds = trigger.getBoundingClientRect();
    const pointer = "clientX" in event && (event.clientX !== 0 || event.clientY !== 0);
    setRequest({ x: pointer ? event.clientX : bounds.left + 8, y: pointer ? event.clientY : bounds.bottom,
      label, items, title, trigger });
  }, []);
  const close = useCallback((restoreFocus: boolean) => {
    if (restoreFocus && request?.trigger.isConnected) request.trigger.focus({ preventScroll: true });
    setRequest(null);
  }, [request]);
  return <MenuContext.Provider value={open}>
    {children}
    {request ? <ContextMenu key={`${request.label}-${request.x}-${request.y}`} request={request} onClose={close} /> : null}
  </MenuContext.Provider>;
}

function ContextMenu({ request, onClose }: { request: MenuRequest; onClose(restoreFocus: boolean): void }) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: request.x, top: request.y });
  const enabledButtons = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    // Entry scaling changes visual bounds. Clamp using the final, untransformed box.
    setPosition({ left: Math.max(8, Math.min(request.x, window.innerWidth - menu.offsetWidth - 8)),
      top: Math.max(8, Math.min(request.y, window.innerHeight - menu.offsetHeight - 8)) });
    enabledButtons()[0]?.focus({ preventScroll: true });
  }, [request]);
  useEffect(() => {
    const outside = (event: Event) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) onClose(false);
    };
    const scroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      onClose(false);
    };
    const dismiss = () => onClose(false);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("contextmenu", outside, true);
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("contextmenu", outside, true);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [onClose]);
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === "Escape" || event.key === "Tab") {
      onClose(true);
      if (event.key === "Escape") event.preventDefault();
      return;
    }
    const buttons = enabledButtons();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: number | undefined;
    if (event.key === "ArrowDown") next = (index + 1) % buttons.length;
    if (event.key === "ArrowUp") next = (index - 1 + buttons.length) % buttons.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = buttons.length - 1;
    if (next !== undefined) { event.preventDefault(); buttons[next]?.focus(); }
  };
  return createPortal(<div ref={menuRef} className="context-menu" role="menu" aria-label={request.label}
    data-testid="context-menu" style={position} onKeyDown={keyDown} onContextMenu={event => event.preventDefault()}>
    {request.title ? <div className="context-menu-title" title={request.title}>{request.title}</div> : null}
    {request.items.map((item, index) => "separator" in item
      ? <div className="context-menu-separator" role="separator" key={`separator-${index}`} />
      : <button key={item.id} type="button" role="menuitem" tabIndex={-1} disabled={item.disabled}
        className={`context-menu-item${item.danger ? " context-menu-item--danger" : ""}`}
        aria-label={item.label} onClick={() => { onClose(true); item.onSelect(); }}>
        <span className="context-menu-icon">{item.icon ? <Icon name={item.icon} size={15} /> : null}</span>
        <span>{item.label}</span>
        {item.shortcut ? <kbd aria-hidden="true">{item.shortcut}</kbd> : null}
      </button>)}
  </div>, document.body);
}
