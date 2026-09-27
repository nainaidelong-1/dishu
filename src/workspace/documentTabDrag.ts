import {
  moveDocumentTab,
  paneForDocument,
  splitDocumentWithTab,
  type DocumentLayout,
  type DocumentPaneId,
  type DocumentSplitEdge,
} from "./documentTabs";

export type DocumentTabDropIntent =
  | { kind: "insert"; paneId: DocumentPaneId; index: number }
  | { kind: "panel"; paneId: DocumentPaneId; position: DocumentSplitEdge | "center" }
  | null;

/** Build the layout shown while dragging, without committing it to storage. */
export function previewDocumentTabDrop(
  layout: DocumentLayout,
  id: string,
  intent: DocumentTabDropIntent,
): DocumentLayout {
  if (intent?.kind === "insert") return applyDocumentTabDrop(layout, id, intent);
  if (intent?.kind === "panel" && layout.split && intent.position === "center") {
    return applyDocumentTabDrop(layout, id, intent);
  }
  return layout;
}

/** Apply a completed drop to a layout. The caller decides when to persist it. */
export function applyDocumentTabDrop(
  layout: DocumentLayout,
  id: string,
  intent: DocumentTabDropIntent,
): DocumentLayout {
  if (!intent) return layout;
  const sourcePaneId = paneForDocument(layout, id);
  if (!sourcePaneId) return layout;

  if (intent.kind === "insert") {
    let index = intent.index;
    if (sourcePaneId === intent.paneId) {
      const sourceIndex = layout[intent.paneId].tabs.findIndex((tab) => tab.id === id);
      if (sourceIndex >= 0 && sourceIndex < index) index -= 1;
    }
    return moveDocumentTab(layout, id, intent.paneId, index);
  }

  if (layout.split) {
    if (sourcePaneId === intent.paneId) return layout;
    return moveDocumentTab(layout, id, intent.paneId, layout[intent.paneId].tabs.length);
  }

  if (intent.paneId !== "primary" || intent.position === "center") return layout;
  return splitDocumentWithTab(layout, id, intent.position);
}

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
  draggedDocumentId?: string,
): DocumentTabDropIntent {
  if (!target) return null;

  const tab = target.closest<HTMLElement>(".document-tab-wrap[data-pane-id][data-tab-index]");
  if (tab) {
    if (draggedDocumentId !== undefined && tab.dataset.documentId === draggedDocumentId) return null;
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
      const tabs = Array.from(tabStrip.querySelectorAll<HTMLElement>(".document-tab-wrap[data-pane-id][data-tab-index]"))
        .filter((candidate) => candidate.dataset.paneId === paneId && candidate.dataset.documentId !== draggedDocumentId)
        .sort((left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left);
      const nextTab = tabs.find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return clientX < rect.left + rect.width / 2;
      });
      const index = nextTab ? Number(nextTab.dataset.tabIndex) : layout[paneId].tabs.length;
      return { kind: "insert", paneId, index };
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
