import { useEffect } from "react";

// Only application controls opt in. Reading text and the editor never follow the pointer.
const SURFACES = [
  "[data-motion-surface]", ".btn", ".document-tab-visual", ".document-tab-close",
  ".document-panel-action", ".tree-item", ".tree-action", ".outline-item",
  ".context-menu-item", ".view-menu-item", ".toolbar-menu-item", ".theme-choice",
  ".quick-results button", ".workspace-group-toggle",
].join(",");

/** One delegated listener and one DOM update per frame, independent of React renders. */
export function installSurfaceMotion(owner: Document = document): () => void {
  const view = owner.defaultView;
  if (!view) return () => {};
  const reduced = view.matchMedia("(prefers-reduced-motion: reduce)");
  const hover = view.matchMedia("(hover: hover) and (pointer: fine)");
  const root = owner.documentElement;
  const previousMode = root.dataset.interfaceMotion;
  let active: HTMLElement | null = null;
  let frame: number | null = null;
  let pending: { surface: HTMLElement; x: number; y: number } | null = null;

  const resetSurface = (surface: HTMLElement): void => {
    delete surface.dataset.motionHover;
    surface.style.removeProperty("--motion-x");
    surface.style.removeProperty("--motion-y");
  };
  const clear = (): void => {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    pending = null;
    if (active) resetSurface(active);
    active = null;
  };
  const updateMode = (): void => {
    clear();
    root.dataset.interfaceMotion = reduced.matches ? "reduced" : hover.matches ? "full" : "static";
  };
  const onMove = (event: PointerEvent): void => {
    if (reduced.matches || !hover.matches || event.pointerType !== "mouse" || event.buttons !== 0) {
      clear();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const surface = target?.closest<HTMLElement>(SURFACES) ?? null;
    if (!surface || surface.closest(":disabled, [aria-disabled='true'], .is-dragging")) {
      clear();
      return;
    }
    pending = { surface, x: event.clientX, y: event.clientY };
    if (frame !== null) return;
    frame = view.requestAnimationFrame(() => {
      frame = null;
      const point = pending;
      pending = null;
      if (!point || !point.surface.isConnected) { clear(); return; }
      if (active && active !== point.surface) resetSurface(active);
      active = point.surface;
      const bounds = active.getBoundingClientRect();
      active.style.setProperty("--motion-x", `${Math.round(Math.max(0, Math.min(bounds.width, point.x - bounds.left)))}px`);
      active.style.setProperty("--motion-y", `${Math.round(Math.max(0, Math.min(bounds.height, point.y - bounds.top)))}px`);
      active.dataset.motionHover = "true";
    });
  };
  const onOut = (event: PointerEvent): void => {
    if (!event.relatedTarget || (active && !(event.relatedTarget instanceof Node && active.contains(event.relatedTarget)))) clear();
  };
  updateMode();
  owner.addEventListener("pointermove", onMove, { passive: true });
  owner.addEventListener("pointerout", onOut, { passive: true });
  owner.addEventListener("pointerdown", clear, { passive: true });
  owner.addEventListener("pointercancel", clear, { passive: true });
  owner.addEventListener("scroll", clear, { capture: true, passive: true });
  owner.addEventListener("visibilitychange", clear);
  view.addEventListener("blur", clear);
  view.addEventListener("resize", clear);
  reduced.addEventListener("change", updateMode);
  hover.addEventListener("change", updateMode);
  return () => {
    clear();
    owner.removeEventListener("pointermove", onMove);
    owner.removeEventListener("pointerout", onOut);
    owner.removeEventListener("pointerdown", clear);
    owner.removeEventListener("pointercancel", clear);
    owner.removeEventListener("scroll", clear, true);
    owner.removeEventListener("visibilitychange", clear);
    view.removeEventListener("blur", clear);
    view.removeEventListener("resize", clear);
    reduced.removeEventListener("change", updateMode);
    hover.removeEventListener("change", updateMode);
    if (previousMode === undefined) delete root.dataset.interfaceMotion;
    else root.dataset.interfaceMotion = previousMode;
  };
}

export function useSurfaceMotion(): void {
  useEffect(() => installSurfaceMotion(), []);
}
