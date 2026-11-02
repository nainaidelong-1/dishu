/**
 * 应用外壳：装配运行环境、工作区状态与三个界面区块。
 *
 * 这一层刻意保持"薄"——业务逻辑都在 `useWorkspace`，因此界面测试可以只替换环境
 * （注入内存 provider）就能驱动完整主链路，不需要原生层。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { APP_LOGO, APP_NAME } from "./brand";
import type { EditorState } from "@codemirror/state";
import { historyField } from "@codemirror/commands";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

import "./App.css";
import "./reading-studio.css";
import "./reading-library.css";
import { DocumentArchive, type RecentDocument, type DocumentDraft, type DocumentVersion } from "./workspace/documentArchive";
import { useDocumentArchive } from "./workspace/useDocumentArchive";
import { DocumentLibrary } from "./components/DocumentLibrary";
import { SystemIntegration } from "./components/SystemIntegration";
import { GitChanges } from "./components/GitChanges";
import { BookmarksPanel } from "./components/BookmarksPanel";
import { previewReadingOffset } from "./workspace/readingDom";
import {
  READING_STATE_KEY, loadReadingState, parseReadingState, saveReadingState,
  getReadingPosition, restoreReadingView, putReadingPosition, readingDocumentId,
  addReadingBookmark, renameReadingBookmark, removeReadingBookmark,
  remapReadingPath, removeReadingPath, resolveReadingAnchor, captureReadingPosition,
  type ReadingState, type Bookmark,
} from "./workspace/readingState";
import { QuickOpen, indexFiles } from "./components/QuickOpen";
import { WorkspaceSearch } from "./components/WorkspaceSearch";
import { relocateSearchHit, type SearchHit } from "./search/workspaceSearch";
import type { SourceRange } from "./markdown/sourceRanges";
import { EditorPane, type ViewMode } from "./components/EditorPane";
import { FileTree, type TreeEdit } from "./components/FileTree";
import { Outline, type HeadingInfo } from "./components/Outline";
import { SettingsPopover } from "./components/SettingsPopover";
import { StatusBar } from "./components/StatusBar";
import { Icon } from "./components/Icon";
import { InterfaceHints } from "./components/InterfaceHints";
import { ContextMenuProvider, isContextMenuKey, useContextMenu, type ContextMenuItem, type ContextMenuTrigger } from "./components/ContextMenu";
import { copyText, fullDocumentPath } from "./runtime/clipboard";
import { useSurfaceMotion } from "./runtime/surfaceMotion";
import type { DirEntry, TextEncoding } from "./storage/types";
import { createEnvironment } from "./storage/environment";
import { basenameOf, dirnameOf, isUnderPath, isMarkdownPath, joinRelPath } from "./storage/paths";
import { resolveAnchor } from "./markdown/render";
import type { CaretPosition } from "./workspace/caret";
import { useConfirmPrompt } from "./components/ConfirmDialog";
import { ResizeHandle } from "./components/ResizeHandle";
import { UnsavedDocumentsDialog, type UnsavedDocumentsChoice } from "./components/UnsavedDocumentsDialog";
import { DocumentTransferConflictDialog, type DocumentTransferConflictChoice } from "./components/DocumentTransferConflictDialog";
import {
  activateDocumentInLayout,
  addDocumentToLayout,
  closeDocumentInLayout,
  closeSecondaryPane,
  DEFAULT_DOCUMENT_VIEW,
  documentReference,
  documentLayoutStorageKey,
  emptyDocumentLayout,
  moveDocumentTab,
  paneForDocument,
  readDocumentLayout,
  remapDocumentsInLayout,
  removeDocumentsFromLayout,
  splitDocumentLayout,
  splitDocumentWithTab,
  writeDocumentLayout,
  type DocumentLayout,
  type DocumentPaneId,
  type DocumentReference,
  type DocumentSplitEdge,
  type DocumentViewState,
} from "./workspace/documentTabs";
import {
  clearPendingDocumentTransfer,
  readPendingDocumentTransfer,
  registerDetachedWindow,
  unregisterDetachedWindow,
  withLatestDocumentScroll,
  writePendingDocumentTransfer,
  type DocumentTabTransfer,
} from "./workspace/documentWindowSession";
import {
  createDocumentWindow,
  createDocumentWindowLabel,
  DOCUMENT_TAB_DRAG_PREVIEW_EVENT,
  DOCUMENT_TAB_TRANSFER_EVENT,
  DOCUMENT_TAB_TRANSFER_RESULT_EVENT,
  emitDocumentTabDragPreview,
  emitDocumentTabTransfer,
  emitDocumentTabTransferResult,
  findNativeWindowAtPoint,
  getNativeWindowBounds,
  isOutsideNativeWindow,
  nativePointToClientPoint,
  restoreDetachedDocumentWindows,
  type DocumentTabDragGhost,
  type DocumentTabDragPreview,
} from "./runtime/documentWindows";
import { applyDocumentTabDrop, documentTabDropIntentAtPoint, previewDocumentTabDrop, type DocumentTabDropIntent } from "./workspace/documentTabDrag";
import type { DirtyDocumentReference } from "./workspace/confirm";
import { SplitHandle } from "./components/SplitHandle";
import { useCloseGuard } from "./workspace/useCloseGuard";
import { useWorkspace, type OpenFileState } from "./workspace/useWorkspace";
import { useSettings } from "./settings/useSettings";
import type { Settings } from "./settings/settings";
import { subscribeToDroppedPaths } from "./runtime/openPathEvents";
import { subscribeToPendingOpenPaths } from "./runtime/pendingOpenPaths";
import type { UnlistenFn } from "@tauri-apps/api/event";

function rememberReadingPosition(state: ReadingState, reference: DocumentReference, file: OpenFileState, view: DocumentViewState, previewOffset?: number): ReadingState {
  if (file.text === file.baselineText) return putReadingPosition(state, reference, file.text, view, view.selection.from, previewOffset);
  // Automatic reading metadata must not retain source snippets from discarded drafts.
  const draftPosition = captureReadingPosition(file.text, view, view.selection.from, previewOffset);
  const baselineView = restoreReadingView(file.baselineText, draftPosition);
  const baselinePreview = draftPosition.previewAnchor ? resolveReadingAnchor(file.baselineText, draftPosition.previewAnchor).from : undefined;
  return putReadingPosition(state, reference, file.baselineText, baselineView, baselineView.selection.from, baselinePreview);
}

type DocumentTabDropHint =
  | { kind: "insert"; paneId: DocumentPaneId; index: number }
  | { kind: "panel"; paneId: DocumentPaneId; position: DocumentSplitEdge | "center" };

interface ActiveDocumentTabDrag {
  reference: DocumentReference;
  sourcePaneId: DocumentPaneId;
  pointerId: number;
  startX: number;
  startY: number;
  started: boolean;
  intent: DocumentTabDropIntent;
  nativeWindows: Awaited<ReturnType<typeof getNativeWindowBounds>>;
  sourceScaleFactor: number;
  sourceWindowBounds: Awaited<ReturnType<typeof getNativeWindowBounds>>[number] | null;
  nativeInfoReady: Promise<void>;
  targetPoint: { x: number; y: number } | undefined;
  lastPreviewAt: number;
  previewTargetLabel: string | null;
  previewLayout: DocumentLayout | null;
  ghost: DocumentTabDragGhost;
  pendingPointer: { x: number; y: number };
  animationFrame: number;
}

interface DocumentTabDragGhostView extends DocumentTabDragGhost {
  dragId: number;
  left: number;
  top: number;
}

function sameDocumentTabOrder(left: DocumentLayout, right: DocumentLayout): boolean {
  return left.primary.tabs.length === right.primary.tabs.length
    && left.primary.tabs.every((tab, index) => tab.id === right.primary.tabs[index]?.id)
    && left.secondary.tabs.length === right.secondary.tabs.length
    && left.secondary.tabs.every((tab, index) => tab.id === right.secondary.tabs[index]?.id);
}

interface DocumentTabTransferResult {
  transferId: string;
  accepted: boolean;
  error?: string;
}

function ReaderApp() {
  useSurfaceMotion();
  const openContextMenu = useContextMenu();
  const environment = useMemo(() => createEnvironment(), []);
  // 确认一律走应用内模态（R-06 / R-11）：不依赖原生对话框的行为，
  // 端到端能直接点按钮，且文案与样式跟随应用设计系统
  const { ask: askConfirm, node: confirmNode } = useConfirmPrompt();
  const windowLabel = useMemo(() => environment.kind === "tauri" ? getCurrentWebviewWindow().label : "main", [environment.kind]);
  const documentLayoutKey = useMemo(() => documentLayoutStorageKey(windowLabel), [windowLabel]);
  const workspaceRef = useRef<ReturnType<typeof useWorkspace> | null>(null);
  const archive = useMemo(() => new DocumentArchive(), []);
  const archiveOwner = useMemo(() => `${windowLabel}-${crypto.randomUUID()}`, [windowLabel]);
  const archiveActions = useRef<ReturnType<typeof useDocumentArchive> | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [replacement, setReplacement] = useState<{ documentId: string; requestId: number; text: string; draftId?: string } | null>(null);
  const replacementId = useRef(0);
  const editorStatesRef = useRef(new Map<string, EditorState>());
  const editorStateJsonRef = useRef(new Map<string, unknown>());
  const documentTabDragRef = useRef<ActiveDocumentTabDrag | null>(null);
  const documentTabGhostElementRef = useRef<HTMLDivElement>(null);
  const tabRectsBeforePreviewRef = useRef<Map<string, { left: number; top: number }> | null>(null);
  const suppressDocumentTabClickRef = useRef(false);
  const [unsavedDocuments, setUnsavedDocuments] = useState<DirtyDocumentReference[] | null>(null);
  const resolveUnsavedRef = useRef<((continueOperation: boolean) => void) | null>(null);
  const [draggedDocumentId, setDraggedDocumentId] = useState<string | null>(null);
  const [documentTabPreviewLayout, setDocumentTabPreviewLayout] = useState<DocumentLayout | null>(null);
  const [documentTabDragGhost, setDocumentTabDragGhost] = useState<DocumentTabDragGhostView | null>(null);
  const [remoteDocumentTabDragGhost, setRemoteDocumentTabDragGhost] = useState<DocumentTabDragGhostView | null>(null);
  const [documentTabDropHint, setDocumentTabDropHint] = useState<DocumentTabDropHint | null>(null);
  const [transferConflictPath, setTransferConflictPath] = useState<string | null>(null);
  const resolveTransferConflictRef = useRef<((choice: DocumentTransferConflictChoice) => void) | null>(null);
  const [initialTransfer] = useState<DocumentTabTransfer | null>(() => environment.kind === "tauri" ? readPendingDocumentTransfer(windowLabel) : null);
  const initialTransferRef = useRef(initialTransfer);

  const captureDocumentTabRects = useCallback((): void => {
    const rects = new Map<string, { left: number; top: number }>();
    document.querySelectorAll<HTMLElement>(".document-tab-wrap[data-document-id]").forEach((element) => {
      const id = element.dataset.documentId;
      if (!id) return;
      const rect = element.getBoundingClientRect();
      rects.set(id, { left: rect.left, top: rect.top });
    });
    tabRectsBeforePreviewRef.current = rects;
  }, []);

  useLayoutEffect(() => {
    const previousRects = tabRectsBeforePreviewRef.current;
    tabRectsBeforePreviewRef.current = null;
    if (!previousRects) return;

    document.querySelectorAll<HTMLElement>(".document-tab-wrap[data-document-id]").forEach((element) => {
      const id = element.dataset.documentId;
      const previous = id ? previousRects.get(id) : undefined;
      if (!previous) return;
      const rect = element.getBoundingClientRect();
      const dx = previous.left - rect.left;
      const dy = previous.top - rect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      element.style.transition = "none";
      element.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      void element.offsetWidth;
      requestAnimationFrame(() => {
        element.style.transition = "";
        element.style.transform = "";
      });
    });
  }, [documentTabPreviewLayout]);

  const confirmDiscard = useCallback((candidates: DirtyDocumentReference[] = []): Promise<boolean> => {
    const dirty = candidates.filter((item) => workspaceRef.current?.isDocumentDirty(item.workspaceRoot, item.path));
    if (dirty.length === 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      resolveUnsavedRef.current = resolve;
      setUnsavedDocuments(dirty);
    });
  }, []);
  const confirmDelete = useCallback(
    (message: string): Promise<boolean> =>
      askConfirm({
        title: "确认删除",
        message,
        confirmLabel: "移到回收站",
        danger: true,
      }),
    [askConfirm],
  );
  const workspace = useWorkspace(environment, { confirmDiscard, confirmDelete,
    onSaved: (before, after) => archiveActions.current?.saved(before, after) ?? Promise.resolve(),
  });
  workspaceRef.current = workspace;
  const archiveData = useDocumentArchive(archive, archiveOwner, workspace.documents);
  archiveActions.current = archiveData;
  useEffect(() => {
    if (workspace.file) void archive.recordOpen(workspace.file.workspaceRoot, workspace.file.path).catch(archiveData.report);
  }, [archive, workspace.file?.workspaceRoot, workspace.file?.path, archiveData.report]);
  const { settings, update: updateSettings } = useSettings();
  const [documentLayout, setDocumentLayout] = useState<DocumentLayout>(() => readDocumentLayout(documentLayoutKey));
  const [readingState, setReadingState] = useState<ReadingState>(loadReadingState);
  const [sidebarPage, setSidebarPage] = useState<"outline" | "bookmarks">("outline");
  const readingStateRef = useRef(readingState);
  readingStateRef.current = readingState;
  const readingStorageWarning = useRef(false);
  const documentLayoutRef = useRef(documentLayout);
  documentLayoutRef.current = documentLayout;
  const [caret, setCaret] = useState<CaretPosition>({ line: 1, column: 1 });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"appearance" | "reading" | "editor">("appearance");
  const [settingsDraft, setSettingsDraft] = useState<Partial<Settings>>({});
  const settingsAnchorRef = useRef<HTMLDivElement>(null);
  const closeSettings = () => { setSettingsOpen(false); setSettingsDraft({}); };
  const openSettings = (section: "appearance" | "reading" | "editor") => {
    if (settingsOpen && settingsSection === section) { closeSettings(); return; }
    if (!settingsOpen) setSettingsDraft({});
    setSettingsSection(section); setSettingsOpen(true);
  };
  useEffect(() => {
    if (!settingsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!settingsAnchorRef.current?.contains(event.target as Node)) { setSettingsOpen(false); setSettingsDraft({}); }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [settingsOpen]);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [fullTextSearch, setFullTextSearch] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [searchNavigation, setSearchNavigation] = useState<{ documentId: string; requestId: number; range: SourceRange } | null>(null);
  const searchNavigationId = useRef(0);
  const [focusMode, setFocusMode] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const viewMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const [activeHeading, setActiveHeading] = useState("");
  const [workspaceRestoreReady, setWorkspaceRestoreReady] = useState(environment.kind === "browser");
  /** 文件树的编辑状态（R-06）：新建/重命名的输入框由 App 统一持有 */
  const [treeEdit, setTreeEdit] = useState<TreeEdit | null>(null);
  /** 面板拖拽（R-39）需要容器的实时矩形 */
  const appBodyRef = useRef<HTMLDivElement>(null);
  const documentsLayoutRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const openExternalPathRef = useRef<(path: string) => Promise<void>>(async () => undefined);
  const openWorkspaceRef = useRef(workspace.openWorkspace);
  const noticeRef = useRef(workspace.notice);
  const settingsRef = useRef(settings);
  const startupQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    if (!viewMenuOpen) return;

    const items = (): HTMLButtonElement[] => Array.from(
      viewMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [],
    );
    items()[0]?.focus();

    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && viewMenuRef.current?.contains(event.target)) return;
      setViewMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        setViewMenuOpen(false);
        viewMenuTriggerRef.current?.focus();
        return;
      }

      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const menuItems = items();
      if (menuItems.length === 0) return;
      const target = event.target;
      const currentIndex = menuItems.findIndex((item) => item === target);
      if (currentIndex < 0 && target !== viewMenuTriggerRef.current) return;
      event.preventDefault();
      if (event.key === "Home") menuItems[0].focus();
      else if (event.key === "End") menuItems[menuItems.length - 1].focus();
      else if (currentIndex < 0) menuItems[event.key === "ArrowUp" ? menuItems.length - 1 : 0].focus();
      else {
        const step = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex = (currentIndex + step + menuItems.length) % menuItems.length;
        menuItems[nextIndex].focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [viewMenuOpen]);

  const changeReadingState = useCallback((change: (current: ReadingState) => ReadingState): void => {
    // Read immediately before mutation so another window's newer entries survive.
    let current = readingStateRef.current;
    try {
      const raw = window.localStorage.getItem(READING_STATE_KEY);
      if (raw !== null && !readingStorageWarning.current) {
        const version = (JSON.parse(raw) as { version?: unknown } | null)?.version;
        if (version !== undefined && version !== 1) {
          readingStorageWarning.current = true;
          noticeRef.current("阅读记录来自其他版本，本次会话的变化不会覆盖它");
        } else current = parseReadingState(raw);
      }
    } catch { /* Retain the session data when storage is unavailable. */ }
    const next = change(current);
    readingStateRef.current = next;
    setReadingState(next);
    // After a write failure this window stays session-only until reopened;
    // it cannot later overwrite another window's successful newer edits.
    if (readingStorageWarning.current) return;
    if (saveReadingState(next)) readingStorageWarning.current = false;
    else {
      if (!readingStorageWarning.current) noticeRef.current("阅读记录无法持久保存，本次会话仍可使用书签");
      readingStorageWarning.current = true;
    }
  }, []);

  useEffect(() => {
    const receive = (event: StorageEvent): void => {
      if (event.key !== READING_STATE_KEY && event.key !== null) return;
      if (readingStorageWarning.current) return;
      const next = loadReadingState();
      readingStateRef.current = next;
      setReadingState(next);
    };
    window.addEventListener("storage", receive);
    return () => window.removeEventListener("storage", receive);
  }, []);

  const rememberVisibleDocuments = useCallback((): void => {
    const layout = documentLayoutRef.current;
    changeReadingState(current => {
      let next = current;
      for (const paneId of ["primary", "secondary"] as const) {
        const pane = layout[paneId];
        const reference = pane.tabs.find(tab => tab.id === pane.activeId);
        if (!reference) continue;
        const file = workspaceRef.current?.fileFor(reference.root, reference.path);
        if (!file) continue;
        const panel = document.querySelector(`[data-testid="document-panel-${paneId}"]`);
        const preview = panel?.querySelector<HTMLElement>(".preview");
        const source = panel?.querySelector<HTMLElement>(".cm-scroller");
        const prior = layout.views[reference.id] ?? DEFAULT_DOCUMENT_VIEW;
        const view = withLatestDocumentScroll(prior, prior.mode !== "preview" ? source?.scrollTop : undefined,
          prior.mode !== "source" && preview?.querySelector("article") ? preview.scrollTop : undefined);
        next = rememberReadingPosition(next, reference, file, view,
          view.mode !== "source" ? previewReadingOffset(preview ?? null, view.selection.from) : undefined);
      }
      return next;
    });
  }, [changeReadingState]);

  useEffect(() => {
    const flush = (): void => { rememberVisibleDocuments(); writeDocumentLayout(documentLayoutRef.current, documentLayoutKey); };
    window.addEventListener("pagehide", flush);
    const onVisibility = (): void => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onVisibility); };
  }, [rememberVisibleDocuments, documentLayoutKey]);

  const commitDocumentLayout = useCallback((change: (current: DocumentLayout) => DocumentLayout): void => {
    const next = change(documentLayoutRef.current);
    const openIds = new Set([...next.primary.tabs, ...next.secondary.tabs].map((reference) => reference.id));
    for (const id of editorStatesRef.current.keys()) {
      if (!openIds.has(id)) editorStatesRef.current.delete(id);
    }
    for (const id of editorStateJsonRef.current.keys()) {
      if (!openIds.has(id)) editorStateJsonRef.current.delete(id);
    }
    documentLayoutRef.current = next;
    setDocumentLayout(next);
  }, []);

  const addOpenedDocument = useCallback((current: DocumentLayout, reference: DocumentReference, targetPane: DocumentPaneId): DocumentLayout => {
    const existed = paneForDocument(current, reference.id) !== null;
    const next = addDocumentToLayout(current, reference, targetPane);
    if (existed) return next;
    const file = workspace.fileFor(reference.root, reference.path);
    const position = getReadingPosition(readingStateRef.current, reference);
    if (file && position) {
      const view = restoreReadingView(file.text, position);
      return { ...next, views: { ...next.views, [reference.id]: { ...view, mode: isMarkdownPath(reference.path) ? "preview" : "source" } } };
    }
    if (isMarkdownPath(reference.path)) return next;
    return {
      ...next,
      views: { ...next.views, [reference.id]: { ...DEFAULT_DOCUMENT_VIEW, mode: "source" } },
    };
  }, [workspace.fileFor]);

  const openDocument = useCallback(async (path: string, root: string, targetPane?: DocumentPaneId): Promise<void> => {
    rememberVisibleDocuments();
    const opened = await workspace.openFile(path, root);
    if (!opened) return;
    const reference = documentReference(root, path);
    commitDocumentLayout((current) => addOpenedDocument(current, reference, targetPane ?? current.focusedPane));
  }, [addOpenedDocument, commitDocumentLayout, workspace.openFile, rememberVisibleDocuments]);

  const openArchiveRecord = useCallback(async (record: RecentDocument): Promise<boolean> => {
    if (!workspace.providerFor(record.root)) await workspace.openWorkspace(record.root);
    if (!await workspace.openFile(record.path, record.root)) {
      workspace.notice("文件已移动或不存在；备份仍在，可在草稿恢复中下载源码"); return false;
    }
    const reference = documentReference(record.root, record.path);
    rememberVisibleDocuments();
    commitDocumentLayout(current => {
      const existed = paneForDocument(current, reference.id) !== null;
      const next = addOpenedDocument(current, reference, current.focusedPane);
      return !existed && record.view ? { ...next, views: { ...next.views, [reference.id]: record.view } } : next;
    });
    await archive.removeClosed(record.id); return true;
  }, [workspace.providerFor, workspace.openWorkspace, workspace.openFile, workspace.notice, rememberVisibleDocuments, commitDocumentLayout, addOpenedDocument, archive]);
  const restoreArchive = async (record: DocumentDraft | DocumentVersion): Promise<void> => {
    try {
      if (!await openArchiveRecord({ ...record, updatedAt: 0 })) return;
      workspace.setDocumentEncoding(record.root, record.path, record.encoding as TextEncoding);
      workspace.setDocumentEol(record.root, record.path, record.eol);
      setReplacement({ documentId: documentReference(record.root, record.path).id, requestId: ++replacementId.current,
        text: record.text, ...("owner" in record ? { draftId: record.id } : {}) });
      setLibraryOpen(false); workspace.notice("已恢复到编辑器，可撤销；检查后再保存");
    } catch (error) { archiveData.report(error); }
  };
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.key.toLowerCase() !== "t") return;
      event.preventDefault();
      void archive.peekClosed().then(async record => { if (record) await openArchiveRecord(record); else workspace.notice("没有可恢复的关闭标签"); }).catch(archiveData.report);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [archive, openArchiveRecord, archiveData.report, workspace.notice]);

  const openExternalPath = useCallback(async (path: string): Promise<void> => {
    const target = await workspace.openExternalPath(path);
    if (!target?.filePath) return;
    const reference = documentReference(target.root, target.filePath);
    commitDocumentLayout((current) => addOpenedDocument(current, reference, current.focusedPane));
  }, [addOpenedDocument, commitDocumentLayout, workspace.openExternalPath]);

  const openSearchHit = useCallback(async (hit: SearchHit, query: string, caseSensitive: boolean): Promise<void> => {
    setFullTextSearch(false);
    if (!await workspace.openFile(hit.path, hit.root)) return;
    const file = workspace.fileFor(hit.root, hit.path);
    const range = file ? relocateSearchHit(file.text, hit, query, caseSensitive) : null;
    if (!range) { workspace.notice("文档已变化，匹配内容已不存在，请重新搜索"); return; }
    const reference = documentReference(hit.root, hit.path);
    commitDocumentLayout(current => {
      const next = addOpenedDocument(current, reference, current.focusedPane);
      return { ...next, views: { ...next.views, [reference.id]: { ...(next.views[reference.id] ?? DEFAULT_DOCUMENT_VIEW), mode: "source", selection: range } } };
    });
    setSearchNavigation({ documentId: reference.id, range, requestId: ++searchNavigationId.current });
  }, [workspace.openFile, workspace.fileFor, workspace.notice, addOpenedDocument, commitDocumentLayout]);

  const settleUnsavedChoice = useCallback(async (choice: UnsavedDocumentsChoice): Promise<void> => {
    const pending = unsavedDocuments;
    if (!pending) return;
    let proceed = choice === "discard";
    if (choice === "discard") {
      try { await archiveData.discard(pending); }
      catch (error) { archiveData.report(error); proceed = false; }
    }
    if (choice === "save") proceed = await workspace.saveDocuments(pending);
    const resolve = resolveUnsavedRef.current;
    resolveUnsavedRef.current = null;
    setUnsavedDocuments(null);
    resolve?.(proceed);
  }, [unsavedDocuments, workspace.saveDocuments, archiveData.discard, archiveData.report]);

  const askTransferConflict = useCallback((path: string): Promise<DocumentTransferConflictChoice> => new Promise((resolve) => {
    resolveTransferConflictRef.current = resolve;
    setTransferConflictPath(path);
  }), []);

  const settleTransferConflict = useCallback((choice: DocumentTransferConflictChoice): void => {
    const resolve = resolveTransferConflictRef.current;
    resolveTransferConflictRef.current = null;
    setTransferConflictPath(null);
    resolve?.(choice);
  }, []);

  useEffect(() => {
    writeDocumentLayout(documentLayout, documentLayoutKey);
  }, [documentLayout, documentLayoutKey]);

  useEffect(() => {
    openExternalPathRef.current = openExternalPath;
    openWorkspaceRef.current = workspace.openWorkspace;
    noticeRef.current = workspace.notice;
    settingsRef.current = settings;
  }, [settings, openExternalPath, workspace.openWorkspace, workspace.notice]);

  useEffect(() => {
    if (environment.kind !== "tauri" || windowLabel !== "main") return;
    let active = true;
    void restoreDetachedDocumentWindows().catch((error: unknown) => {
      if (active) noticeRef.current(`恢复分离窗口失败：${String(error)}`);
    });
    return () => { active = false; };
  }, [environment.kind, windowLabel]);

  // R-33：Tauri 报告原生拖放路径；浏览器形态没有本机文件路径可供打开。
  useEffect(() => {
    if (environment.kind !== "tauri") return;

    let active = true;
    let unlisten: UnlistenFn | null = null;
    void subscribeToDroppedPaths(
      (path) => {
        if (active) void openExternalPathRef.current(path);
      },
      () => noticeRef.current("一次只能拖入一个文件或文件夹"),
    )
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
      })
      .catch(() => {
        if (active) noticeRef.current("无法启用文件拖放");
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [environment.kind]);

  const focusedPane = documentLayout[documentLayout.focusedPane];
  const focusedReference = focusedPane.tabs.find((tab) => tab.id === focusedPane.activeId) ?? null;
  const focusedDocumentId = focusedReference?.id ?? null;
  const focusedFile = focusedReference
    ? workspace.fileFor(focusedReference.root, focusedReference.path)
    : null;
  const focusedView = focusedDocumentId ? documentLayout.views[focusedDocumentId] ?? DEFAULT_DOCUMENT_VIEW : DEFAULT_DOCUMENT_VIEW;
  // 每个文档保存独立视图模式，大纲操作只修改当前文档。
  const mode: ViewMode = focusedView.mode;
  const setMode = useCallback((nextMode: ViewMode): void => {
    if (!focusedDocumentId) return;
    commitDocumentLayout((current) => ({
      ...current,
      views: { ...current.views, [focusedDocumentId]: { ...(current.views[focusedDocumentId] ?? DEFAULT_DOCUMENT_VIEW), mode: nextMode } },
    }));
  }, [commitDocumentLayout, focusedDocumentId]);

  // 大纲（R-22）：标题来自预览渲染后的真实 DOM
  const [headings, setHeadings] = useState<HeadingInfo[]>([]);
  const primaryPreviewRef = useRef<HTMLDivElement | null>(null);
  const secondaryPreviewRef = useRef<HTMLDivElement | null>(null);
  const previewRef = documentLayout.focusedPane === "primary" ? primaryPreviewRef : secondaryPreviewRef;
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  const readingSurfacesRef = useRef<Record<string, "source" | "preview">>({});
  const handlePreviewHeadingHandled = useCallback((anchor: string): void => {
    const layout = documentLayoutRef.current;
    const id = layout[layout.focusedPane].activeId;
    if (id) readingSurfacesRef.current[id] = "preview";
    setPendingAnchor(current => current === anchor ? null : current);
  }, []);

  const handlePrimaryHeadings = useCallback((next: HeadingInfo[]): void => {
    if (documentLayoutRef.current.focusedPane === "primary") setHeadings(next);
  }, []);
  const handleSecondaryHeadings = useCallback((next: HeadingInfo[]): void => {
    if (documentLayoutRef.current.focusedPane === "secondary") setHeadings(next);
  }, []);
  useEffect(() => {
    const container = previewRef.current;
    if (!container) return;
    const update = () => {
      const top = container.getBoundingClientRect().top + 40;
      const nodes = Array.from(container.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"));
      let current = nodes[0]?.id ?? "";
      for (const node of nodes) { if (node.getBoundingClientRect().top <= top) current = node.id; else break; }
      if (container.scrollTop > 0 && container.scrollTop + container.clientHeight >= container.scrollHeight - 2) current = nodes[nodes.length - 1]?.id ?? current;
      setActiveHeading(current);
    };
    container.addEventListener("scroll", update, { passive: true });
    update();
    return () => container.removeEventListener("scroll", update);
  }, [headings, mode, focusedDocumentId]);

  const scrollToHeading = useCallback((anchor: string): void => {
    const container = previewRef.current;
    if (container === null) return;
    const target = resolveAnchor(container, `#${anchor}`);
    const layout = documentLayoutRef.current;
    const id = layout[layout.focusedPane].activeId;
    if (target && id) readingSurfacesRef.current[id] = "preview";
    target?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [previewRef]);

  const handleOutlineSelect = useCallback(
    (anchor: string): void => {
      if (mode === "source") {
        // 源码视图下没有预览可滚：先切到分屏，等预览挂载后再滚过去
        setMode("split");
        setPendingAnchor(anchor);
        return;
      }
      scrollToHeading(anchor);
    },
    [mode, scrollToHeading],
  );

  // R-11：脏着关窗口要拦一下。浏览器预览形态走 beforeunload（尽力而为），
  // Tauri 形态用原生对话框，确认后才真正关窗。
  // 关闭窗口时的保护也走同一个应用内确认框（原生确认框在本环境会静默放行）
  // 关闭窗口时的保护也走同一个应用内确认框（原生确认框在本环境会静默放行）
  const onDocumentWindowClose = useCallback((): void => {
    rememberVisibleDocuments();
    writeDocumentLayout(documentLayoutRef.current, documentLayoutKey);
    if (windowLabel !== "main") unregisterDetachedWindow(windowLabel);
  }, [windowLabel, rememberVisibleDocuments, documentLayoutKey]);
  useCloseGuard(workspace.hasDirtyDocuments, environment.kind, confirmDiscard, workspace.documents, onDocumentWindowClose);

  // R-02 / R-34：先接收命令行与第二实例路径，再决定是否恢复上次工作区。
  const resumedRef = useRef(false);
  useEffect(() => {
    if (environment.kind !== "tauri" || resumedRef.current) return;
    resumedRef.current = true;
    let active = true;
    let unlistenPaths: UnlistenFn | null = null;
    const enqueuePath = (path: string): Promise<void> => {
      startupQueueRef.current = startupQueueRef.current
        .then(() => {
          if (active) return openExternalPathRef.current(path);
        })
        .catch((error: unknown) => {
          if (active) noticeRef.current(String(error));
        });
      return startupQueueRef.current;
    };

    void subscribeToPendingOpenPaths(
      enqueuePath,
      (error) => {
        if (active) noticeRef.current(`接收启动路径失败：${String(error)}`);
      },
    )
      .then(({ unlisten, initialPathCount }) => {
        if (!active) {
          unlisten();
          return;
        }
        unlistenPaths = unlisten;
        // 命令行已指定文件或目录时，以该路径为准。
        if (initialPathCount === 0 && settingsRef.current.workspaceRoots.length > 0) {
          startupQueueRef.current = startupQueueRef.current.then(() => {
            if (active) return openWorkspaceRef.current(settingsRef.current.workspaceRoots);
          }).finally(() => {
            if (active) setWorkspaceRestoreReady(true);
          });
        } else {
          void startupQueueRef.current.finally(() => {
            if (active) setWorkspaceRestoreReady(true);
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        noticeRef.current(`启动路径初始化失败：${String(error)}`);
        const workspaceRoots = settingsRef.current.workspaceRoots;
        if (workspaceRoots.length > 0) {
          startupQueueRef.current = startupQueueRef.current.then(() => {
            if (active) return openWorkspaceRef.current(workspaceRoots);
          }).finally(() => {
            if (active) setWorkspaceRestoreReady(true);
          });
        } else {
          setWorkspaceRestoreReady(true);
        }
      });

    return () => {
      active = false;
      unlistenPaths?.();
    };
    // 只在首帧恢复一次；依赖刻意留空
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 保存全部已加载根目录（R-02）。恢复完成前不写空列表覆盖旧设置。
  const workspaceRoots = workspace.workspaces.map((item) => item.root);
  useEffect(() => {
    if (workspaceRestoreReady) updateSettings({ workspaceRoots });
  }, [workspaceRestoreReady, workspaceRoots.join("\u0000"), updateSettings]);

  const restoredDocumentIdsRef = useRef(new Set<string>());
  const registeredRootsKey = workspaceRoots.join("\u0000");
  useEffect(() => {
    if (!workspaceRestoreReady || workspace.workspaces.length === 0) return;
    let cancelled = false;
    const restore = async (): Promise<void> => {
      const layout = documentLayoutRef.current;
      const references = [...layout.primary.tabs, ...(layout.split ? layout.secondary.tabs : [])];
      for (const reference of references) {
        if (cancelled || restoredDocumentIdsRef.current.has(reference.id) || !workspace.providerFor(reference.root)) continue;
        const position = getReadingPosition(readingStateRef.current, reference);
        if (await workspace.openFile(reference.path, reference.root)) {
          restoredDocumentIdsRef.current.add(reference.id);
          const file = workspace.fileFor(reference.root, reference.path);
          if (!cancelled && file && position) commitDocumentLayout(current => ({
            ...current, views: { ...current.views, [reference.id]: restoreReadingView(file.text, position) },
          }));
        }
      }
      if (cancelled) return;
      const current = documentLayoutRef.current;
      const selectedPane = current[current.focusedPane];
      const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId);
      if (selected) workspace.activateDocument(selected.root, selected.path);
    };
    void restore();
    return () => { cancelled = true; };
  }, [registeredRootsKey, workspaceRestoreReady, workspace.workspaces.length, workspace.activateDocument, workspace.openFile, workspace.providerFor, workspace.fileFor, commitDocumentLayout]);

  // Ctrl+S / Cmd+S 保存。只注册一次监听，用 ref 取到最新的 save，避免每次渲染都重绑。
  const saveRef = useRef(workspace.save);
  useEffect(() => {
    saveRef.current = workspace.save;
  }, [workspace.save]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "F8") { event.preventDefault(); setFocusMode(value => !value); return; }
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "p") { event.preventDefault(); setQuickOpen(true); }
      if (event.key === "\\") { event.preventDefault(); setMode(mode === "split" ? "preview" : mode === "preview" ? "source" : "split"); }
      if (event.altKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        void indexFiles(workspace.workspaces, workspace.providerFor).then(files => {
          const candidates = files.filter(item => !workspace.onlyMarkdown || isMarkdownPath(item.path));
          const current = candidates.findIndex(item => item.path === focusedFile?.path && item.root === focusedFile?.workspaceRoot);
          const next = candidates[(current + (event.key === "ArrowDown" ? 1 : -1) + candidates.length) % candidates.length];
          if (next) return openDocument(next.path, next.root);
        }).catch(error => workspace.notice(String(error)));
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [workspace.workspaces, workspace.providerFor, workspace.onlyMarkdown, workspace.notice, focusedFile, mode, setMode, openDocument]);

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault(); event.stopPropagation(); setQuickOpen(false); setFullTextSearch(true);
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);

  const activateTab = useCallback((id: string, paneId?: DocumentPaneId): void => {
    rememberVisibleDocuments();
    const current = documentLayoutRef.current;
    const owner = paneForDocument(current, id);
    if (!owner) return;
    const reference = current[owner].tabs.find((tab) => tab.id === id);
    if (!reference) return;
    workspace.activateDocument(reference.root, reference.path);
    commitDocumentLayout((layout) => {
      const active = activateDocumentInLayout(layout, id);
      return paneId ? { ...active, focusedPane: paneId } : active;
    });
  }, [commitDocumentLayout, workspace.activateDocument, rememberVisibleDocuments]);

  const focusDocumentPane = useCallback((paneId: DocumentPaneId): void => {
    const pane = documentLayoutRef.current[paneId];
    if (pane.activeId) activateTab(pane.activeId, paneId);
    else commitDocumentLayout((current) => ({ ...current, focusedPane: paneId }));
  }, [activateTab, commitDocumentLayout]);

  const endDocumentTabDrag = useCallback((): void => {
    const drag = documentTabDragRef.current;
    if (drag?.animationFrame) window.cancelAnimationFrame(drag.animationFrame);
    if (drag?.previewLayout && !sameDocumentTabOrder(drag.previewLayout, documentLayoutRef.current)) {
      captureDocumentTabRects();
    }
    documentTabDragRef.current = null;
    setDraggedDocumentId(null);
    setDocumentTabPreviewLayout(null);
    setDocumentTabDragGhost(null);
    setDocumentTabDropHint(null);
  }, [captureDocumentTabRects]);

  const updateDocumentTabPreview = useCallback((drag: ActiveDocumentTabDrag, intent: DocumentTabDropIntent): void => {
    const currentPreview = drag.previewLayout ?? documentLayoutRef.current;
    const next = previewDocumentTabDrop(currentPreview, drag.reference.id, intent);
    if (next === currentPreview) return;
    const nextPreview = sameDocumentTabOrder(next, documentLayoutRef.current) ? null : next;
    const orderChanged = !sameDocumentTabOrder(next, currentPreview);
    const revertingToCommittedOrder = drag.previewLayout !== null && nextPreview === null;
    if (orderChanged || revertingToCommittedOrder) {
      captureDocumentTabRects();
      setDocumentTabPreviewLayout(nextPreview);
    }
    drag.previewLayout = nextPreview;
  }, [captureDocumentTabRects]);

  const acceptDocumentTabTransfer = useCallback(async (transfer: DocumentTabTransfer): Promise<boolean> => {
    if (transfer.targetWindowLabel !== windowLabel) return false;
    const { reference } = transfer;
    if (!workspace.providerFor(reference.root)) await workspace.openWorkspace(reference.root);
    if (!workspace.providerFor(reference.root)) throw new Error(`无法打开工作区：${reference.root}`);
    if (!(await workspace.openFile(reference.path, reference.root))) throw new Error(`无法打开文档：${reference.path}`);

    const current = documentLayoutRef.current;
    const existingPaneId = paneForDocument(current, reference.id);
    const currentFile = workspace.fileFor(reference.root, reference.path);
    const preloadedTarget = transfer.preloadedTarget === true && windowLabel === transfer.targetWindowLabel;
    if (existingPaneId && currentFile && !preloadedTarget) {
      const sourceDirty = transfer.file.text !== transfer.file.baselineText || transfer.file.encoding !== transfer.file.baselineEncoding;
      const targetDirty = workspace.isDocumentDirty(reference.root, reference.path);
      const differs = currentFile.text !== transfer.file.text || currentFile.encoding !== transfer.file.encoding;
      if (differs && (sourceDirty || targetDirty)) {
        const choice = await askTransferConflict(reference.path);
        if (choice === "cancel") return false;
        if (choice === "target") {
          workspace.activateDocument(reference.root, reference.path);
          commitDocumentLayout((layout) => activateDocumentInLayout(layout, reference.id));
          return true;
        }
      }
    }

    workspace.restoreDocumentState(transfer.file);
    if (transfer.editorStateJson === null) editorStateJsonRef.current.delete(reference.id);
    else editorStateJsonRef.current.set(reference.id, transfer.editorStateJson);

    let next = documentLayoutRef.current;
    if (existingPaneId) {
      next = activateDocumentInLayout(next, reference.id);
      next = { ...next, views: { ...next.views, [reference.id]: transfer.view } };
    } else {
      const intent = transfer.targetPoint
        ? documentTabDropIntentAtPoint(next, "primary", document.elementFromPoint(transfer.targetPoint.x, transfer.targetPoint.y), transfer.targetPoint.x, transfer.targetPoint.y)
        : null;
      const paneId = intent?.kind === "insert" || intent?.kind === "panel"
        ? intent.paneId
        : next.focusedPane;
      next = addDocumentToLayout(next, reference, paneId);
      if (intent?.kind === "insert") next = moveDocumentTab(next, reference.id, intent.paneId, intent.index);
      if (intent?.kind === "panel" && !next.split && intent.position !== "center") {
        next = splitDocumentWithTab(next, reference.id, intent.position);
      }
      next = { ...next, views: { ...next.views, [reference.id]: transfer.view } };
    }
    workspace.activateDocument(reference.root, reference.path);
    commitDocumentLayout(() => next);
    return true;
  }, [askTransferConflict, commitDocumentLayout, windowLabel, workspace.activateDocument, workspace.fileFor, workspace.isDocumentDirty, workspace.openFile, workspace.openWorkspace, workspace.providerFor, workspace.restoreDocumentState]);

  const incomingTransferHandlerRef = useRef<(transfer: DocumentTabTransfer) => Promise<boolean>>(async () => false);
  incomingTransferHandlerRef.current = acceptDocumentTabTransfer;

  const makeDocumentTabTransfer = useCallback((
    reference: DocumentReference,
    targetWindowLabel: string,
    targetPoint?: { x: number; y: number },
    preloadedTarget = false,
  ): DocumentTabTransfer | null => {
    const file = workspace.fileFor(reference.root, reference.path);
    if (!file) return null;
    const layout = documentLayoutRef.current;
    const paneId = paneForDocument(layout, reference.id);
    const isActiveInPane = paneId !== null && layout[paneId].activeId === reference.id;
    const sourceScroller = isActiveInPane && paneId
      ? document.querySelector<HTMLElement>(`.document-panel[data-pane-id="${paneId}"] .cm-scroller`)
      : null;
    const previewScroller = isActiveInPane && paneId === "primary" ? primaryPreviewRef.current
      : isActiveInPane && paneId === "secondary" ? secondaryPreviewRef.current
        : null;
    const editorState = editorStatesRef.current.get(reference.id);
    let editorStateJson: unknown | null = null;
    try {
      editorStateJson = editorState?.toJSON({ history: historyField }) ?? null;
    } catch {
      editorStateJson = null;
    }
    return {
      transferId: crypto.randomUUID(),
      sourceWindowLabel: windowLabel,
      targetWindowLabel,
      reference,
      file,
      view: withLatestDocumentScroll(
        layout.views[reference.id] ?? { ...DEFAULT_DOCUMENT_VIEW },
        sourceScroller?.scrollTop,
        previewScroller?.scrollTop,
      ),
      editorStateJson,
      targetPoint,
      preloadedTarget,
    };
  }, [windowLabel, workspace.fileFor]);

  const transferDocumentTabToWindow = useCallback(async (
    reference: DocumentReference,
    targetWindowLabel: string,
    targetPoint?: { x: number; y: number },
    createNewWindow = false,
  ): Promise<boolean> => {
    const transfer = makeDocumentTabTransfer(reference, targetWindowLabel, targetPoint, createNewWindow);
    if (!transfer) return false;
    const currentWindow = getCurrentWebviewWindow();
    let child: ReturnType<typeof createDocumentWindow> | null = null;
    let unlisten: (() => void) | null = null;
    let timeout = 0;
    let resolveResult: ((result: DocumentTabTransferResult) => void) | null = null;
    const resultPromise = new Promise<DocumentTabTransferResult>((resolve, reject) => {
      resolveResult = resolve;
      timeout = window.setTimeout(() => reject(new Error("目标窗口没有完成接收")), 120_000);
    });
    try {
      unlisten = await currentWindow.listen<DocumentTabTransferResult>(DOCUMENT_TAB_TRANSFER_RESULT_EVENT, ({ payload }) => {
        if (payload.transferId === transfer.transferId) resolveResult?.(payload);
      });

      if (createNewWindow) {
        let targetLayout = addDocumentToLayout(emptyDocumentLayout(), reference, "primary");
        targetLayout = { ...targetLayout, views: { ...targetLayout.views, [reference.id]: transfer.view } };
        writeDocumentLayout(targetLayout, documentLayoutStorageKey(targetWindowLabel));
        writePendingDocumentTransfer(transfer);
        registerDetachedWindow(targetWindowLabel);
        child = createDocumentWindow(targetWindowLabel);
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finish = (error?: unknown): void => {
            if (settled) return;
            settled = true;
            if (error) reject(error);
            else resolve();
          };
          void child?.once("tauri://created", () => finish());
          void child?.once("tauri://error", (event) => finish(event.payload));
          window.setTimeout(() => finish(new Error("创建分离窗口失败")), 15_000);
        });
      } else {
        await emitDocumentTabTransfer(targetWindowLabel, transfer);
      }

      const result = await resultPromise;
      if (!result.accepted && result.error) workspace.notice(result.error);
      if (!result.accepted && child) await child.close();
      return result.accepted;
    } catch (error) {
      if (child) {
        clearPendingDocumentTransfer(targetWindowLabel);
        unregisterDetachedWindow(targetWindowLabel);
        try { await child.close(); } catch { /* The new window may already have closed. */ }
      }
      workspace.notice(`移动标签失败：${String(error)}`);
      return false;
    } finally {
      window.clearTimeout(timeout);
      unlisten?.();
    }
  }, [makeDocumentTabTransfer, workspace.notice]);

  const handleIncomingDocumentTabTransfer = useCallback(async (transfer: DocumentTabTransfer): Promise<void> => {
    let accepted = false;
    let error: string | undefined;
    try {
      accepted = await incomingTransferHandlerRef.current(transfer);
    } catch (caught) {
      error = String(caught);
    }
    if (transfer.preloadedTarget) clearPendingDocumentTransfer(windowLabel);
    try {
      await emitDocumentTabTransferResult(transfer.sourceWindowLabel, {
        transferId: transfer.transferId,
        accepted,
        error,
      } satisfies DocumentTabTransferResult);
    } catch (caught) {
      workspace.notice(`无法确认标签移动结果：${String(caught)}`);
    }
  }, [windowLabel, workspace.notice]);

  const incomingDocumentTabTransferRef = useRef(handleIncomingDocumentTabTransfer);
  incomingDocumentTabTransferRef.current = handleIncomingDocumentTabTransfer;

  useEffect(() => {
    if (environment.kind !== "tauri") return;
    let active = true;
    let unlisten: (() => void) | null = null;
    const currentWindow = getCurrentWebviewWindow();
    void currentWindow.listen<DocumentTabTransfer>(DOCUMENT_TAB_TRANSFER_EVENT, ({ payload }) => {
      if (active && payload.targetWindowLabel === windowLabel) void incomingDocumentTabTransferRef.current(payload);
    }).then((stop) => {
      if (active) unlisten = stop;
      else stop();
    }).catch((error: unknown) => workspace.notice(`无法接收其他窗口的标签：${String(error)}`));
    return () => {
      active = false;
      unlisten?.();
    };
  }, [environment.kind, windowLabel, workspace.notice]);

  useEffect(() => {
    if (environment.kind !== "tauri" || !workspaceRestoreReady) return;
    const transfer = initialTransferRef.current;
    if (!transfer) return;
    initialTransferRef.current = null;
    void handleIncomingDocumentTabTransfer(transfer);
  }, [environment.kind, handleIncomingDocumentTabTransfer, workspaceRestoreReady]);

  const commitDocumentTabDropIntent = useCallback((id: string, intent: DocumentTabDropIntent, baseLayout?: DocumentLayout): void => {
    if (!intent) return;
    const current = baseLayout ?? documentLayoutRef.current;
    const sourcePaneId = paneForDocument(current, id);
    if (!sourcePaneId) return;
    const next = applyDocumentTabDrop(current, id, intent);
    if (next === current) {
      if (current !== documentLayoutRef.current) commitDocumentLayout(() => current);
      if (intent.kind === "panel" && current.split && sourcePaneId !== intent.paneId
        && sourcePaneId === "primary" && current.primary.tabs.length === 1) {
        workspace.notice("主面板至少保留一个已打开文档");
      }
      return;
    }
    const reference = current[sourcePaneId].tabs.find((tab) => tab.id === id);
    if (reference) workspace.activateDocument(reference.root, reference.path);
    commitDocumentLayout(() => next);
    if (!current.split && next.split && current.primary.tabs.length === 1) {
      workspace.notice("已创建空分屏，请从文件树或快速打开选择另一份文档");
    }
  }, [commitDocumentLayout, workspace.activateDocument, workspace.notice]);

  const removeMovedDocument = useCallback((reference: DocumentReference): void => {
    const next = closeDocumentInLayout(documentLayoutRef.current, reference.id);
    workspace.closeDocument(reference.root, reference.path);
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId)
      ?? next.primary.tabs.find((tab) => tab.id === next.primary.activeId)
      ?? next.secondary.tabs.find((tab) => tab.id === next.secondary.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, workspace.activateDocument, workspace.closeDocument]);

  const beginDocumentTabPointerDrag = useCallback((event: ReactPointerEvent<HTMLButtonElement>, reference: DocumentReference, paneId: DocumentPaneId): void => {
    if (event.button !== 0 || event.isPrimary === false) return;
    const tabRect = event.currentTarget.closest<HTMLElement>(".document-tab-wrap")?.getBoundingClientRect()
      ?? event.currentTarget.getBoundingClientRect();
    const drag: ActiveDocumentTabDrag = {
      reference,
      sourcePaneId: paneId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      started: false,
      intent: null,
      nativeWindows: [],
      sourceScaleFactor: 1,
      sourceWindowBounds: null,
      nativeInfoReady: Promise.resolve(),
      targetPoint: undefined,
      lastPreviewAt: 0,
      previewTargetLabel: null,
      previewLayout: null,
      ghost: {
        label: basenameOf(reference.path),
        dirty: workspace.isDocumentDirty(reference.root, reference.path),
        width: tabRect.width,
        height: tabRect.height,
        grabOffsetX: event.clientX - tabRect.left,
        grabOffsetY: event.clientY - tabRect.top,
      },
      pendingPointer: { x: event.clientX, y: event.clientY },
      animationFrame: 0,
    };
    documentTabDragRef.current = drag;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is not available in every test host. */ }
    if (environment.kind === "tauri") {
      drag.nativeInfoReady = Promise.all([getNativeWindowBounds(), getCurrentWebviewWindow().scaleFactor()])
        .then(([bounds, scaleFactor]) => {
          drag.nativeWindows = bounds;
          drag.sourceScaleFactor = scaleFactor;
          drag.sourceWindowBounds = bounds.find((candidate) => candidate.label === windowLabel) ?? null;
        })
        .catch((error: unknown) => workspace.notice(`无法检测应用窗口：${String(error)}`));
    }
  }, [environment.kind, windowLabel, workspace.isDocumentDirty, workspace.notice]);

  const finishDocumentTabPointerDrag = useCallback(async (event: PointerEvent, cancelled = false): Promise<void> => {
    const drag = documentTabDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.started || cancelled) {
      if (drag.previewTargetLabel) void emitDocumentTabDragPreview(drag.previewTargetLabel, { dragId: drag.pointerId, clear: true });
      endDocumentTabDrag();
      if (drag.started) window.setTimeout(() => { suppressDocumentTabClickRef.current = false; }, 120);
      return;
    }
    event.preventDefault();
    if (environment.kind === "tauri") await drag.nativeInfoReady;
    const targetWindow = environment.kind === "tauri"
      ? findNativeWindowAtPoint(drag.nativeWindows, event.screenX, event.screenY, drag.sourceScaleFactor, windowLabel)
      : null;
    const targetPoint = targetWindow
      ? nativePointToClientPoint(targetWindow, event.screenX, event.screenY, drag.sourceScaleFactor)
      : undefined;
    const outsideSourceWindow = environment.kind === "tauri"
      && drag.sourceWindowBounds !== null
      && isOutsideNativeWindow(drag.sourceWindowBounds, event.screenX, event.screenY, drag.sourceScaleFactor);

    if (targetWindow && targetPoint) {
      const moved = await transferDocumentTabToWindow(drag.reference, targetWindow.label, targetPoint);
      if (moved) removeMovedDocument(drag.reference);
    } else if (outsideSourceWindow) {
      const targetLabel = createDocumentWindowLabel();
      const moved = await transferDocumentTabToWindow(drag.reference, targetLabel, undefined, true);
      if (moved) removeMovedDocument(drag.reference);
    } else {
      const visibleLayout = drag.previewLayout ?? documentLayoutRef.current;
      const releaseIntent = documentTabDropIntentAtPoint(
        visibleLayout,
        drag.sourcePaneId,
        document.elementFromPoint(event.clientX, event.clientY),
        event.clientX,
        event.clientY,
        drag.reference.id,
      );
      const intent = releaseIntent ?? drag.intent;
      const finalPreview = releaseIntent
        ? previewDocumentTabDrop(visibleLayout, drag.reference.id, releaseIntent)
        : visibleLayout;
      if (intent) commitDocumentTabDropIntent(drag.reference.id, intent, finalPreview);
      else if (drag.previewLayout) commitDocumentLayout(() => drag.previewLayout as DocumentLayout);
    }
    if (drag.previewTargetLabel) void emitDocumentTabDragPreview(drag.previewTargetLabel, { dragId: drag.pointerId, clear: true });
    endDocumentTabDrag();
    window.setTimeout(() => { suppressDocumentTabClickRef.current = false; }, 120);
  }, [commitDocumentLayout, commitDocumentTabDropIntent, endDocumentTabDrag, environment.kind, removeMovedDocument, transferDocumentTabToWindow, windowLabel]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent): void => {
      const drag = documentTabDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (!drag.started) {
        const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
        if (distance < 6) return;
        drag.started = true;
        suppressDocumentTabClickRef.current = true;
        setDraggedDocumentId(drag.reference.id);
        setDocumentTabDragGhost({
          ...drag.ghost,
          dragId: drag.pointerId,
          left: event.clientX - drag.ghost.grabOffsetX,
          top: event.clientY - drag.ghost.grabOffsetY,
        });
        activateTab(drag.reference.id, drag.sourcePaneId);
      }

      drag.pendingPointer = { x: event.clientX, y: event.clientY };
      if (!drag.animationFrame) {
        drag.animationFrame = window.requestAnimationFrame(() => {
          drag.animationFrame = 0;
          if (documentTabDragRef.current !== drag || !drag.started) return;
          const point = drag.pendingPointer;
          documentTabGhostElementRef.current?.style.setProperty(
            "transform",
            `translate3d(${point.x - drag.ghost.grabOffsetX}px, ${point.y - drag.ghost.grabOffsetY}px, 0)`,
          );
        });
      }

      const nativeTarget = environment.kind === "tauri"
        ? findNativeWindowAtPoint(drag.nativeWindows, event.screenX, event.screenY, drag.sourceScaleFactor, windowLabel)
        : null;
      if (nativeTarget) {
        const point = nativePointToClientPoint(nativeTarget, event.screenX, event.screenY, drag.sourceScaleFactor);
        drag.targetPoint = point;
        drag.intent = null;
        setDocumentTabDropHint(null);
        if (drag.previewTargetLabel !== nativeTarget.label || performance.now() - drag.lastPreviewAt >= 50) {
          drag.previewTargetLabel = nativeTarget.label;
          drag.lastPreviewAt = performance.now();
          const scale = drag.sourceScaleFactor / nativeTarget.scaleFactor;
          void emitDocumentTabDragPreview(nativeTarget.label, {
            dragId: drag.pointerId,
            point,
            ghost: {
              ...drag.ghost,
              width: drag.ghost.width * scale,
              height: drag.ghost.height * scale,
              grabOffsetX: drag.ghost.grabOffsetX * scale,
              grabOffsetY: drag.ghost.grabOffsetY * scale,
            },
          });
        }
        return;
      }
      if (drag.previewTargetLabel) {
        void emitDocumentTabDragPreview(drag.previewTargetLabel, { dragId: drag.pointerId, clear: true });
        drag.previewTargetLabel = null;
      }
      drag.targetPoint = undefined;
      const outsideSourceWindow = environment.kind === "tauri"
        && drag.sourceWindowBounds !== null
        && isOutsideNativeWindow(drag.sourceWindowBounds, event.screenX, event.screenY, drag.sourceScaleFactor);
      const visibleLayout = drag.previewLayout ?? documentLayoutRef.current;
      const nextIntent = outsideSourceWindow ? null : documentTabDropIntentAtPoint(
        visibleLayout,
        drag.sourcePaneId,
        document.elementFromPoint(event.clientX, event.clientY),
        event.clientX,
        event.clientY,
        drag.reference.id,
      );
      if (nextIntent) {
        drag.intent = nextIntent;
        updateDocumentTabPreview(drag, nextIntent);
      } else if (!drag.previewLayout || outsideSourceWindow) {
        drag.intent = null;
      }
      setDocumentTabDropHint(nextIntent);
    };
    const onPointerUp = (event: PointerEvent): void => { void finishDocumentTabPointerDrag(event); };
    const onPointerCancel = (event: PointerEvent): void => { void finishDocumentTabPointerDrag(event, true); };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [activateTab, environment.kind, finishDocumentTabPointerDrag, updateDocumentTabPreview, windowLabel]);

  useEffect(() => {
    if (environment.kind !== "tauri") return;
    let active = true;
    const currentWindow = getCurrentWebviewWindow();
    let unlisten: (() => void) | null = null;
    void currentWindow.listen<DocumentTabDragPreview>(DOCUMENT_TAB_DRAG_PREVIEW_EVENT, ({ payload }) => {
      if (!active) return;
      if (payload.clear) {
        setDocumentTabDropHint(null);
        setRemoteDocumentTabDragGhost((current) => current?.dragId === payload.dragId ? null : current);
        return;
      }
      if (!payload.point) return;
      const layout = documentLayoutRef.current;
      const intent = documentTabDropIntentAtPoint(layout, "primary", document.elementFromPoint(payload.point.x, payload.point.y), payload.point.x, payload.point.y);
      setDocumentTabDropHint(intent);
      if (payload.ghost) {
        setRemoteDocumentTabDragGhost({
          ...payload.ghost,
          dragId: payload.dragId,
          left: payload.point.x - payload.ghost.grabOffsetX,
          top: payload.point.y - payload.ghost.grabOffsetY,
        });
      }
    }).then((stop) => {
      if (active) unlisten = stop;
      else stop();
    }).catch((error: unknown) => workspace.notice(`无法显示跨窗口拖放提示：${String(error)}`));
    return () => {
      active = false;
      unlisten?.();
    };
  }, [environment.kind, workspace.notice]);

  const closeTabs = useCallback(async (references: DocumentReference[]): Promise<void> => {
    if (references.length === 0) return;
    if (!(await confirmDiscard(references.map(reference => ({ workspaceRoot: reference.root, path: reference.path }))))) return;
    rememberVisibleDocuments();
    let next = documentLayoutRef.current;
    for (const reference of references) {
      await archive.recordClosed(reference.root, reference.path, next.views[reference.id]).catch(error => archiveData.report(error));
      next = closeDocumentInLayout(next, reference.id);
      workspace.closeDocument(reference.root, reference.path);
    }
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId)
      ?? next.primary.tabs.find((tab) => tab.id === next.primary.activeId)
      ?? next.secondary.tabs.find((tab) => tab.id === next.secondary.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, confirmDiscard, workspace.activateDocument, workspace.closeDocument, rememberVisibleDocuments]);
  const closeTab = useCallback((reference: DocumentReference) => closeTabs([reference]), [closeTabs]);

  const closeSplitPane = useCallback(async (): Promise<void> => {
    const current = documentLayoutRef.current;
    if (!current.split) return;
    if (!(await confirmDiscard(current.secondary.tabs.map((reference) => ({ workspaceRoot: reference.root, path: reference.path }))))) return;
    rememberVisibleDocuments();
    for (const reference of current.secondary.tabs) {
      await archive.recordClosed(reference.root, reference.path, current.views[reference.id]).catch(error => archiveData.report(error));
      workspace.closeDocument(reference.root, reference.path);
    }
    const next = closeSecondaryPane(current);
    commitDocumentLayout(() => next);
    const selected = next.primary.tabs.find((tab) => tab.id === next.primary.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, confirmDiscard, workspace.activateDocument, workspace.closeDocument, rememberVisibleDocuments]);

  const closeWorkspace = useCallback(async (root: string): Promise<void> => {
    rememberVisibleDocuments();
    if (!(await workspace.closeWorkspace(root))) return;
    const next = removeDocumentsFromLayout(documentLayoutRef.current, (reference) =>
      documentReference(root, reference.path).id === reference.id,
    );
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, workspace.activateDocument, workspace.closeWorkspace, rememberVisibleDocuments]);

  const removeWorkspacePath = useCallback(async (path: string, root: string): Promise<void> => {
    if (!(await workspace.removeEntry(path, root))) return;
    await archive.removePath(root, path).catch(archiveData.report);
    changeReadingState(current => removeReadingPath(current, root, path));
    const layout = documentLayoutRef.current;
    for (const reference of [...layout.primary.tabs, ...layout.secondary.tabs]) {
      if (documentReference(root, reference.path).id !== reference.id || !isUnderPath(reference.path, path)) continue;
      delete readingSurfacesRef.current[reference.id];
      editorStatesRef.current.delete(reference.id);
    }
    const next = removeDocumentsFromLayout(documentLayoutRef.current, (reference) =>
      documentReference(root, reference.path).id === reference.id && isUnderPath(reference.path, path),
    );
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, workspace.activateDocument, workspace.removeEntry, changeReadingState]);

  const renameWorkspacePath = useCallback(async (path: string, newName: string, root: string): Promise<void> => {
    rememberVisibleDocuments();
    if (!(await workspace.renameEntry(path, newName, root))) return;
    const target = joinRelPath(dirnameOf(path), newName);
    await archive.renamePath(root, path, target).catch(archiveData.report);
    changeReadingState(current => remapReadingPath(current, root, path, target));
    const layout = documentLayoutRef.current;
    for (const reference of [...layout.primary.tabs, ...layout.secondary.tabs]) {
      if (documentReference(root, reference.path).id !== reference.id || !isUnderPath(reference.path, path)) continue;
      const newId = documentReference(root, target + reference.path.slice(path.length)).id;
      const retainedState = editorStatesRef.current.get(reference.id);
      if (retainedState) {
        editorStatesRef.current.delete(reference.id);
        editorStatesRef.current.set(newId, retainedState);
      }
      const surface = readingSurfacesRef.current[reference.id];
      if (surface) {
        delete readingSurfacesRef.current[reference.id];
        readingSurfacesRef.current[newId] = surface;
      }
    }
    commitDocumentLayout((current) => remapDocumentsInLayout(current, root, path, target));
  }, [commitDocumentLayout, workspace.renameEntry, rememberVisibleDocuments, changeReadingState]);

  const updateDocumentView = useCallback((id: string, change: (current: DocumentViewState) => DocumentViewState): void => {
    commitDocumentLayout((current) => {
      const paneId = paneForDocument(current, id);
      if (paneId === null) return current;
      const view = change(current.views[id] ?? { ...DEFAULT_DOCUMENT_VIEW });
      const reference = current[paneId].tabs.find(tab => tab.id === id);
      const file = reference && workspace.fileFor(reference.root, reference.path);
      if (reference && file) {
        const preview = document.querySelector<HTMLElement>(`[data-testid="document-panel-${paneId}"] .preview`);
        changeReadingState(state => rememberReadingPosition(state, reference, file, view,
          view.mode !== "source" ? previewReadingOffset(preview, view.selection.from) : undefined));
      }
      return { ...current, views: { ...current.views, [id]: view } };
    });
  }, [commitDocumentLayout, changeReadingState, workspace.fileFor]);

  const addBookmark = useCallback((reference: DocumentReference, offset?: number): void => {
    const file = workspace.fileFor(reference.root, reference.path);
    if (!file) return;
    const layout = documentLayoutRef.current;
    const paneId = paneForDocument(layout, reference.id);
    const view = layout.views[reference.id] ?? DEFAULT_DOCUMENT_VIEW;
    const preview = paneId ? document.querySelector<HTMLElement>(`[data-testid="document-panel-${paneId}"] .preview`) : null;
    const inPreview = view.mode === "preview" || (view.mode === "split" && readingSurfacesRef.current[reference.id] !== "source");
    const anchor = offset ?? (inPreview ? previewReadingOffset(preview, view.selection.from) : view.selection.from);
    try {
      changeReadingState(current => addReadingBookmark(current, reference, file.text, anchor).state);
      setSidebarPage("bookmarks");
      updateSettings({ sidebarVisible: true, sidebarPanel: "outline" });
      workspace.notice("书签已添加，可在侧栏跳转、改名或删除");
    } catch (error) { workspace.notice(`无法添加书签：${String(error)}`); }
  }, [workspace.fileFor, workspace.notice, changeReadingState, updateSettings]);

  const openBookmark = useCallback(async (bookmark: Bookmark): Promise<void> => {
    rememberVisibleDocuments();
    const key = readingDocumentId(bookmark.root, bookmark.path);
    const root = workspace.workspaces.find(candidate => readingDocumentId(candidate.root, "x") === readingDocumentId(bookmark.root, "x"))?.root;
    if (!root) { workspace.notice("请先重新加载书签所在的文件夹"); return; }
    const layout = documentLayoutRef.current;
    const existing = [...layout.primary.tabs, ...layout.secondary.tabs].find(tab => readingDocumentId(tab.root, tab.path) === key);
    const reference = existing ?? documentReference(root, bookmark.path);
    if (!await workspace.openFile(reference.path, reference.root)) return;
    const file = workspace.fileFor(reference.root, reference.path);
    if (!file) return;
    const resolved = resolveReadingAnchor(file.text, bookmark.anchor);
    const range = { from: resolved.from, to: resolved.from };
    commitDocumentLayout(current => {
      const next = addOpenedDocument(current, reference, current.focusedPane);
      return { ...next, views: { ...next.views, [reference.id]: { ...(next.views[reference.id] ?? DEFAULT_DOCUMENT_VIEW), selection: range } } };
    });
    setSearchNavigation({ documentId: reference.id, range, requestId: ++searchNavigationId.current });
    workspace.notice(`已跳转到书签：${bookmark.label}`);
  }, [rememberVisibleDocuments, workspace.workspaces, workspace.openFile, workspace.fileFor, workspace.notice, commitDocumentLayout, addOpenedDocument]);

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.key.toLowerCase() !== "b" || !focusedReference) return;
      event.preventDefault();
      addBookmark(focusedReference);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [focusedReference, addBookmark]);

  const changeOuterSplitRatio = useCallback((ratio: number): void => {
    commitDocumentLayout((current) => ({ ...current, ratio }));
  }, [commitDocumentLayout]);

  const splitTab = (reference: DocumentReference, paneId: DocumentPaneId, vertical = false): void => {
    commitDocumentLayout(current => current.split
      ? moveDocumentTab(current, reference.id, paneId === "primary" ? "secondary" : "primary", current[paneId === "primary" ? "secondary" : "primary"].tabs.length)
      : splitDocumentWithTab(current, reference.id, vertical ? "bottom" : "right"));
    workspace.activateDocument(reference.root, reference.path);
  };
  const showTabMenu = (event: ContextMenuTrigger, reference: DocumentReference, paneId: DocumentPaneId): void => {
    const layout = documentLayoutRef.current;
    const tabs = layout[paneId].tabs;
    const right = tabs.slice(tabs.findIndex(tab => tab.id === reference.id) + 1);
    const other = tabs.filter(tab => tab.id !== reference.id);
    const items: ContextMenuItem[] = [
      { id: "close", label: "关闭标签", icon: "close", onSelect: () => { void closeTab(reference); } },
      { id: "close-others", label: "关闭其他标签", disabled: other.length === 0, onSelect: () => { void closeTabs(other); } },
      { id: "close-right", label: "关闭右侧标签", disabled: right.length === 0, onSelect: () => { void closeTabs(right); } },
      { id: "close-all", label: "关闭本面板所有标签", onSelect: () => { void closeTabs(tabs); } },
      { separator: true },
      ...(layout.split ? [{ id: "move-pane", label: "移到另一面板", icon: "split" as const,
        disabled: paneId === "primary" && tabs.length === 1, onSelect: () => splitTab(reference, paneId) }]
        : [{ id: "split-right", label: tabs.length === 1 ? "创建左右分屏" : "移到右侧分屏", icon: "split" as const, onSelect: () => splitTab(reference, paneId) },
          { id: "split-bottom", label: tabs.length === 1 ? "创建上下分屏" : "移到下方分屏", icon: "split-vertical" as const, onSelect: () => splitTab(reference, paneId, true) }]),
      ...(environment.kind === "tauri" ? [{ id: "detach", label: "移到新窗口", icon: "panels" as const, onSelect: () => {
        void transferDocumentTabToWindow(reference, createDocumentWindowLabel(), undefined, true).then(moved => { if (moved) removeMovedDocument(reference); });
      } }] : []),
      { separator: true },
      { id: "copy-path", label: "复制文件路径", icon: "copy", onSelect: () => { void copyText(fullDocumentPath(reference.root, reference.path), workspace.notice, "文件路径已复制"); } },
    ];
    openContextMenu?.(event, "标签快捷菜单", items, basenameOf(reference.path));
  };
  const createFromMenu = (root: string, parent: string, entryKind: "file" | "directory", markdown = false): void => {
    workspace.expandDirectory(parent, root);
    if (workspace.isWorkspaceCollapsed(root)) workspace.toggleWorkspace(root);
    setTreeEdit({ kind: "create", parent, entryKind, ...(markdown ? { markdown: true } : {}), workspaceRoot: root });
  };
  const showTreeMenu = (event: ContextMenuTrigger, entry: DirEntry, root: string): void => {
    const directory = entry.kind === "directory";
    const items: ContextMenuItem[] = directory ? [
      { id: "toggle", label: workspace.isExpanded(entry.path, root) ? "收起文件夹" : "展开文件夹", icon: "folder-open", onSelect: () => { void workspace.toggleDirectory(entry.path, root); } },
      { id: "new-file", label: "新建文件", icon: "plus", disabled: workspace.busy, onSelect: () => createFromMenu(root, entry.path, "file") },
      { id: "new-markdown", label: "新建 Markdown 文件", icon: "document", disabled: workspace.busy, onSelect: () => createFromMenu(root, entry.path, "file", true) },
      { id: "new-folder", label: "新建文件夹", icon: "new-folder", disabled: workspace.busy, onSelect: () => createFromMenu(root, entry.path, "directory") },
    ] : [
      { id: "open", label: "打开文件", icon: "document", onSelect: () => { void openDocument(entry.path, root); } },
      { id: "open-split", label: "在另一面板打开", icon: "split", disabled: documentLayout.primary.tabs.length === 0, onSelect: () => {
        const layout = documentLayoutRef.current;
        const existing = documentReference(root, entry.path);
        const paneId = paneForDocument(layout, existing.id);
        if (paneId) { activateTab(existing.id, paneId); return; }
        if (!layout.split) commitDocumentLayout(current => splitDocumentLayout(current));
        void openDocument(entry.path, root, layout.split && layout.focusedPane === "secondary" ? "primary" : "secondary");
      } },
    ];
    items.push({ separator: true },
      { id: "copy-path", label: "复制完整路径", icon: "copy", onSelect: () => { void copyText(fullDocumentPath(root, entry.path), workspace.notice, "完整路径已复制"); } },
      { id: "copy-relative", label: "复制相对路径", onSelect: () => { void copyText(entry.path, workspace.notice, "相对路径已复制"); } },
      { separator: true },
      { id: "rename", label: "重命名", icon: "edit", disabled: workspace.busy, onSelect: () => setTreeEdit({ kind: "rename", path: entry.path, currentName: entry.name, workspaceRoot: root }) },
      { id: "trash", label: "移到回收站…", icon: "trash", danger: true, disabled: workspace.busy, onSelect: () => { void removeWorkspacePath(entry.path, root); } });
    openContextMenu?.(event, "文件快捷菜单", items, entry.name);
  };
  const showWorkspaceMenu = (event: ContextMenuTrigger, root: string, name: string): void => {
    openContextMenu?.(event, "文件夹快捷菜单", [
      { id: "new-file", label: "新建文件", icon: "plus", disabled: workspace.busy, onSelect: () => createFromMenu(root, "", "file") },
      { id: "new-markdown", label: "新建 Markdown 文件", icon: "document", disabled: workspace.busy, onSelect: () => createFromMenu(root, "", "file", true) },
      { id: "new-folder", label: "新建文件夹", icon: "new-folder", disabled: workspace.busy, onSelect: () => createFromMenu(root, "", "directory") },
      { separator: true },
      { id: "copy-path", label: "复制文件夹路径", icon: "copy", onSelect: () => { void copyText(root, workspace.notice, "文件夹路径已复制"); } },
      { id: "collapse", label: workspace.isWorkspaceCollapsed(root) ? "展开文件夹" : "收起文件夹", icon: "folder", onSelect: () => workspace.toggleWorkspace(root) },
      { separator: true },
      { id: "remove", label: "从程序中移除此文件夹", icon: "remove", onSelect: () => { void closeWorkspace(root); } },
    ], name);
  };
  const showSidebarPanel = (panel: Settings["sidebarPanel"]): void => {
    setSidebarPage("outline");
    updateSettings({ sidebarVisible: true, sidebarPanel: panel });
  };
  const openWorkspacePicker = (): void => {
    showSidebarPanel("files");
    void workspace.openWorkspace();
  };
  const showNavigationMenu = (event: ContextMenuTrigger): void => {
    if (event.target instanceof Element && event.target.closest('input, select, textarea, [role="dialog"], [role="menu"]')) return;
    openContextMenu?.(event, "导航快捷菜单", [
      { id: "quick-open", label: "快速打开文件", icon: "search", shortcut: "Ctrl+P", disabled: workspace.workspaces.length === 0, onSelect: () => setQuickOpen(true) },
      { id: "add-folder", label: "添加文件夹", icon: "new-folder", disabled: workspace.busy, onSelect: openWorkspacePicker },
      { separator: true },
      { id: "sidebar", label: settings.sidebarVisible ? "隐藏侧栏" : "显示侧栏", icon: "panels", onSelect: () => updateSettings({ sidebarVisible: !settings.sidebarVisible }) },
      { id: "tree", label: "显示文件目录", icon: "folder", onSelect: () => showSidebarPanel("files") },
      { id: "outline", label: "显示大纲", icon: "outline", onSelect: () => showSidebarPanel("outline") },
      { id: "bookmarks", label: "显示书签", icon: "book", onSelect: () => { showSidebarPanel("outline"); setSidebarPage("bookmarks"); } },
      { id: "filter", label: workspace.onlyMarkdown ? "显示所有文件" : "只显示 Markdown", icon: "document", disabled: workspace.workspaces.length === 0, onSelect: () => workspace.setOnlyMarkdown(!workspace.onlyMarkdown) },
      { separator: true },
      { id: "sort-name", label: "按名称排序", disabled: settings.treeSort === "name", onSelect: () => updateSettings({ treeSort: "name" }) },
      { id: "sort-modified", label: "按修改时间排序", disabled: settings.treeSort === "modified", onSelect: () => updateSettings({ treeSort: "modified" }) },
      { separator: true },
      { id: "settings", label: "外观与页面设置", icon: "settings", onSelect: () => openSettings("appearance") },
    ]);
  };
  const showPaneMenu = (event: ContextMenuTrigger, paneId: DocumentPaneId): void => {
    const layout = documentLayoutRef.current;
    openContextMenu?.(event, "面板快捷菜单", [
      { id: "open", label: "在此面板快速打开", icon: "search", shortcut: "Ctrl+P", disabled: workspace.workspaces.length === 0,
        onSelect: () => { focusDocumentPane(paneId); setQuickOpen(true); } },
      { separator: true },
      { id: "split", label: "创建文档分屏", icon: "split", disabled: layout.split || layout.primary.tabs.length === 0, onSelect: () => commitDocumentLayout(current => splitDocumentLayout(current)) },
      ...(layout.split ? [{ id: "direction", label: layout.direction === "horizontal" ? "改为上下排列" : "改为左右排列", icon: "split-vertical" as const,
        onSelect: () => commitDocumentLayout(current => ({ ...current, direction: current.direction === "horizontal" ? "vertical" : "horizontal" })) }] : []),
      { separator: true },
      { id: "close-all", label: "关闭本面板所有标签", icon: "close", disabled: layout[paneId].tabs.length === 0, onSelect: () => { void closeTabs(layout[paneId].tabs); } },
      ...(paneId === "secondary" ? [{ id: "close-pane", label: "关闭此分屏面板", onSelect: () => { void closeSplitPane(); } }] : []),
    ], paneId === "primary" ? "主文档面板" : "第二文档面板");
  };

  useEffect(() => {
    const container = previewRef.current;
    if (!container) {
      setHeadings([]);
      setActiveHeading("");
      return;
    }
    const nodes = Array.from(container.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"));
    setHeadings(nodes.map((node) => ({
      id: node.id,
      text: node.textContent ?? "",
      level: Number(node.tagName.slice(1)),
    })));
    setActiveHeading("");
  }, [focusedDocumentId, documentLayout.focusedPane, mode]);

  const renderDocumentPane = (paneId: DocumentPaneId) => {
    const pane = documentLayout[paneId];
    const visibleTabs = (documentTabPreviewLayout ?? documentLayout)[paneId].tabs;
    const activeReference = pane.tabs.find((tab) => tab.id === pane.activeId) ?? null;
    const file = activeReference ? workspace.fileFor(activeReference.root, activeReference.path) : null;
    const view = activeReference ? documentLayout.views[activeReference.id] ?? DEFAULT_DOCUMENT_VIEW : DEFAULT_DOCUMENT_VIEW;
    const dirty = activeReference ? workspace.isDocumentDirty(activeReference.root, activeReference.path) : false;
    const externalChange = activeReference ? workspace.isDocumentExternallyChanged(activeReference.root, activeReference.path) : false;
    const panePreviewRef = paneId === "primary" ? primaryPreviewRef : secondaryPreviewRef;
    const documentImageSrc = (src: string): string | null => {
      if (!activeReference || !file) return null;
      const provider = workspace.providerFor(activeReference.root);
      if (!provider) return null;
      try {
        return provider.resolveAssetUrl(joinRelPath(dirnameOf(activeReference.path), src));
      } catch {
        return null;
      }
    };
    const panelDropPosition = documentTabDropHint?.kind === "panel" && documentTabDropHint.paneId === paneId
      ? documentTabDropHint.position
      : null;
    const markReadingSurface = (target: EventTarget | null): void => {
      if (!activeReference || !(target instanceof Element)) return;
      if (target.closest('[data-testid="preview"]')) readingSurfacesRef.current[activeReference.id] = "preview";
      else if (target.closest('[data-testid="editor"]')) readingSurfacesRef.current[activeReference.id] = "source";
    };

    const handleRelativeLink = async (href: string): Promise<void> => {
      if (!activeReference || !file) return;
      workspace.activateDocument(activeReference.root, activeReference.path);
      const path = await workspace.openRelativeLink(href);
      if (path === null) return;
      const target = documentReference(activeReference.root, path);
      await openDocument(path, activeReference.root, paneId);
      if (href.includes("#")) {
        updateDocumentView(target.id, (current) => ({ ...current, mode: "split" }));
        setPendingAnchor(href.slice(href.indexOf("#") + 1));
      }
    };

    return (
      <section
        className={`document-panel${documentLayout.focusedPane === paneId ? " document-panel--focused" : ""}${panelDropPosition ? " document-panel--drop-target" : ""}`}
        aria-label={paneId === "primary" ? "主文档面板" : "第二文档面板"}
        data-testid={`document-panel-${paneId}`}
        data-pane-id={paneId}
        onPointerDownCapture={event => {
          markReadingSurface(event.target);
          if (documentLayoutRef.current.focusedPane !== paneId) focusDocumentPane(paneId);
        }}
        onFocusCapture={event => {
          markReadingSurface(event.target);
          if (documentLayoutRef.current.focusedPane !== paneId) focusDocumentPane(paneId);
        }}
        onWheelCapture={event => markReadingSurface(event.target)}
      >
        <div className="document-panel-header" data-motion-surface onContextMenu={(event) => showPaneMenu(event, paneId)}
          onKeyDown={(event) => { if (isContextMenuKey(event)) showPaneMenu(event, paneId); }}>
        <div
          className="document-tabs"
          role="tablist"
          aria-label={`${paneId === "primary" ? "主" : "第二"}面板文档`}
          data-pane-id={paneId}
        >
          {visibleTabs.map((reference, index) => {
            const tabDirty = workspace.isDocumentDirty(reference.root, reference.path);
            const insertHint = documentTabPreviewLayout === null
              && documentTabDropHint?.kind === "insert" && documentTabDropHint.paneId === paneId
              ? documentTabDropHint.index
              : -1;
            return (
              <div
                className={`document-tab-wrap${insertHint === index ? " document-tab-wrap--drop-before" : ""}${insertHint === index + 1 ? " document-tab-wrap--drop-after" : ""}`}
                key={reference.id}
                data-pane-id={paneId}
                data-tab-index={index}
                data-document-id={reference.id}
                onContextMenu={(event) => showTabMenu(event, reference, paneId)}
                onKeyDown={(event) => { if (isContextMenuKey(event)) showTabMenu(event, reference, paneId); }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={pane.activeId === reference.id}
                  className={`document-tab${pane.activeId === reference.id ? " is-active" : ""}${draggedDocumentId === reference.id ? " is-dragging" : ""}`}
                  title={`${reference.root} / ${reference.path}`}
                  data-testid="document-tab"
                  data-document-id={reference.id}
                  onClick={(event) => {
                    if (suppressDocumentTabClickRef.current) {
                      suppressDocumentTabClickRef.current = false;
                      event.preventDefault();
                      return;
                    }
                    activateTab(reference.id, paneId);
                  }}
                  onPointerDown={(event) => beginDocumentTabPointerDrag(event, reference, paneId)}
                >
                  <span className="document-tab-visual">
                    <Icon name="document" size={14} className="document-tab-icon" />
                    <span className="document-tab-label">{basenameOf(reference.path)}</span>
                    {tabDirty ? <span className="document-tab-dirty" data-testid="dirty-dot" aria-label="未保存">●</span> : null}
                  </span>
                </button>
                <button
                  type="button"
                  className="document-tab-close"
                  aria-label={`关闭 ${reference.path}`}
                  title={`关闭 ${reference.path}`}
                  data-testid="close-document-tab"
                  onClick={() => void closeTab(reference)}
                ><Icon name="close" size={13} /></button>
              </div>
            );
          })}
        </div>
        {paneId === "primary" ? (
          <div className="document-panel-actions" role="group" aria-label="主文档面板操作">
            <button
              type="button"
              className="document-panel-action"
              onClick={() => commitDocumentLayout((current) => splitDocumentLayout(current))}
              disabled={documentLayout.split || documentLayout.primary.tabs.length === 0}
              data-testid="split-documents"
              title="在旁边创建一个空文档面板"
            ><Icon name="split" /><span>创建分屏</span></button>
          </div>
        ) : null}
        {paneId === "secondary" && documentLayout.split ? (
          <div className="document-panel-actions" role="group" aria-label="第二文档面板操作">
            <button type="button" className="document-panel-action" onClick={toggleOuterDirection} data-testid="toggle-document-layout">
              <Icon name={documentLayout.direction === "horizontal" ? "split-vertical" : "split"} />
              {documentLayout.direction === "horizontal" ? "上下排列" : "左右排列"}
            </button>
            <button type="button" className="document-panel-action" aria-label="关闭第二面板" title="关闭分屏" onClick={() => void closeSplitPane()} data-testid="close-document-split">
              <Icon name="close" size={14} /><span>关闭面板</span>
            </button>
          </div>
        ) : null}
        </div>
        <EditorPane
          replacement={replacement?.documentId === activeReference?.id ? replacement ?? undefined : undefined}
          onReplacementHandled={requestId => {
            if (replacement?.requestId !== requestId) return;
            const draftId = replacement.draftId;
            setReplacement(null);
            const restored = activeReference ? workspace.fileFor(activeReference.root, activeReference.path) : null;
            if (draftId && restored) void archive.backup(archiveOwner, restored).catch(archiveData.report);
          }}
          previewHeading={documentLayout.focusedPane === paneId ? pendingAnchor : null}
          onPreviewHeadingHandled={handlePreviewHeadingHandled}
          previewRestoreOffset={activeReference && file ? (() => {
            const position = getReadingPosition(readingState, activeReference);
            return position?.previewAnchor ? resolveReadingAnchor(file.text, position.previewAnchor).from : undefined;
          })() : undefined}
          onBookmark={activeReference ? offset => addBookmark(activeReference, offset) : undefined}
          exportBusy={exportBusy}
          onExport={activeReference && file ? (format, range) => {
            const provider = workspace.providerFor(activeReference.root);
            if (!provider) return;
            const source = range ? file.text.slice(range.from, range.to) : file.text;
            setExportBusy(true);
            void import("./export/exportDocument").then(async ({ exportDocument }) => {
              const { createExportRuntime } = await import("./export/runtime");
              await exportDocument(source, activeReference.path, format, createExportRuntime(environment.kind, activeReference.root, activeReference.path, provider), workspace.notice, undefined, undefined, settings.readingStyle);
            }).catch(error => workspace.notice(`导出失败：${String(error)}`)).finally(() => setExportBusy(false));
          } : undefined}
          key={activeReference?.id ?? paneId}
          file={file}
          onQuickOpen={() => { focusDocumentPane(paneId); setQuickOpen(true); }}
          onOpenWorkspace={() => void workspace.openWorkspace()}
          documentId={activeReference?.id ?? "empty"}
          navigation={activeReference?.id === searchNavigation?.documentId ? searchNavigation ?? undefined : undefined}
          onNavigationHandled={requestId => setSearchNavigation(current => current?.requestId === requestId ? null : current)}
          editorState={activeReference ? editorStatesRef.current.get(activeReference.id) : undefined}
          onEditorStateChange={(state) => {
            if (activeReference) {
              editorStatesRef.current.set(activeReference.id, state);
              editorStateJsonRef.current.delete(activeReference.id);
            }
          }}
          editorStateJSON={activeReference ? editorStateJsonRef.current.get(activeReference.id) : undefined}
          viewState={view}
          onViewStateChange={(change) => {
            if (activeReference) updateDocumentView(activeReference.id, () => change);
          }}
          isDirty={dirty}
          externallyChanged={externalChange}
          busy={workspace.busy}
          mode={view.mode}
          onModeChange={(nextMode) => {
            if (activeReference) updateDocumentView(activeReference.id, (current) => ({ ...current, mode: nextMode }));
          }}
          onChange={(text) => { if (activeReference) workspace.setDocumentText(activeReference.root, activeReference.path, text); }}
          onEncodingChange={(encoding) => { if (activeReference) workspace.setDocumentEncoding(activeReference.root, activeReference.path, encoding); }}
          onSave={() => { if (activeReference) void workspace.saveDocument(activeReference.root, activeReference.path); }}
          onReload={() => { if (activeReference) void workspace.reloadDocument(activeReference.root, activeReference.path); }}
          onOverwrite={() => { if (activeReference) void workspace.overwriteDocument(activeReference.root, activeReference.path); }}
          onCaretChange={(position) => {
            if (documentLayoutRef.current.focusedPane === paneId) setCaret(position);
            if (activeReference) updateDocumentView(activeReference.id, (current) => ({ ...current, caretLine: position.line, caretColumn: position.column }));
          }}
          onNotice={workspace.notice}
          onOpenRelative={(href) => { void handleRelativeLink(href); }}
          imageSrc={documentImageSrc}
          previewRef={panePreviewRef}
          onHeadings={paneId === "primary" ? handlePrimaryHeadings : handleSecondaryHeadings}
          splitRatio={settings.splitRatio}
          tabSize={settings.tabSize}
          verticalSplit={settings.verticalSplit}
          onVerticalSplitChange={() => updateSettings({ verticalSplit: !settings.verticalSplit })}
          readDisk={activeReference
            ? () => workspace.providerFor(activeReference.root)!.readFile(activeReference.path).then((content) => content.text)
            : undefined}
          onSplitRatioChange={(ratio) => updateSettings({ splitRatio: ratio })}
        />
        {panelDropPosition ? (
          <div
            className={`document-panel-drop-preview document-panel-drop-preview--${panelDropPosition}`}
            data-testid="document-panel-drop-preview"
            data-drop-position={panelDropPosition}
            aria-hidden="true"
          >
            <span>{panelDropPosition === "center" ? "移动到此面板" : `放到${panelDropPosition === "left" ? "左侧" : panelDropPosition === "right" ? "右侧" : panelDropPosition === "top" ? "上方" : "下方"}创建分屏`}</span>
          </div>
        ) : null}
      </section>
    );
  };

  const toggleOuterDirection = (): void => {
    commitDocumentLayout((current) => ({ ...current, direction: current.direction === "horizontal" ? "vertical" : "horizontal" }));
  };


  return (
    <>
    <InterfaceHints />
    <main className="app">
      <header className="app-header" onContextMenu={showNavigationMenu}
        onKeyDown={(event) => { if (isContextMenuKey(event)) showNavigationMenu(event); }}>
        <span className="app-mark" aria-hidden="true"><img src={APP_LOGO} alt="" width="28" height="28" draggable={false} /></span>
        {/* 刻意不用 h1：标题大纲应当由文档内容独占，
            否则外壳标题会和文档的一级标题挤在同一层，屏幕阅读器与查询都会变混乱 */}
        <span className="app-title">{APP_NAME}</span>
        <button type="button" className="btn btn-ghost app-utility" onClick={() => { setLibraryOpen(value => !value); setGitOpen(false); }}
          aria-expanded={libraryOpen} aria-label="文档记录" data-testid="open-document-library" title="草稿恢复、最近文件与历史版本">
          <Icon name="book" /><span className="app-action-label">文档记录</span>{archiveData.state.drafts.length > 0 ? <small>{archiveData.state.drafts.length}</small> : null}
        </button>
        <button type="button" className="btn btn-ghost app-utility" aria-label="Git 更改" aria-expanded={gitOpen}
          onClick={() => { setGitOpen(value => !value); setLibraryOpen(false); }}><Icon name="code" /><span className="app-action-label">Git</span></button>

        {workspace.environmentKind === "browser" ? (
          <span className="chip chip-warn" data-testid="browser-badge" title="浏览器预览模式 · 文件操作仅存于内存；文档记录保存在本机浏览器存储">
            浏览器预览模式 · 文件操作仅存于内存
          </span>
        ) : null}

        <span className="app-spacer" />
        <button className="btn command-trigger" onClick={() => setQuickOpen(true)} title="Ctrl+P · 搜索并打开文档"
          aria-label="快速打开" data-testid="command-trigger" data-ui-hint="搜索并打开文档" data-ui-shortcut="Ctrl P">
          <Icon name="search" size={17} /><span>快速打开…</span><kbd aria-hidden="true">Ctrl P</kbd>
        </button>
        <button
          type="button"
          className="btn btn-ghost app-utility"
          onClick={() => updateSettings({ sidebarVisible: !settings.sidebarVisible })}
          aria-expanded={settings.sidebarVisible}
          aria-controls="workspace-sidebar"
          aria-label={settings.sidebarVisible ? "隐藏左侧栏" : "显示左侧栏"}
          title={settings.sidebarVisible ? "隐藏左侧栏" : "显示左侧栏"}
          data-testid="sidebar-toggle-button"
        ><Icon name="sidebar" /><span className="app-action-label">侧栏</span></button>
        <div className="view-menu-anchor" ref={viewMenuRef}>
          <button
            ref={viewMenuTriggerRef}
            type="button"
            className="btn btn-ghost app-utility"
            onClick={() => setViewMenuOpen((open) => !open)}
            aria-expanded={viewMenuOpen}
            aria-haspopup="menu"
            aria-controls="app-view-menu"
            aria-label="视图"
            title="显示面板与专注模式"
            data-ui-hint="显示面板与专注模式"
            data-testid="view-menu-trigger"
          ><Icon name="panels" /><span className="app-action-label">视图</span></button>
          <div id="app-view-menu" className="view-menu" role="menu" aria-label="视图" hidden={!viewMenuOpen}>
            <button type="button" role="menuitemcheckbox" aria-checked={settings.sidebarVisible} className="view-menu-item" data-testid="sidebar-visibility-menu-item" onClick={() => updateSettings({ sidebarVisible: !settings.sidebarVisible })}>
              <Icon name="panels" />{settings.sidebarVisible ? "隐藏侧栏" : "显示侧栏"}
            </button>
            <div className="view-menu-separator" role="separator" />
            <button type="button" role="menuitemradio" aria-checked={settings.sidebarPanel === "files"} className="view-menu-item" data-testid="sidebar-menu-files" onClick={() => showSidebarPanel("files")}>
              <Icon name="folder" />文件目录
            </button>
            <button type="button" role="menuitemradio" aria-checked={settings.sidebarPanel === "outline"} className="view-menu-item" data-testid="sidebar-menu-outline" onClick={() => showSidebarPanel("outline")}>
              <Icon name="outline" />大纲
            </button>
            <div className="view-menu-separator" role="separator" />
            <button type="button" role="menuitemcheckbox" aria-checked={focusMode} className="view-menu-item" onClick={() => setFocusMode((value) => !value)} title="F8">
              <Icon name="focus" />{focusMode ? "退出专注" : "专注"}
            </button>
          </div>
        </div>

        <div className="settings-anchor" ref={settingsAnchorRef}>
          <button type="button" className="btn btn-ghost app-utility" aria-label="主题与文字风格" title="主题与文字风格" data-ui-hint="主题与文字风格" data-testid="open-appearance-settings" aria-expanded={settingsOpen && settingsSection === "appearance"} onClick={() => openSettings("appearance")}><Icon name="palette" size={21} /></button>
          <button type="button" className="btn btn-ghost app-utility" aria-label="阅读排版设置" title="页面宽度、字号与缩放" data-ui-hint="页面宽度、字号与缩放" data-testid="open-reading-settings" aria-expanded={settingsOpen && settingsSection === "reading"} onClick={() => openSettings("reading")}><Icon name="typography" size={21} /></button>
          <button
            type="button"
            className="btn btn-ghost app-utility"
            onClick={() => openSettings("editor")}
            aria-expanded={settingsOpen && settingsSection === "editor"}
            aria-haspopup="dialog"
            data-testid="open-settings"
            title="编辑偏好与系统集成"
            aria-label="设置"
            data-ui-hint="编辑偏好与系统集成"
          >
            <Icon name="settings" /><span className="app-action-label">设置</span>
          </button>
          {settingsOpen ? (
            <SettingsPopover
              integration={<SystemIntegration kind={environment.kind} onNotice={workspace.notice} />}
              settings={{ ...settings, ...settingsDraft }}
              section={settingsSection}
              onSectionChange={setSettingsSection}
              dirty={Object.entries(settingsDraft).some(([key, value]) => settings[key as keyof Settings] !== value)}
              onSave={() => { updateSettings(settingsDraft); setSettingsDraft({}); }}
              onChange={patch => setSettingsDraft(current => ({ ...current, ...patch }))}
              onClose={closeSettings}
            />
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={openWorkspacePicker}
          disabled={workspace.busy}
          data-testid="open-workspace"
        >
          <Icon name="new-folder" />
          {workspace.workspaces.length === 0 ? "打开工作区" : "添加文件夹"}
        </button>
      </header>
      {archiveData.error ? <div className="banner banner-error" role="alert">{archiveData.error}</div> : null}
      {libraryOpen ? <div className="workspace-utility-panel" onKeyDown={event => { if (event.key === "Escape") setLibraryOpen(false); }}>
        <DocumentLibrary state={archiveData.state} currentOwner={archiveOwner} busy={workspace.busy} error={archiveData.error}
          current={focusedFile ? { root: focusedFile.workspaceRoot, path: focusedFile.path, text: focusedFile.text } : undefined}
          onClose={() => setLibraryOpen(false)} onOpen={record => { void openArchiveRecord(record).catch(archiveData.report); }}
          onRestoreDraft={record => { void restoreArchive(record); }} onRestoreVersion={record => { void restoreArchive(record); }}
          onDiscardDraft={record => { void (record.owner === archiveOwner ? archiveData.discard([{ workspaceRoot: record.root, path: record.path }]) : archive.removeDraft(record.id)).catch(archiveData.report); }}
          onDownloadDraft={record => {
            void import("./runtime/recovery").then(module => module.downloadRecovery(environment.kind, record))
              .then(saved => workspace.notice(saved ? "已导出 UTF-8 草稿副本；原备份仍保留" : "已取消导出草稿副本")).catch(archiveData.report);
          }} />
      </div> : null}
      {gitOpen ? <div className="workspace-utility-panel" onKeyDown={event => { if (event.key === "Escape") setGitOpen(false); }}>
        <GitChanges kind={environment.kind} roots={workspace.workspaces} activeRoot={workspace.workspace?.root}
          onOpen={(root, path) => { void openDocument(path, root); }} onClose={() => setGitOpen(false)} />
      </div> : null}

      {workspace.error ? (
        <div className="banner banner-error" role="alert" data-testid="error-banner">
          <span>{workspace.error}</span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={workspace.dismissError}
            data-testid="dismiss-error"
          >
            知道了
          </button>
        </div>
      ) : null}

      <div
        className={`app-body${workspace.workspaces.length > 0 ? " app-body--workspace" : ""}${focusMode || !settings.sidebarVisible ? " app-body--focused" : ""}`}
        ref={appBodyRef}
      >
        <aside id="workspace-sidebar" className="sidebar" aria-label="工作区" hidden={!settings.sidebarVisible || focusMode} ref={sidebarRef} onContextMenu={showNavigationMenu}
          onKeyDown={(event) => { if (isContextMenuKey(event)) showNavigationMenu(event); }}>
          <div className="sidebar-panel-tabs" role="group" aria-label="侧栏内容">
            <button type="button" aria-pressed={settings.sidebarPanel === "files"} data-testid="sidebar-tab-files" onClick={() => updateSettings({ sidebarPanel: "files" })}>
              <Icon name="folder" size={15} /><span>文件目录</span>
            </button>
            <button type="button" aria-pressed={settings.sidebarPanel === "outline"} data-testid="sidebar-tab-outline" onClick={() => updateSettings({ sidebarPanel: "outline" })}>
              <Icon name="outline" size={15} /><span>大纲</span>
            </button>
          </div>
          {workspace.workspaces.length > 0 ? (
            settings.sidebarPanel === "files" ? (
              <nav className="tree-pane" aria-label="文件树">
                <div className="sidebar-section-title library-heading" data-motion-surface>
                  <span className="library-symbol" aria-hidden="true"><Icon name="folder-open" size={20} /></span>
                  <span className="library-heading-copy"><span>文件库</span>
                    <span className="sidebar-section-count">{workspace.workspaces.length} 个目录</span>
                  </span>
                  <button type="button" className="tree-action" aria-label="全文搜索" title="全文搜索 · Ctrl+Shift+F" data-ui-hint="搜索文件内容" data-ui-shortcut="Ctrl Shift F"
                    onClick={() => { setQuickOpen(false); setFullTextSearch(true); }}><Icon name="text-search" size={17} /></button>
                  <button type="button" className="tree-action library-search" aria-label="在文件库中搜索" title="搜索文件 · Ctrl+P"
                    data-ui-hint="搜索文件库" data-ui-shortcut="Ctrl P"
                    onClick={() => setQuickOpen(true)}><Icon name="search" size={17} /></button>
                </div>
                <div className="tree-toolbar">
                  <label>排序 <select aria-label="文件排序" value={settings.treeSort} onChange={e => updateSettings({ treeSort: e.target.value as "name" | "modified" })}>
                    <option value="name">名称</option><option value="modified">修改时间</option>
                  </select></label>
                  <label className="switch tree-filter">
                    <input
                      type="checkbox"
                      checked={workspace.onlyMarkdown}
                      onChange={(event) => workspace.setOnlyMarkdown(event.target.checked)}
                      data-testid="only-markdown"
                    />
                    只看 .md
                  </label>
                </div>
                {workspace.workspaces.map((info) => {
                  const collapsed = workspace.isWorkspaceCollapsed(info.root);
                  const fileInGroup = focusedFile?.workspaceRoot === info.root;
                  const groupDirectory = fileInGroup && focusedFile
                    ? dirnameOf(focusedFile.path)
                    : "";
                  const groupEdit = treeEdit?.workspaceRoot === info.root ? treeEdit : null;
                  return (
                    <section className="workspace-group" key={info.root}>
                      <div className="workspace-group-head" title={info.root}
                        onContextMenu={(event) => showWorkspaceMenu(event, info.root, info.name)}
                        onKeyDown={(event) => { if (isContextMenuKey(event)) showWorkspaceMenu(event, info.root, info.name); }}>
                        <button
                          type="button"
                          className="workspace-group-toggle"
                          aria-expanded={!collapsed}
                          aria-label={`${collapsed ? "展开" : "收起"} ${info.name}`}
                          onClick={() => workspace.toggleWorkspace(info.root)}
                          data-testid={`workspace-toggle-${info.name}`}
                        >
                          <Icon name="chevron" size={12} className={collapsed ? "workspace-chevron" : "workspace-chevron is-expanded"} />
                          <span className="workspace-group-name" data-testid="workspace-name">{info.name}</span>
                        </button>
                        <div className="workspace-group-actions">
                          <button
                            type="button"
                            className="tree-action"
                            title={`新建 Markdown 文件（默认 .md；位置：${groupDirectory || "工作区根目录"}）`}
                            aria-label={`在 ${info.name} 中新建 Markdown 文件`}
                            data-ui-hint="新建 Markdown 文件（默认 .md，可指定其他扩展名）"
                            data-testid={workspace.workspaces.length === 1 ? "new-file" : `new-file-${info.name}`}
                            onClick={() => {
                              workspace.expandDirectory(groupDirectory, info.root);
                              setTreeEdit({ kind: "create", parent: groupDirectory, entryKind: "file", defaultMarkdown: true, workspaceRoot: info.root });
                            }}
                          ><Icon name="document-plus" size={14} /></button>
                          <button
                            type="button"
                            className="tree-action"
                            title={`新建文件夹（位置：${groupDirectory || "工作区根目录"}）`}
                            aria-label={`在 ${info.name} 中新建文件夹`}
                            data-ui-hint="新建文件夹"
                            data-testid={workspace.workspaces.length === 1 ? "new-directory" : `new-directory-${info.name}`}
                            onClick={() => {
                              workspace.expandDirectory(groupDirectory, info.root);
                              setTreeEdit({ kind: "create", parent: groupDirectory, entryKind: "directory", workspaceRoot: info.root });
                            }}
                          ><Icon name="new-folder" size={14} /></button>
                          <button
                            type="button"
                            className="tree-action tree-action-danger workspace-remove"
                            title={`从程序中移除 ${info.name}`}
                            aria-label={`从程序中移除 ${info.name}`}
                            data-ui-hint="从程序中移除此文件夹（保留磁盘文件）"
                            data-testid={`remove-workspace-${info.name}`}
                            onClick={() => void closeWorkspace(info.root)}
                          ><Icon name="remove" size={14} /></button>
                        </div>
                      </div>
                      {!collapsed ? (
                        <FileTree
                          entriesFor={(path) => [...workspace.entriesFor(path, info.root)].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "directory" ? -1 : 1) || (settings.treeSort === "modified" ? (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) : 0) || a.name.localeCompare(b.name))}
                          isExpanded={(path) => workspace.isExpanded(path, info.root)}
                          currentPath={fileInGroup ? focusedFile?.path ?? null : null}
                          onToggle={(path) => void workspace.toggleDirectory(path, info.root)}
                          onOpen={(path) => void openDocument(path, info.root)}
                          edit={groupEdit}
                          onEditChange={(next) => setTreeEdit(next ? { ...next, workspaceRoot: info.root } : null)}
                          onCreate={(parent, name, kind) => {
                            setTreeEdit(null);
                            void workspace.createEntry(parent, name, kind, info.root).then((path) => {
                              if (path && kind === "file") return openDocument(path, info.root);
                            });
                          }}
                          onCreateMarkdown={(parent) => createFromMenu(info.root, parent, "file", true)}
                          onRename={(path, newName) => {
                            setTreeEdit(null);
                            void askConfirm({ title: "确认重命名", message: `将 ${path} 重命名为 ${newName}？`, confirmLabel: "重命名" }).then(confirmed => { if (confirmed) return renameWorkspacePath(path, newName, info.root); });
                          }}
                          onRemove={(path) => void removeWorkspacePath(path, info.root)}
                          onContextMenu={(event, entry) => showTreeMenu(event, entry, info.root)}
                        />
                      ) : null}
                    </section>
                  );
                })}
              </nav>
            ) : (
              <section className="outline-pane sidebar-content-pane" role="region" aria-label={sidebarPage === "outline" ? "大纲" : "书签"} data-testid="sidebar-outline-panel">
                <div className="sidebar-head reading-panel-switch">
                  <button type="button" aria-pressed={sidebarPage === "outline"} data-testid="sidebar-page-outline" onClick={() => setSidebarPage("outline")}><Icon name="outline" size={14} />大纲</button>
                  <button type="button" aria-pressed={sidebarPage === "bookmarks"} data-testid="sidebar-page-bookmarks" onClick={() => setSidebarPage("bookmarks")}><Icon name="book" size={14} />书签</button>
                  <span className="sidebar-section-count">{sidebarPage === "outline" ? headings.length : readingState.bookmarks.length}</span>
                </div>
                {sidebarPage === "outline" ? <Outline activeId={activeHeading} headings={headings} onSelect={handleOutlineSelect} /> : <BookmarksPanel
                  bookmarks={readingState.bookmarks}
                  loadedRoots={workspaceRoots}
                  onOpen={bookmark => void openBookmark(bookmark)}
                  onRename={(id, label) => { changeReadingState(current => renameReadingBookmark(current, id, label)); workspace.notice("书签名称已更新"); }}
                  onRemove={id => { changeReadingState(current => removeReadingBookmark(current, id)); workspace.notice("书签已删除"); }}
                  onAdd={focusedReference ? () => addBookmark(focusedReference) : undefined}
                />}
              </section>
            )
          ) : (
            <button type="button" className="sidebar-empty sidebar-empty-open" data-testid="empty-workspace-open" disabled={workspace.busy} onClick={openWorkspacePicker} aria-label="选择文件夹并打开工作区">
              <span className="empty-glyph" aria-hidden="true"><Icon name="folder" size={26} /></span>
              <span className="empty-title">还没有打开工作区</span>
              <span className="empty-hint">点击这里，选择文件夹并打开工作区。</span>
            </button>
          )}
        </aside>

        {/* 侧栏宽度（R-39）：手柄是独立的一列，拖动时只改 --sidebar-w */}
        {workspace.workspaces.length > 0 && settings.sidebarVisible && !focusMode ? (
          <ResizeHandle
            orientation="vertical"
            containerRef={appBodyRef}
            cssVariable="--sidebar-w"
            value={settings.sidebarWidth}
            min={180}
            max={480}
            otherMin={360}
            resetValue={272}
            label="调整工作区面板宽度"
            testId="sidebar-resize"
            onCommit={(next) => updateSettings({ sidebarWidth: next })}
          />
        ) : null}

        <div
          className={`documents-layout${documentLayout.split ? ` documents-layout--split documents-layout--${documentLayout.direction}` : ""}`}
          data-testid="documents-layout"
          ref={documentsLayoutRef}
          style={documentLayout.split
            ? documentLayout.direction === "vertical"
              ? { gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: `${Math.round(documentLayout.ratio * 10000) / 10000}fr var(--split-handle-w) ${Math.round((1 - documentLayout.ratio) * 10000) / 10000}fr` }
              : { gridTemplateColumns: `${Math.round(documentLayout.ratio * 10000) / 10000}fr var(--split-handle-w) ${Math.round((1 - documentLayout.ratio) * 10000) / 10000}fr`, gridTemplateRows: "minmax(0, 1fr)" }
            : undefined}
        >
          {renderDocumentPane("primary")}
          {documentLayout.split ? (
            <>
              <SplitHandle
                vertical={documentLayout.direction === "vertical"}
                containerRef={documentsLayoutRef}
                ratio={documentLayout.ratio}
                onChange={changeOuterSplitRatio}
                label={documentLayout.direction === "vertical" ? "调整上下文档面板高度" : "调整左右文档面板宽度"}
                testId="document-layout-split-handle"
              />
              {renderDocumentPane("secondary")}
            </>
          ) : null}
        </div>
      </div>

      <StatusBar
        workspaceName={workspace.workspace?.name ?? null}
        filePath={focusedFile?.path ?? null}
        eol={focusedFile?.eol ?? null}
        isDirty={focusedReference ? workspace.isDocumentDirty(focusedReference.root, focusedReference.path) : false}
        externallyChanged={focusedReference ? workspace.isDocumentExternallyChanged(focusedReference.root, focusedReference.path) : false}
        text={focusedFile?.text ?? ""}
        caret={caret}
        status={workspace.status}
      />

      {/* 应用内确认框（R-06 / R-11）：挂在 body 上，不参与主布局 */}
      {confirmNode}
      {unsavedDocuments ? <UnsavedDocumentsDialog documents={unsavedDocuments} onChoose={(choice) => void settleUnsavedChoice(choice)} /> : null}
      {transferConflictPath !== null ? <DocumentTransferConflictDialog path={transferConflictPath} onChoose={settleTransferConflict} /> : null}
      {quickOpen ? <QuickOpen roots={workspace.workspaces} providerFor={workspace.providerFor} onlyMarkdown={workspace.onlyMarkdown}
        onClose={() => setQuickOpen(false)} onOpen={item => { setQuickOpen(false); void openDocument(item.path, item.root); }} /> : null}
      {fullTextSearch ? <WorkspaceSearch roots={workspace.workspaces} providerFor={workspace.providerFor} buffers={workspace.documents}
        onClose={() => setFullTextSearch(false)} onOpen={(hit, query, caseSensitive) => { void openSearchHit(hit, query, caseSensitive); }} /> : null}
    </main>
    {documentTabDragGhost ? createPortal(
      <div
        ref={documentTabGhostElementRef}
        className="document-tab-drag-ghost"
        data-testid="document-tab-drag-ghost"
        aria-hidden="true"
        style={{
          width: documentTabDragGhost.width,
          height: documentTabDragGhost.height,
          transform: `translate3d(${documentTabDragGhost.left}px, ${documentTabDragGhost.top}px, 0)`,
        }}
      >
        <span className="document-tab-drag-ghost-label">{documentTabDragGhost.label}</span>
        {documentTabDragGhost.dirty ? <span className="document-tab-dirty">●</span> : null}
        <span className="document-tab-drag-ghost-close">×</span>
      </div>,
      document.body,
    ) : null}
    {remoteDocumentTabDragGhost ? createPortal(
      <div
        className="document-tab-drag-ghost document-tab-drag-ghost--remote"
        data-testid="document-tab-drag-ghost-remote"
        aria-hidden="true"
        style={{
          width: remoteDocumentTabDragGhost.width,
          height: remoteDocumentTabDragGhost.height,
          transform: `translate3d(${remoteDocumentTabDragGhost.left}px, ${remoteDocumentTabDragGhost.top}px, 0)`,
        }}
      >
        <span className="document-tab-drag-ghost-label">{remoteDocumentTabDragGhost.label}</span>
        {remoteDocumentTabDragGhost.dirty ? <span className="document-tab-dirty">●</span> : null}
        <span className="document-tab-drag-ghost-close">×</span>
      </div>,
      document.body,
    ) : null}
    </>
  );
}

export default function App() {
  return <ContextMenuProvider><ReaderApp /></ContextMenuProvider>;
}
