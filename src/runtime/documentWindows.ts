import { emitTo } from "@tauri-apps/api/event";
import { getAllWebviewWindows, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { readDetachedWindowLabels } from "../workspace/documentWindowSession";
import { APP_NAME } from "../brand";

export const DOCUMENT_TAB_TRANSFER_EVENT = "mdreader-tab-transfer";
export const DOCUMENT_TAB_TRANSFER_RESULT_EVENT = "mdreader-tab-transfer-result";
export const DOCUMENT_TAB_DRAG_PREVIEW_EVENT = "mdreader-tab-drag-preview";

export interface DocumentTabDragGhost {
  label: string;
  dirty: boolean;
  width: number;
  height: number;
  grabOffsetX: number;
  grabOffsetY: number;
}

export interface DocumentTabDragPreview {
  dragId: number;
  clear?: boolean;
  point?: { x: number; y: number };
  ghost?: DocumentTabDragGhost;
}

export interface NativeWindowBounds {
  label: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  outerPosition: { x: number; y: number };
  outerSize: { width: number; height: number };
  scaleFactor: number;
}

export function createDocumentWindowLabel(): string {
  return `document-${crypto.randomUUID().replace(/-/g, "")}`;
}

export function createDocumentWindow(label: string): WebviewWindow {
  return new WebviewWindow(label, {
    title: APP_NAME,
    width: 1180,
    height: 820,
    center: true,
    focus: true,
  });
}

export async function getNativeWindowBounds(): Promise<NativeWindowBounds[]> {
  const windows = await getAllWebviewWindows();
  return Promise.all(windows.map(async (nativeWindow) => ({
    label: nativeWindow.label,
    position: await nativeWindow.innerPosition(),
    size: await nativeWindow.innerSize(),
    outerPosition: await nativeWindow.outerPosition(),
    outerSize: await nativeWindow.outerSize(),
    scaleFactor: await nativeWindow.scaleFactor(),
  })));
}

export function isOutsideNativeWindow(
  bounds: NativeWindowBounds,
  screenX: number,
  screenY: number,
  sourceScaleFactor: number,
  tearOffMargin = 24,
): boolean {
  const x = screenX * sourceScaleFactor;
  const y = screenY * sourceScaleFactor;
  const margin = tearOffMargin * sourceScaleFactor;
  return x < bounds.outerPosition.x - margin
    || y < bounds.outerPosition.y - margin
    || x >= bounds.outerPosition.x + bounds.outerSize.width + margin
    || y >= bounds.outerPosition.y + bounds.outerSize.height + margin;
}

export function findNativeWindowAtPoint(
  bounds: NativeWindowBounds[],
  screenX: number,
  screenY: number,
  sourceScaleFactor: number,
  excludeLabel: string,
): NativeWindowBounds | null {
  const x = screenX * sourceScaleFactor;
  const y = screenY * sourceScaleFactor;
  return [...bounds].reverse().find((candidate) => candidate.label !== excludeLabel
    && x >= candidate.position.x
    && y >= candidate.position.y
    && x < candidate.position.x + candidate.size.width
    && y < candidate.position.y + candidate.size.height) ?? null;
}

export function nativePointToClientPoint(
  bounds: NativeWindowBounds,
  screenX: number,
  screenY: number,
  sourceScaleFactor: number,
): { x: number; y: number } {
  return {
    x: (screenX * sourceScaleFactor - bounds.position.x) / bounds.scaleFactor,
    y: (screenY * sourceScaleFactor - bounds.position.y) / bounds.scaleFactor,
  };
}

export async function restoreDetachedDocumentWindows(): Promise<void> {
  const existing = new Set((await getAllWebviewWindows()).map((nativeWindow) => nativeWindow.label));
  for (const label of readDetachedWindowLabels()) {
    if (existing.has(label)) continue;
    const child = createDocumentWindow(label);
    existing.add(label);
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let timeout = 0;
      const finish = (error?: unknown): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (error) reject(error);
        else resolve();
      };
      timeout = window.setTimeout(() => finish(new Error(`创建文档窗口失败：${label}`)), 15_000);
      void child.once("tauri://created", () => finish());
      void child.once("tauri://error", (event) => finish(event.payload));
    });
  }
}

export async function emitDocumentTabTransfer(targetLabel: string, transfer: unknown): Promise<void> {
  await emitTo(targetLabel, DOCUMENT_TAB_TRANSFER_EVENT, transfer);
}

export async function emitDocumentTabTransferResult(sourceLabel: string, result: unknown): Promise<void> {
  await emitTo(sourceLabel, DOCUMENT_TAB_TRANSFER_RESULT_EVENT, result);
}

export async function emitDocumentTabDragPreview(targetLabel: string, preview: unknown): Promise<void> {
  await emitTo(targetLabel, DOCUMENT_TAB_DRAG_PREVIEW_EVENT, preview);
}
