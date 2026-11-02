import type { SourceRange } from "../markdown/sourceRanges";

export type DocumentViewMode = "source" | "split" | "preview";
export type DocumentPaneId = "primary" | "secondary";
export type DocumentSplitDirection = "horizontal" | "vertical";
export type DocumentSplitEdge = "left" | "right" | "top" | "bottom";

export interface DocumentReference {
  id: string;
  root: string;
  path: string;
}

export interface DocumentPaneState {
  tabs: DocumentReference[];
  activeId: string | null;
}

export interface DocumentViewState {
  mode: DocumentViewMode;
  selection: SourceRange;
  caretLine: number;
  caretColumn: number;
  sourceScrollTop: number;
  previewScrollTop: number;
}

export interface DocumentLayout {
  primary: DocumentPaneState;
  secondary: DocumentPaneState;
  focusedPane: DocumentPaneId;
  split: boolean;
  direction: DocumentSplitDirection;
  ratio: number;
  views: Record<string, DocumentViewState>;
}

export const DOCUMENT_LAYOUT_KEY = "mdreader.documents.v1";
export function documentLayoutStorageKey(windowLabel: string): string {
  return windowLabel === "main" ? DOCUMENT_LAYOUT_KEY : `${DOCUMENT_LAYOUT_KEY}.${windowLabel}`;
}
export const DEFAULT_DOCUMENT_VIEW: DocumentViewState = {
  mode: "preview",
  selection: { from: 0, to: 0 },
  caretLine: 1,
  caretColumn: 1,
  sourceScrollTop: 0,
  previewScrollTop: 0,
};

function normalizeRoot(root: string): string {
  const normalized = root.replace(/\\/g, "/").replace(/\/$/, "");
  return /^[a-z]:\//i.test(normalized) ? normalized.toLocaleLowerCase() : normalized;
}

export function documentId(root: string, path: string): string {
  const normalizedRoot = normalizeRoot(root);
  const normalizedPath = path.replace(/\\/g, "/");
  return /^[a-z]:\//i.test(normalizedRoot)
    ? `${normalizedRoot}\u0000${normalizedPath.toLocaleLowerCase()}`
    : `${normalizedRoot}\u0000${normalizedPath}`;
}

export function documentReference(root: string, path: string): DocumentReference {
  return { id: documentId(root, path), root, path };
}

function emptyPane(): DocumentPaneState {
  return { tabs: [], activeId: null };
}

export function emptyDocumentLayout(): DocumentLayout {
  return {
    primary: emptyPane(),
    secondary: emptyPane(),
    focusedPane: "primary",
    split: false,
    direction: "horizontal",
    ratio: 0.5,
    views: {},
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function normalizeView(value: unknown): DocumentViewState {
  const raw = asRecord(value);
  const selection = asRecord(raw.selection);
  const from = typeof selection.from === "number" && Number.isFinite(selection.from) ? Math.max(0, Math.floor(selection.from)) : 0;
  const to = typeof selection.to === "number" && Number.isFinite(selection.to) ? Math.max(from, Math.floor(selection.to)) : from;
  const positiveInt = (candidate: unknown, fallback: number): number =>
    typeof candidate === "number" && Number.isFinite(candidate) ? Math.max(1, Math.floor(candidate)) : fallback;
  const scroll = (candidate: unknown): number =>
    typeof candidate === "number" && Number.isFinite(candidate) ? Math.max(0, candidate) : 0;

  return {
    mode: raw.mode === "source" || raw.mode === "split" || raw.mode === "preview" ? raw.mode : "preview",
    selection: { from, to },
    caretLine: positiveInt(raw.caretLine, 1),
    caretColumn: positiveInt(raw.caretColumn, 1),
    sourceScrollTop: scroll(raw.sourceScrollTop),
    previewScrollTop: scroll(raw.previewScrollTop),
  };
}

function normalizePane(value: unknown, seen: Set<string>): DocumentPaneState {
  const raw = asRecord(value);
  const candidates = Array.isArray(raw.tabs) ? raw.tabs : [];
  const tabs: DocumentReference[] = [];
  for (const candidate of candidates) {
    const entry = asRecord(candidate);
    if (typeof entry.root !== "string" || entry.root === "" || typeof entry.path !== "string" || entry.path === "") continue;
    const reference = documentReference(entry.root, entry.path);
    if (seen.has(reference.id)) continue;
    seen.add(reference.id);
    tabs.push(reference);
  }
  const requestedActive = typeof raw.activeId === "string" ? raw.activeId : null;
  const activeId = tabs.some((tab) => tab.id === requestedActive) ? requestedActive : tabs[0]?.id ?? null;
  return { tabs, activeId };
}

export function parseDocumentLayout(value: unknown): DocumentLayout {
  const raw = asRecord(value);
  const seen = new Set<string>();
  const primary = normalizePane(raw.primary, seen);
  let secondary = normalizePane(raw.secondary, seen);
  const split = raw.split === true;
  if (!split) secondary = emptyPane();
  const ratioValue = typeof raw.ratio === "number" ? raw.ratio : Number(raw.ratio);
  const ratio = Number.isFinite(ratioValue) ? Math.min(0.85, Math.max(0.15, ratioValue)) : 0.5;
  const allIds = new Set([...primary.tabs, ...secondary.tabs].map((tab) => tab.id));
  const rawViews = asRecord(raw.views);
  const views: Record<string, DocumentViewState> = {};
  for (const [id, state] of Object.entries(rawViews)) {
    if (allIds.has(id)) views[id] = normalizeView(state);
  }
  const focusedPane = raw.focusedPane === "secondary" && split ? "secondary" : "primary";
  return {
    primary,
    secondary,
    focusedPane,
    split,
    direction: raw.direction === "vertical" ? "vertical" : "horizontal",
    ratio,
    views,
  };
}

export function readDocumentLayout(storageKey = DOCUMENT_LAYOUT_KEY): DocumentLayout {
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw === null ? emptyDocumentLayout() : parseDocumentLayout(JSON.parse(raw));
  } catch {
    return emptyDocumentLayout();
  }
}

export function writeDocumentLayout(layout: DocumentLayout, storageKey = DOCUMENT_LAYOUT_KEY): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(layout));
  } catch {
    // Session persistence is best effort when local storage is unavailable.
  }
}

export function paneForDocument(layout: DocumentLayout, id: string): DocumentPaneId | null {
  if (layout.primary.tabs.some((tab) => tab.id === id)) return "primary";
  if (layout.split && layout.secondary.tabs.some((tab) => tab.id === id)) return "secondary";
  return null;
}

export function activateDocumentInLayout(layout: DocumentLayout, id: string): DocumentLayout {
  const paneId = paneForDocument(layout, id);
  if (!paneId) return layout;
  const pane = layout[paneId];
  return {
    ...layout,
    focusedPane: paneId,
    [paneId]: { ...pane, activeId: id },
  };
}

export function addDocumentToLayout(
  layout: DocumentLayout,
  reference: DocumentReference,
  target: DocumentPaneId = layout.focusedPane,
): DocumentLayout {
  const existingPane = paneForDocument(layout, reference.id);
  if (existingPane) return activateDocumentInLayout(layout, reference.id);
  const paneId = target === "secondary" && layout.split ? "secondary" : "primary";
  const pane = layout[paneId];
  const next: DocumentLayout = {
    ...layout,
    [paneId]: { tabs: [...pane.tabs, reference], activeId: reference.id },
    focusedPane: paneId,
    views: layout.views[reference.id] ? layout.views : { ...layout.views, [reference.id]: { ...DEFAULT_DOCUMENT_VIEW } },
  };
  return next;
}

export function splitDocumentLayout(layout: DocumentLayout): DocumentLayout {
  if (layout.split || layout.primary.tabs.length === 0) return layout;
  return {
    ...layout,
    split: true,
    direction: "horizontal",
    ratio: 0.5,
    secondary: emptyPane(),
    focusedPane: "secondary",
  };
}

/** Move a tab within its current strip or into the other already-open pane. */
export function moveDocumentTab(
  layout: DocumentLayout,
  id: string,
  targetPaneId: DocumentPaneId,
  targetIndex: number,
): DocumentLayout {
  const sourcePaneId = paneForDocument(layout, id);
  if (!sourcePaneId || (targetPaneId === "secondary" && !layout.split)) return layout;
  const sourcePane = layout[sourcePaneId];
  const sourceIndex = sourcePane.tabs.findIndex((tab) => tab.id === id);
  const reference = sourcePane.tabs[sourceIndex];
  if (!reference) return layout;

  if (sourcePaneId === targetPaneId) {
    const tabs = sourcePane.tabs.filter((tab) => tab.id !== id);
    const insertionIndex = Math.max(0, Math.min(tabs.length, Math.floor(targetIndex)));
    tabs.splice(insertionIndex, 0, reference);
    if (tabs.every((tab, index) => tab.id === sourcePane.tabs[index]?.id) && layout.focusedPane === targetPaneId) return layout;
    return { ...layout, [targetPaneId]: { ...sourcePane, tabs }, focusedPane: targetPaneId };
  }

  // The primary pane anchors the two-pane layout. Keep at least one document there.
  if (sourcePaneId === "primary" && sourcePane.tabs.length === 1) return layout;
  const targetPane = layout[targetPaneId];
  if (targetPane.tabs.some((tab) => tab.id === id)) return layout;

  const sourceTabs = sourcePane.tabs.filter((tab) => tab.id !== id);
  const sourceActiveId = sourcePane.activeId === id
    ? sourceTabs[Math.min(sourceIndex, sourceTabs.length - 1)]?.id ?? null
    : sourcePane.activeId;
  const targetTabs = [...targetPane.tabs];
  const insertionIndex = Math.max(0, Math.min(targetTabs.length, Math.floor(targetIndex)));
  targetTabs.splice(insertionIndex, 0, reference);

  let next: DocumentLayout = {
    ...layout,
    [sourcePaneId]: { tabs: sourceTabs, activeId: sourceActiveId },
    [targetPaneId]: { tabs: targetTabs, activeId: id },
    focusedPane: targetPaneId,
  };
  if (sourcePaneId === "secondary" && sourceTabs.length === 0) {
    next = { ...next, split: false, secondary: emptyPane(), focusedPane: "primary" };
  }
  return next;
}

/** Create the first split by dropping a tab at an edge of the current document pane. */
export function splitDocumentWithTab(layout: DocumentLayout, id: string, edge: DocumentSplitEdge): DocumentLayout {
  if (layout.split || paneForDocument(layout, id) !== "primary") return layout;
  const sourceIndex = layout.primary.tabs.findIndex((tab) => tab.id === id);
  const reference = layout.primary.tabs[sourceIndex];
  if (!reference) return layout;

  const direction: DocumentSplitDirection = edge === "top" || edge === "bottom" ? "vertical" : "horizontal";
  if (layout.primary.tabs.length === 1) return { ...splitDocumentLayout(layout), direction };

  const remaining = layout.primary.tabs.filter((tab) => tab.id !== id);
  const remainingActiveId = layout.primary.activeId === id
    ? remaining[Math.min(sourceIndex, remaining.length - 1)]?.id ?? null
    : layout.primary.activeId;
  const draggedToFirst = edge === "left" || edge === "top";
  const draggedPaneId: DocumentPaneId = draggedToFirst ? "primary" : "secondary";
  const remainingPane = { tabs: remaining, activeId: remainingActiveId };
  const draggedPane = { tabs: [reference], activeId: id };

  return {
    ...layout,
    primary: draggedToFirst ? draggedPane : remainingPane,
    secondary: draggedToFirst ? remainingPane : draggedPane,
    split: true,
    direction,
    ratio: 0.5,
    focusedPane: draggedPaneId,
  };
}

export function closeDocumentInLayout(layout: DocumentLayout, id: string): DocumentLayout {
  const paneId = paneForDocument(layout, id);
  if (!paneId) return layout;
  const pane = layout[paneId];
  const tabs = pane.tabs.filter((tab) => tab.id !== id);
  const activeId = pane.activeId === id ? tabs[Math.min(pane.tabs.findIndex((tab) => tab.id === id), tabs.length - 1)]?.id ?? null : pane.activeId;
  const views = { ...layout.views };
  delete views[id];
  let next = { ...layout, [paneId]: { tabs, activeId }, views } as DocumentLayout;

  if (paneId === "secondary" && tabs.length === 0) {
    next = { ...next, split: false, secondary: emptyPane(), focusedPane: "primary" };
  } else if (paneId === "primary" && tabs.length === 0 && next.secondary.tabs.length > 0) {
    next = { ...next, primary: next.secondary, secondary: emptyPane(), split: false, focusedPane: "primary" };
  } else if (next.primary.tabs.length === 0 && next.secondary.tabs.length === 0) {
    next = { ...next, split: false, focusedPane: "primary" };
  }
  return next;
}

export function closeSecondaryPane(layout: DocumentLayout): DocumentLayout {
  if (!layout.split) return layout;
  return {
    ...layout,
    split: false,
    secondary: emptyPane(),
    focusedPane: "primary",
    views: Object.fromEntries(Object.entries(layout.views).filter(([id]) => !layout.secondary.tabs.some((tab) => tab.id === id))),
  };
}

export function removeDocumentsFromLayout(
  layout: DocumentLayout,
  shouldRemove: (reference: DocumentReference) => boolean,
): DocumentLayout {
  const filterPane = (pane: DocumentPaneState): DocumentPaneState => {
    const removedActiveIndex = pane.tabs.findIndex((tab) => tab.id === pane.activeId);
    const tabs = pane.tabs.filter((tab) => !shouldRemove(tab));
    const activeId = tabs.some((tab) => tab.id === pane.activeId)
      ? pane.activeId
      : tabs[Math.min(Math.max(removedActiveIndex, 0), tabs.length - 1)]?.id ?? null;
    return { tabs, activeId };
  };

  let primary = filterPane(layout.primary);
  let secondary = layout.split ? filterPane(layout.secondary) : emptyPane();
  let split = layout.split && secondary.tabs.length > 0;
  let focusedPane = layout.focusedPane;

  if (!split) {
    if (primary.tabs.length === 0 && secondary.tabs.length > 0) primary = secondary;
    secondary = emptyPane();
    focusedPane = "primary";
  } else if (primary.tabs.length === 0) {
    primary = secondary;
    secondary = emptyPane();
    split = false;
    focusedPane = "primary";
  }

  const remainingIds = new Set([...primary.tabs, ...secondary.tabs].map((tab) => tab.id));
  const views = Object.fromEntries(Object.entries(layout.views).filter(([id]) => remainingIds.has(id)));
  return { ...layout, primary, secondary, split, focusedPane, views };
}

export function remapDocumentsInLayout(
  layout: DocumentLayout,
  root: string,
  sourcePath: string,
  targetPath: string,
): DocumentLayout {
  const remappedIds = new Map<string, string>();
  const remapPane = (pane: DocumentPaneState): DocumentPaneState => ({
    ...pane,
    tabs: pane.tabs.map((tab) => {
      if (tab.root !== root || !(tab.path === sourcePath || tab.path.startsWith(`${sourcePath}/`))) return tab;
      const path = `${targetPath}${tab.path.slice(sourcePath.length)}`;
      const next = documentReference(tab.root, path);
      remappedIds.set(tab.id, next.id);
      return next;
    }),
    activeId: pane.activeId === null ? null : remappedIds.get(pane.activeId) ?? pane.activeId,
  });
  const primary = remapPane(layout.primary);
  const secondary = remapPane(layout.secondary);
  // If an active tab appeared later in the other pane, its new id may not yet
  // have been recorded when that pane is mapped; derive active ids afterwards.
  const mapActive = (pane: DocumentPaneState, previous: DocumentPaneState): DocumentPaneState => ({
    ...pane,
    activeId: previous.activeId === null ? null : remappedIds.get(previous.activeId) ?? previous.activeId,
  });
  const mappedPrimary = mapActive(primary, layout.primary);
  const mappedSecondary = mapActive(secondary, layout.secondary);
  const views = Object.fromEntries(Object.entries(layout.views).map(([id, view]) => [remappedIds.get(id) ?? id, view]));
  return { ...layout, primary: mappedPrimary, secondary: mappedSecondary, views };
}
