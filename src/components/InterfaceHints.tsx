import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Hint = { anchor: HTMLElement; label: string; shortcut?: string };

/** Keep the help above overlays and inside the window, even in a narrow split pane. */
export function placeInterfaceHint(
  anchor: Pick<DOMRect, "left" | "right" | "top" | "bottom" | "width">,
  width: number, height: number, viewport: { width: number; height: number },
) {
  const margin = 12;
  const placement = anchor.bottom + 8 + height <= viewport.height - margin ? "bottom" : "top";
  return {
    left: Math.max(margin, Math.min(anchor.left + anchor.width / 2 - width / 2, viewport.width - width - margin)),
    top: Math.max(margin, Math.min(placement === "bottom" ? anchor.bottom + 8 : anchor.top - height - 8, viewport.height - height - margin)),
    placement,
  };
}

/** Delegation keeps buttons, native selects and tab drag targets free of layout wrappers. */
export function InterfaceHints() {
  const id = useId();
  const [hint, setHint] = useState<Hint | null>(null);
  const [position, setPosition] = useState<ReturnType<typeof placeInterfaceHint> | null>(null);
  const tip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined;
    let leaving: ReturnType<typeof setTimeout> | undefined;
    let anchor: HTMLElement | null = null;
    let keyboard = true;
    let source: "pointer" | "focus" = "pointer";
    let shown = false;
    const cancelTimers = () => { clearTimeout(pending); clearTimeout(leaving); pending = undefined; leaving = undefined; };
    const hide = () => { cancelTimers(); anchor = null; shown = false; setHint(null); setPosition(null); };
    const target = (node: EventTarget | null) => node instanceof Element ? node.closest<HTMLElement>("[data-ui-hint]") : null;
    const blocked = (element: HTMLElement) => !element.isConnected || element.matches(":disabled, [aria-disabled='true'], [aria-expanded='true']") || element.closest("[hidden], [inert]") !== null;
    const show = (element: HTMLElement, method: "pointer" | "focus") => {
      if (blocked(element)) { hide(); return; }
      clearTimeout(leaving);
      if (anchor === element && (pending !== undefined || shown)) return;
      hide();
      anchor = element;
      source = method;
      pending = setTimeout(() => {
        pending = undefined;
        if (anchor !== element || blocked(element)) return;
        shown = true;
        setHint({ anchor: element, label: element.dataset.uiHint!, shortcut: element.dataset.uiShortcut });
      }, method === "focus" ? 0 : 220);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.buttons !== 0) return;
      if (event.target instanceof Element && event.target.closest("[data-ui-tooltip]")) { clearTimeout(leaving); return; }
      const element = target(event.target);
      if (element) show(element, "pointer");
    };
    const out = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || source === "focus" || !anchor) return;
      if (anchor?.contains(event.relatedTarget as Node | null)) return;
      const fromTip = event.target instanceof Element && event.target.closest("[data-ui-tooltip]");
      if (target(event.target) === anchor || fromTip) {
        clearTimeout(pending);
        pending = undefined;
        clearTimeout(leaving);
        leaving = setTimeout(hide, 120);
      }
    };
    const focus = (event: FocusEvent) => {
      const element = target(event.target);
      if (keyboard && element) show(element, "focus");
    };
    const blur = (event: FocusEvent) => { if (anchor?.contains(event.target as Node) && !anchor.contains(event.relatedTarget as Node | null)) hide(); };
    const down = () => { keyboard = false; hide(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Tab") keyboard = true; hide(); };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("blur", hide);
    return () => {
      cancelTimers();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);

  useLayoutEffect(() => {
    if (!hint || !tip.current) return;
    const bounds = tip.current.getBoundingClientRect();
    setPosition(placeInterfaceHint(hint.anchor.getBoundingClientRect(), bounds.width, bounds.height, { width: window.innerWidth, height: window.innerHeight }));
    const previous = hint.anchor.getAttribute("aria-describedby");
    hint.anchor.setAttribute("aria-describedby", [previous, id].filter(Boolean).join(" "));
    return () => {
      // Remove only our own description; another overlay may have added its own.
      const remaining = hint.anchor.getAttribute("aria-describedby")?.split(/\s+/).filter(value => value !== id).join(" ");
      if (remaining) hint.anchor.setAttribute("aria-describedby", remaining);
      else hint.anchor.removeAttribute("aria-describedby");
    };
  }, [hint, id]);

  return hint ? createPortal(
    <div ref={tip} id={id} role="tooltip" className="ui-tooltip" data-ui-tooltip data-placement={position?.placement}
      style={{ left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? "visible" : "hidden" }}>
      <span className="ui-tooltip-label">{hint.label}</span>
      {hint.shortcut ? <kbd>{hint.shortcut}</kbd> : null}
    </div>, document.body,
  ) : null;
}
