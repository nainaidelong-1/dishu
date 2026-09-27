import type { DocumentLayout, DocumentPaneId, DocumentSplitEdge } from "./documentTabs";

export type DocumentTabDropIntent =
  | { kind: "insert"; paneId: DocumentPaneId; index: number }
  | { kind: "panel"; paneId: DocumentPaneId; position: DocumentSplitEdge | "center" }
  | null;

export function splitEdgeAtPoint(element: HTMLElement, clientX: number, clientY: number): DocumentSplitEdge | "center" {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return "center";
  const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const xEdge = Math.min(x, 1 - x);
  const yEdge = Math.min(y, 1 - y);
  const nearX = xEdge <= 0.2;
  const nearY = yEdge <= 0.2;
  if (!nearX && !nearY) return "center";
  if (nearX && (!nearY || xEdge <= yEdge)) return x < 0.5 ? "left" : "right";
  return y < 0.5 ? "top" : "bottom";
}

export function documentTabDropIntentAtPoint(
  layout: DocumentLayout,
  sourcePaneId: DocumentPaneId,
  target: Element | null,
  clientX: number,
  clientY: number,
): DocumentTabDropIntent {
  if (!target) return null;

  const tab = target.closest<HTMLElement>(".document-tab-wrap[data-pane-id][data-tab-index]");
  if (tab) {
    const paneId = tab.dataset.paneId as DocumentPaneId;
    const index = Number(tab.dataset.tabIndex);
    if ((paneId === "primary" || layout.split && paneId === "secondary") && Number.isInteger(index)) {
      const button = tab.querySelector<HTMLElement>("[role=tab]");
      const rect = (button ?? tab).getBoundingClientRect();
      return { kind: "insert", paneId, index: index + (clientX >= rect.left + rect.width / 2 ? 1 : 0) };
    }
  }

  const tabStrip = target.closest<HTMLElement>(".document-tabs[data-pane-id]");
  if (tabStrip) {
    const paneId = tabStrip.dataset.paneId as DocumentPaneId;
    if (paneId === "primary" || layout.split && paneId === "secondary") {
      return { kind: "insert", paneId, index: layout[paneId].tabs.length };
    }
  }

  const panel = target.closest<HTMLElement>(".document-panel[data-pane-id]");
  if (!panel) return null;
  const paneId = panel.dataset.paneId as DocumentPaneId;
  if (paneId !== "primary" && (!layout.split || paneId !== "secondary")) return null;
  if (layout.split) {
    return sourcePaneId === paneId ? null : { kind: "panel", paneId, position: "center" };
  }
  if (paneId !== "primary") return null;
  const position = splitEdgeAtPoint(panel, clientX, clientY);
  return position === "center" ? null : { kind: "panel", paneId, position };
}
