import type { OpenFileState } from "./useWorkspace";
import type { DocumentReference, DocumentViewState } from "./documentTabs";

export const DOCUMENT_WINDOW_REGISTRY_KEY = "mdreader.documentWindows.v1";
const PENDING_TRANSFER_PREFIX = "mdreader.pendingDocumentTransfer.v1.";

export interface DocumentTabTransfer {
  transferId: string;
  sourceWindowLabel: string;
  targetWindowLabel: string;
  reference: DocumentReference;
  file: OpenFileState;
  view: DocumentViewState;
  editorStateJson: unknown | null;
  targetPoint?: { x: number; y: number };
  preloadedTarget?: boolean;
}

export function withLatestDocumentScroll(
  view: DocumentViewState,
  sourceScrollTop: number | undefined,
  previewScrollTop: number | undefined,
): DocumentViewState {
  return {
    ...view,
    sourceScrollTop: Number.isFinite(sourceScrollTop) ? sourceScrollTop as number : view.sourceScrollTop,
    previewScrollTop: Number.isFinite(previewScrollTop) ? previewScrollTop as number : view.previewScrollTop,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTransfer(value: unknown): value is DocumentTabTransfer {
  if (!isRecord(value)) return false;
  const file = value.file;
  const reference = value.reference;
  const view = value.view;
  return typeof value.transferId === "string"
    && typeof value.sourceWindowLabel === "string"
    && typeof value.targetWindowLabel === "string"
    && isRecord(reference)
    && typeof reference.id === "string"
    && typeof reference.root === "string"
    && typeof reference.path === "string"
    && isRecord(file)
    && typeof file.workspaceRoot === "string"
    && typeof file.path === "string"
    && typeof file.text === "string"
    && typeof file.baselineText === "string"
    && typeof file.baselineEncoding === "string"
    && typeof file.encoding === "string"
    && typeof file.eol === "string"
    && typeof file.mtimeMs === "number"
    && isRecord(view);
}

export function readDetachedWindowLabels(): string[] {
  try {
    const raw = window.localStorage.getItem(DOCUMENT_WINDOW_REGISTRY_KEY);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((label): label is string =>
      typeof label === "string" && /^document-[a-zA-Z0-9]+$/.test(label),
    ))];
  } catch {
    return [];
  }
}

export function registerDetachedWindow(label: string): void {
  if (!/^document-[a-zA-Z0-9]+$/.test(label)) return;
  try {
    const labels = readDetachedWindowLabels();
    if (!labels.includes(label)) window.localStorage.setItem(DOCUMENT_WINDOW_REGISTRY_KEY, JSON.stringify([...labels, label]));
  } catch {
    // Window restore is best effort when storage is unavailable.
  }
}

export function unregisterDetachedWindow(label: string): void {
  try {
    window.localStorage.setItem(DOCUMENT_WINDOW_REGISTRY_KEY, JSON.stringify(readDetachedWindowLabels().filter((item) => item !== label)));
    window.localStorage.removeItem(`${PENDING_TRANSFER_PREFIX}${label}`);
  } catch {
    // A stale label is ignored if storage cannot be updated.
  }
}

export function writePendingDocumentTransfer(transfer: DocumentTabTransfer): void {
  window.localStorage.setItem(`${PENDING_TRANSFER_PREFIX}${transfer.targetWindowLabel}`, JSON.stringify(transfer));
}

export function readPendingDocumentTransfer(windowLabel: string): DocumentTabTransfer | null {
  try {
    const raw = window.localStorage.getItem(`${PENDING_TRANSFER_PREFIX}${windowLabel}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isTransfer(parsed) && parsed.targetWindowLabel === windowLabel ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingDocumentTransfer(windowLabel: string): void {
  try {
    window.localStorage.removeItem(`${PENDING_TRANSFER_PREFIX}${windowLabel}`);
  } catch {
    // The next startup can safely ignore a stale transfer payload.
  }
}
