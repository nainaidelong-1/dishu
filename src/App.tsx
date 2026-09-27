/**
 * 应用外壳：装配运行环境、工作区状态与三个界面区块。
 *
 * 这一层刻意保持"薄"——业务逻辑都在 `useWorkspace`，因此界面测试可以只替换环境
 * （注入内存 provider）就能驱动完整主链路，不需要原生层。
 */

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from "react";
import type { EditorState } from "@codemirror/state";

import "./App.css";
import { QuickOpen, indexFiles } from "./components/QuickOpen";
import { EditorPane, type ViewMode } from "./components/EditorPane";
import { FileTree, type TreeEdit } from "./components/FileTree";
import { Outline, type HeadingInfo } from "./components/Outline";
import { SettingsPopover } from "./components/SettingsPopover";
import { StatusBar } from "./components/StatusBar";
import { createEnvironment } from "./storage/environment";
import { basenameOf, dirnameOf, isUnderPath, isMarkdownPath, joinRelPath } from "./storage/paths";
import { resolveAnchor } from "./markdown/render";
import type { CaretPosition } from "./workspace/caret";
import { useConfirmPrompt } from "./components/ConfirmDialog";
import { ResizeHandle } from "./components/ResizeHandle";
import { UnsavedDocumentsDialog, type UnsavedDocumentsChoice } from "./components/UnsavedDocumentsDialog";
import {
  activateDocumentInLayout,
  addDocumentToLayout,
  closeDocumentInLayout,
  closeSecondaryPane,
  DEFAULT_DOCUMENT_VIEW,
  documentReference,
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
import type { DirtyDocumentReference } from "./workspace/confirm";
import { SplitHandle } from "./components/SplitHandle";
import { useCloseGuard } from "./workspace/useCloseGuard";
import { useWorkspace } from "./workspace/useWorkspace";
import { useSettings } from "./settings/useSettings";
import { subscribeToDroppedPaths } from "./runtime/openPathEvents";
import { subscribeToPendingOpenPaths } from "./runtime/pendingOpenPaths";
import type { UnlistenFn } from "@tauri-apps/api/event";

const DOCUMENT_TAB_DRAG_TYPE = "application/x-mdreader-document-tab";

type DocumentTabDropHint =
  | { kind: "insert"; paneId: DocumentPaneId; index: number }
  | { kind: "panel"; paneId: DocumentPaneId; position: DocumentSplitEdge | "center" };

function documentIdFromTransfer(dataTransfer: DataTransfer, fallback: string | null): string | null {
  const raw = dataTransfer.getData(DOCUMENT_TAB_DRAG_TYPE);
  if (!raw) return fallback;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "string" ? value : fallback;
  } catch {
    return fallback;
  }
}

function splitEdgeAtPoint(element: HTMLElement, clientX: number, clientY: number): DocumentSplitEdge | "center" {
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

function App() {
  const environment = useMemo(() => createEnvironment(), []);
  // 确认一律走应用内模态（R-06 / R-11）：不依赖原生对话框的行为，
  // 端到端能直接点按钮，且文案与样式跟随应用设计系统
  const { ask: askConfirm, node: confirmNode } = useConfirmPrompt();
  const workspaceRef = useRef<ReturnType<typeof useWorkspace> | null>(null);
  const editorStatesRef = useRef(new Map<string, EditorState>());
  const [unsavedDocuments, setUnsavedDocuments] = useState<DirtyDocumentReference[] | null>(null);
  const resolveUnsavedRef = useRef<((continueOperation: boolean) => void) | null>(null);
  const [draggedDocumentId, setDraggedDocumentId] = useState<string | null>(null);
  const [documentTabDropHint, setDocumentTabDropHint] = useState<DocumentTabDropHint | null>(null);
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
  const workspace = useWorkspace(environment, { confirmDiscard, confirmDelete });
  workspaceRef.current = workspace;
  const { settings, update: updateSettings } = useSettings();
  const [documentLayout, setDocumentLayout] = useState<DocumentLayout>(() => readDocumentLayout());
  const documentLayoutRef = useRef(documentLayout);
  documentLayoutRef.current = documentLayout;
  const [caret, setCaret] = useState<CaretPosition>({ line: 1, column: 1 });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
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

  const commitDocumentLayout = useCallback((change: (current: DocumentLayout) => DocumentLayout): void => {
    const next = change(documentLayoutRef.current);
    const openIds = new Set([...next.primary.tabs, ...next.secondary.tabs].map((reference) => reference.id));
    for (const id of editorStatesRef.current.keys()) {
      if (!openIds.has(id)) editorStatesRef.current.delete(id);
    }
    documentLayoutRef.current = next;
    setDocumentLayout(next);
  }, []);

  const addOpenedDocument = useCallback((current: DocumentLayout, reference: DocumentReference, targetPane: DocumentPaneId): DocumentLayout => {
    const existed = paneForDocument(current, reference.id) !== null;
    const next = addDocumentToLayout(current, reference, targetPane);
    if (existed || isMarkdownPath(reference.path)) return next;
    return {
      ...next,
      views: { ...next.views, [reference.id]: { ...DEFAULT_DOCUMENT_VIEW, mode: "source" } },
    };
  }, []);

  const openDocument = useCallback(async (path: string, root: string, targetPane?: DocumentPaneId): Promise<void> => {
    const opened = await workspace.openFile(path, root);
    if (!opened) return;
    const reference = documentReference(root, path);
    commitDocumentLayout((current) => addOpenedDocument(current, reference, targetPane ?? current.focusedPane));
  }, [addOpenedDocument, commitDocumentLayout, workspace.openFile]);

  const openExternalPath = useCallback(async (path: string): Promise<void> => {
    const target = await workspace.openExternalPath(path);
    if (!target?.filePath) return;
    const reference = documentReference(target.root, target.filePath);
    commitDocumentLayout((current) => addOpenedDocument(current, reference, current.focusedPane));
  }, [addOpenedDocument, commitDocumentLayout, workspace.openExternalPath]);

  const settleUnsavedChoice = useCallback(async (choice: UnsavedDocumentsChoice): Promise<void> => {
    const pending = unsavedDocuments;
    if (!pending) return;
    let proceed = choice === "discard";
    if (choice === "save") proceed = await workspace.saveDocuments(pending);
    const resolve = resolveUnsavedRef.current;
    resolveUnsavedRef.current = null;
    setUnsavedDocuments(null);
    resolve?.(proceed);
  }, [unsavedDocuments, workspace.saveDocuments]);

  useEffect(() => {
    writeDocumentLayout(documentLayout);
  }, [documentLayout]);

  useEffect(() => {
    openExternalPathRef.current = openExternalPath;
    openWorkspaceRef.current = workspace.openWorkspace;
    noticeRef.current = workspace.notice;
    settingsRef.current = settings;
  }, [settings, openExternalPath, workspace.openWorkspace, workspace.notice]);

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
    : workspace.file;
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

  const filePath = focusedFile?.path ?? null;
  const fileIsMarkdown = filePath !== null && isMarkdownPath(filePath);

  // 大纲（R-22）：标题来自预览渲染后的真实 DOM
  const [headings, setHeadings] = useState<HeadingInfo[]>([]);
  const primaryPreviewRef = useRef<HTMLDivElement | null>(null);
  const secondaryPreviewRef = useRef<HTMLDivElement | null>(null);
  const previewRef = documentLayout.focusedPane === "primary" ? primaryPreviewRef : secondaryPreviewRef;
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);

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

  useEffect(() => {
    if (pendingAnchor === null) return;
    const container = previewRef.current;
    if (container === null) return;
    const target = resolveAnchor(container, `#${pendingAnchor}`);
    target?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (target) setPendingAnchor(null);
  }, [pendingAnchor, mode, headings]);

  // R-11：脏着关窗口要拦一下。浏览器预览形态走 beforeunload（尽力而为），
  // Tauri 形态用原生对话框，确认后才真正关窗。
  // 关闭窗口时的保护也走同一个应用内确认框（原生确认框在本环境会静默放行）
  // 关闭窗口时的保护也走同一个应用内确认框（原生确认框在本环境会静默放行）
  useCloseGuard(workspace.hasDirtyDocuments, environment.kind, confirmDiscard, workspace.documents);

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
        if (await workspace.openFile(reference.path, reference.root)) restoredDocumentIdsRef.current.add(reference.id);
      }
      if (cancelled) return;
      const current = documentLayoutRef.current;
      const selectedPane = current[current.focusedPane];
      const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId);
      if (selected) workspace.activateDocument(selected.root, selected.path);
    };
    void restore();
    return () => { cancelled = true; };
  }, [registeredRootsKey, workspaceRestoreReady, workspace.workspaces.length, workspace.activateDocument, workspace.openFile, workspace.providerFor]);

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

  const activateTab = useCallback((id: string, paneId?: DocumentPaneId): void => {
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
  }, [commitDocumentLayout, workspace.activateDocument]);

  const focusDocumentPane = useCallback((paneId: DocumentPaneId): void => {
    const pane = documentLayoutRef.current[paneId];
    if (pane.activeId) activateTab(pane.activeId, paneId);
    else commitDocumentLayout((current) => ({ ...current, focusedPane: paneId }));
  }, [activateTab, commitDocumentLayout]);

  const beginDocumentTabDrag = useCallback((event: ReactDragEvent<HTMLButtonElement>, reference: DocumentReference, paneId: DocumentPaneId): void => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(DOCUMENT_TAB_DRAG_TYPE, JSON.stringify(reference.id));
    setDraggedDocumentId(reference.id);
    activateTab(reference.id, paneId);
  }, [activateTab]);

  const endDocumentTabDrag = useCallback((): void => {
    setDraggedDocumentId(null);
    setDocumentTabDropHint(null);
  }, []);

  const commitDocumentTabMove = useCallback((id: string, targetPaneId: DocumentPaneId, targetIndex: number): boolean => {
    const current = documentLayoutRef.current;
    const sourcePaneId = paneForDocument(current, id);
    const reference = sourcePaneId ? current[sourcePaneId].tabs.find((tab) => tab.id === id) : undefined;
    if (!sourcePaneId || !reference) return false;
    const next = moveDocumentTab(current, id, targetPaneId, targetIndex);
    if (next === current) {
      if (sourcePaneId !== targetPaneId && sourcePaneId === "primary" && current.primary.tabs.length === 1) {
        workspace.notice("主面板至少保留一个已打开文档");
      }
      return false;
    }
    workspace.activateDocument(reference.root, reference.path);
    commitDocumentLayout(() => next);
    return true;
  }, [commitDocumentLayout, workspace.activateDocument, workspace.notice]);

  const handleTabDragOver = useCallback((event: ReactDragEvent<HTMLElement>, paneId: DocumentPaneId, targetIndex: number, targetId?: string): void => {
    const id = documentIdFromTransfer(event.dataTransfer, draggedDocumentId);
    if (!id || !paneForDocument(documentLayoutRef.current, id)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    let visualIndex = targetIndex;
    if (targetId) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX >= rect.left + rect.width / 2) visualIndex += 1;
    }
    setDocumentTabDropHint({ kind: "insert", paneId, index: visualIndex });
  }, [draggedDocumentId]);

  const handleTabDrop = useCallback((event: ReactDragEvent<HTMLElement>, paneId: DocumentPaneId, targetIndex: number, targetId?: string): void => {
    const id = documentIdFromTransfer(event.dataTransfer, draggedDocumentId);
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    let insertionIndex = targetIndex;
    if (targetId) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX >= rect.left + rect.width / 2) insertionIndex += 1;
    }
    const current = documentLayoutRef.current;
    const sourcePaneId = paneForDocument(current, id);
    if (sourcePaneId === paneId) {
      const sourceIndex = current[paneId].tabs.findIndex((tab) => tab.id === id);
      if (sourceIndex >= 0 && sourceIndex < insertionIndex) insertionIndex -= 1;
    }
    commitDocumentTabMove(id, paneId, insertionIndex);
    endDocumentTabDrag();
  }, [commitDocumentTabMove, draggedDocumentId, endDocumentTabDrag]);

  const handleDocumentPanelDragOver = useCallback((event: ReactDragEvent<HTMLElement>, paneId: DocumentPaneId): void => {
    const id = documentIdFromTransfer(event.dataTransfer, draggedDocumentId);
    const current = documentLayoutRef.current;
    const sourcePaneId = id ? paneForDocument(current, id) : null;
    if (!sourcePaneId) return;
    const position = splitEdgeAtPoint(event.currentTarget, event.clientX, event.clientY);
    if (!current.split && paneId === "primary" && position !== "center") {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      setDocumentTabDropHint({ kind: "panel", paneId, position });
    } else if (current.split && sourcePaneId !== paneId) {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      setDocumentTabDropHint({ kind: "panel", paneId, position: "center" });
    }
  }, [draggedDocumentId]);

  const handleDocumentPanelDrop = useCallback((event: ReactDragEvent<HTMLElement>, paneId: DocumentPaneId): void => {
    const id = documentIdFromTransfer(event.dataTransfer, draggedDocumentId);
    if (!id) return;
    const current = documentLayoutRef.current;
    const sourcePaneId = paneForDocument(current, id);
    if (!sourcePaneId) return;
    event.preventDefault();
    event.stopPropagation();

    if (current.split) {
      if (sourcePaneId !== paneId) commitDocumentTabMove(id, paneId, current[paneId].tabs.length);
    } else if (paneId === "primary") {
      const position = splitEdgeAtPoint(event.currentTarget, event.clientX, event.clientY);
      if (position !== "center") {
        const next = splitDocumentWithTab(current, id, position);
        if (next !== current) {
          const reference = current.primary.tabs.find((tab) => tab.id === id);
          if (reference) workspace.activateDocument(reference.root, reference.path);
          commitDocumentLayout(() => next);
          if (current.primary.tabs.length === 1) workspace.notice("已创建空分屏，请从文件树或快速打开选择另一份文档");
        }
      }
    }
    endDocumentTabDrag();
  }, [commitDocumentLayout, commitDocumentTabMove, draggedDocumentId, endDocumentTabDrag, workspace.activateDocument, workspace.notice]);

  const closeTab = useCallback(async (reference: DocumentReference): Promise<void> => {
    const dirtyReference = { workspaceRoot: reference.root, path: reference.path };
    if (workspace.isDocumentDirty(reference.root, reference.path) && !(await confirmDiscard([dirtyReference]))) return;
    const next = closeDocumentInLayout(documentLayoutRef.current, reference.id);
    workspace.closeDocument(reference.root, reference.path);
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId)
      ?? next.primary.tabs.find((tab) => tab.id === next.primary.activeId)
      ?? next.secondary.tabs.find((tab) => tab.id === next.secondary.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, confirmDiscard, workspace.activateDocument, workspace.closeDocument, workspace.isDocumentDirty]);

  const closeSplitPane = useCallback(async (): Promise<void> => {
    const current = documentLayoutRef.current;
    if (!current.split) return;
    if (!(await confirmDiscard(current.secondary.tabs.map((reference) => ({ workspaceRoot: reference.root, path: reference.path }))))) return;
    for (const reference of current.secondary.tabs) workspace.closeDocument(reference.root, reference.path);
    const next = closeSecondaryPane(current);
    commitDocumentLayout(() => next);
    const selected = next.primary.tabs.find((tab) => tab.id === next.primary.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, confirmDiscard, workspace.activateDocument, workspace.closeDocument]);

  const closeWorkspace = useCallback(async (root: string): Promise<void> => {
    if (!(await workspace.closeWorkspace(root))) return;
    const next = removeDocumentsFromLayout(documentLayoutRef.current, (reference) =>
      documentReference(root, reference.path).id === reference.id,
    );
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, workspace.activateDocument, workspace.closeWorkspace]);

  const removeWorkspacePath = useCallback(async (path: string, root: string): Promise<void> => {
    if (!(await workspace.removeEntry(path, root))) return;
    const next = removeDocumentsFromLayout(documentLayoutRef.current, (reference) =>
      documentReference(root, reference.path).id === reference.id && isUnderPath(reference.path, path),
    );
    commitDocumentLayout(() => next);
    const selectedPane = next[next.focusedPane];
    const selected = selectedPane.tabs.find((tab) => tab.id === selectedPane.activeId);
    if (selected) workspace.activateDocument(selected.root, selected.path);
  }, [commitDocumentLayout, workspace.activateDocument, workspace.removeEntry]);

  const renameWorkspacePath = useCallback(async (path: string, newName: string, root: string): Promise<void> => {
    if (!(await workspace.renameEntry(path, newName, root))) return;
    const target = joinRelPath(dirnameOf(path), newName);
    const oldId = documentReference(root, path).id;
    const newId = documentReference(root, target).id;
    const retainedState = editorStatesRef.current.get(oldId);
    if (retainedState) {
      editorStatesRef.current.delete(oldId);
      editorStatesRef.current.set(newId, retainedState);
    }
    commitDocumentLayout((current) => remapDocumentsInLayout(current, root, path, target));
  }, [commitDocumentLayout, workspace.renameEntry]);

  const updateDocumentView = useCallback((id: string, change: (current: DocumentViewState) => DocumentViewState): void => {
    commitDocumentLayout((current) => {
      if (paneForDocument(current, id) === null) return current;
      return { ...current, views: { ...current.views, [id]: change(current.views[id] ?? { ...DEFAULT_DOCUMENT_VIEW }) } };
    });
  }, [commitDocumentLayout]);

  const changeOuterSplitRatio = useCallback((ratio: number): void => {
    commitDocumentLayout((current) => ({ ...current, ratio }));
  }, [commitDocumentLayout]);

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
        onDragOver={(event) => handleDocumentPanelDragOver(event, paneId)}
        onDrop={(event) => handleDocumentPanelDrop(event, paneId)}
        onDragLeave={(event) => {
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          setDocumentTabDropHint((current) => current?.kind === "panel" && current.paneId === paneId ? null : current);
        }}
        onPointerDownCapture={() => {
          if (documentLayoutRef.current.focusedPane !== paneId) focusDocumentPane(paneId);
        }}
        onFocusCapture={() => {
          if (documentLayoutRef.current.focusedPane !== paneId) focusDocumentPane(paneId);
        }}
      >
        <div
          className="document-tabs"
          role="tablist"
          aria-label={`${paneId === "primary" ? "主" : "第二"}面板文档`}
          onDragOver={(event) => handleTabDragOver(event, paneId, pane.tabs.length)}
          onDrop={(event) => handleTabDrop(event, paneId, pane.tabs.length)}
          onDragLeave={(event) => {
            if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
            setDocumentTabDropHint((current) => current?.kind === "insert" && current.paneId === paneId ? null : current);
          }}
        >
          {pane.tabs.map((reference, index) => {
            const tabDirty = workspace.isDocumentDirty(reference.root, reference.path);
            const insertHint = documentTabDropHint?.kind === "insert" && documentTabDropHint.paneId === paneId
              ? documentTabDropHint.index
              : -1;
            return (
              <div
                className={`document-tab-wrap${insertHint === index ? " document-tab-wrap--drop-before" : ""}${insertHint === index + 1 ? " document-tab-wrap--drop-after" : ""}`}
                key={reference.id}
                onDragOver={(event) => handleTabDragOver(event, paneId, index, reference.id)}
                onDrop={(event) => handleTabDrop(event, paneId, index, reference.id)}
              >
                <button
                  type="button"
                  role="tab"
                  draggable
                  aria-selected={pane.activeId === reference.id}
                  className={`document-tab${pane.activeId === reference.id ? " is-active" : ""}`}
                  title={`${reference.root} / ${reference.path}`}
                  data-testid="document-tab"
                  data-document-id={reference.id}
                  onClick={() => activateTab(reference.id, paneId)}
                  onDragStart={(event) => beginDocumentTabDrag(event, reference, paneId)}
                  onDragEnd={endDocumentTabDrag}
                >
                  <span>{basenameOf(reference.path)}</span>
                  {tabDirty ? <span className="document-tab-dirty" aria-label="未保存">●</span> : null}
                </button>
                <button
                  type="button"
                  className="document-tab-close"
                  aria-label={`关闭 ${reference.path}`}
                  title={`关闭 ${reference.path}`}
                  data-testid="close-document-tab"
                  onClick={() => void closeTab(reference)}
                >×</button>
              </div>
            );
          })}
          {paneId === "secondary" && documentLayout.split ? (
            <button type="button" className="document-tab-action" aria-label="关闭第二面板" onClick={() => void closeSplitPane()}>关闭面板</button>
          ) : null}
        </div>
        <EditorPane
          key={activeReference?.id ?? paneId}
          file={file}
          documentId={activeReference?.id ?? "empty"}
          editorState={activeReference ? editorStatesRef.current.get(activeReference.id) : undefined}
          onEditorStateChange={(state) => {
            if (activeReference) editorStatesRef.current.set(activeReference.id, state);
          }}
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
    <main className="app">
      <header className="app-header">
        <span className="app-mark" aria-hidden="true" />
        {/* 刻意不用 h1：标题大纲应当由文档内容独占，
            否则外壳标题会和文档的一级标题挤在同一层，屏幕阅读器与查询都会变混乱 */}
        <span className="app-title">mdreader</span>

        {workspace.environmentKind === "browser" ? (
          <span className="chip chip-warn" data-testid="browser-badge">
            浏览器预览模式 · 数据仅存于内存
          </span>
        ) : null}

        <span className="app-spacer" />
        <button className="btn btn-ghost" onClick={() => setQuickOpen(true)} title="Ctrl+P">快速打开</button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => commitDocumentLayout((current) => splitDocumentLayout(current))}
          disabled={documentLayout.split || documentLayout.primary.tabs.length === 0}
          data-testid="split-documents"
          title="在旁边创建一个空文档面板"
        >
          创建分屏
        </button>
        {documentLayout.split ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={toggleOuterDirection} data-testid="toggle-document-layout">
              {documentLayout.direction === "horizontal" ? "上下排列" : "左右排列"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void closeSplitPane()} data-testid="close-document-split">
              关闭分屏
            </button>
          </>
        ) : null}
        <button className="btn btn-ghost" aria-pressed={settings.showTree} onClick={() => updateSettings({ showTree: !settings.showTree })}>文件树</button>
        <button className="btn btn-ghost" aria-pressed={settings.showOutline} onClick={() => updateSettings({ showOutline: !settings.showOutline })}>大纲</button>
        <button className="btn btn-ghost" aria-pressed={focusMode} onClick={() => setFocusMode(value => !value)} title="F8">{focusMode ? "退出专注" : "专注"}</button>

        <div className="settings-anchor">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setSettingsOpen((open) => !open)}
            aria-expanded={settingsOpen}
            aria-haspopup="dialog"
            data-testid="open-settings"
          >
            设置
          </button>
          {settingsOpen ? (
            <SettingsPopover
              settings={settings}
              onChange={updateSettings}
              onClose={() => setSettingsOpen(false)}
            />
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void workspace.openWorkspace()}
          disabled={workspace.busy}
          data-testid="open-workspace"
        >
          {workspace.workspaces.length === 0 ? "打开工作区" : "添加文件夹"}
        </button>

        {workspace.workspaces.length > 0 ? (
          <>
            <label className="switch">
              <input
                type="checkbox"
                checked={workspace.onlyMarkdown}
                onChange={(event) => workspace.setOnlyMarkdown(event.target.checked)}
                data-testid="only-markdown"
              />
              只看 .md
            </label>
          </>
        ) : null}
      </header>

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
        className={`app-body${workspace.workspaces.length > 0 ? " app-body--workspace" : ""}${focusMode || (!settings.showTree && !settings.showOutline) ? " app-body--focused" : ""}`}
        ref={appBodyRef}
      >
        <aside className="sidebar" aria-label="工作区" ref={sidebarRef}>
          {workspace.workspaces.length > 0 ? (
            <>
              <nav className="tree-pane" aria-label="文件树" hidden={!settings.showTree}>
                <label>排序 <select aria-label="文件排序" value={settings.treeSort} onChange={e => updateSettings({ treeSort: e.target.value as "name" | "modified" })}>
                  <option value="name">名称</option><option value="modified">修改时间</option>
                </select></label>
                {workspace.workspaces.map((info) => {
                  const collapsed = workspace.isWorkspaceCollapsed(info.root);
                  const fileInGroup = focusedFile?.workspaceRoot === info.root;
                  const groupDirectory = fileInGroup && focusedFile
                    ? dirnameOf(focusedFile.path)
                    : "";
                  const groupEdit = treeEdit?.workspaceRoot === info.root ? treeEdit : null;
                  return (
                    <section className="workspace-group" key={info.root}>
                      <div className="workspace-group-head" title={info.root}>
                        <button
                          type="button"
                          className="workspace-group-toggle"
                          aria-expanded={!collapsed}
                          aria-label={`${collapsed ? "展开" : "收起"} ${info.name}`}
                          onClick={() => workspace.toggleWorkspace(info.root)}
                          data-testid={`workspace-toggle-${info.name}`}
                        >
                          <span aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
                          <span className="workspace-group-name" data-testid="workspace-name">{info.name}</span>
                        </button>
                        <div className="workspace-group-actions">
                          <button
                            type="button"
                            className="tree-action"
                            title={`新建文件（位置：${groupDirectory || "工作区根目录"}）`}
                            aria-label={`在 ${info.name} 中新建文件`}
                            data-testid={workspace.workspaces.length === 1 ? "new-file" : `new-file-${info.name}`}
                            onClick={() => {
                              workspace.expandDirectory(groupDirectory, info.root);
                              setTreeEdit({ kind: "create", parent: groupDirectory, entryKind: "file", workspaceRoot: info.root });
                            }}
                          >＋</button>
                          <button
                            type="button"
                            className="tree-action"
                            title={`新建文件夹（位置：${groupDirectory || "工作区根目录"}）`}
                            aria-label={`在 ${info.name} 中新建文件夹`}
                            data-testid={workspace.workspaces.length === 1 ? "new-directory" : `new-directory-${info.name}`}
                            onClick={() => {
                              workspace.expandDirectory(groupDirectory, info.root);
                              setTreeEdit({ kind: "create", parent: groupDirectory, entryKind: "directory", workspaceRoot: info.root });
                            }}
                          >＋▰</button>
                          <button
                            type="button"
                            className="tree-action tree-action-danger workspace-remove"
                            title={`从程序中移除 ${info.name}`}
                            aria-label={`从程序中移除 ${info.name}`}
                            data-testid={`remove-workspace-${info.name}`}
                            onClick={() => void closeWorkspace(info.root)}
                          >移除</button>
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
                          onRename={(path, newName) => {
                            setTreeEdit(null);
                            void askConfirm({ title: "确认重命名", message: `将 ${path} 重命名为 ${newName}？`, confirmLabel: "重命名" }).then(confirmed => { if (confirmed) return renameWorkspacePath(path, newName, info.root); });
                          }}
                          onRemove={(path) => void removeWorkspacePath(path, info.root)}
                        />
                      ) : null}
                    </section>
                  );
                })}
              </nav>
              {settings.showOutline && fileIsMarkdown && headings.length > 0 ? (
                <>
                  {/* 大纲高度（R-39）：上下拖动，只改 --outline-h */}
                  <ResizeHandle
                    orientation="horizontal"
                    containerRef={sidebarRef}
                    cssVariable="--outline-h"
                    value={settings.outlineHeight}
                    min={120}
                    max={420}
                    otherMin={160}
                    resetValue={200}
                    label="调整大纲面板高度"
                    testId="outline-resize"
                    onCommit={(next) => updateSettings({ outlineHeight: next })}
                  />
                  <section className="outline-pane" aria-label="大纲">
                    <div className="sidebar-head">大纲</div>
                    <Outline activeId={activeHeading} headings={headings} onSelect={handleOutlineSelect} />
                  </section>
                </>
              ) : null}
            </>
          ) : (
            <div className="sidebar-empty">
              <span className="empty-glyph" aria-hidden="true" />
              <p className="empty-title">还没有打开工作区</p>
              <p className="empty-hint">点右上角「打开工作区」，选择一个文件夹。</p>
            </div>
          )}
        </aside>

        {/* 侧栏宽度（R-39）：手柄是独立的一列，拖动时只改 --sidebar-w */}
        {workspace.workspaces.length > 0 ? (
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
        isDirty={focusedReference ? workspace.isDocumentDirty(focusedReference.root, focusedReference.path) : workspace.isDirty}
        externallyChanged={focusedReference ? workspace.isDocumentExternallyChanged(focusedReference.root, focusedReference.path) : workspace.externallyChanged}
        text={focusedFile?.text ?? ""}
        caret={caret}
        status={workspace.status}
      />

      {/* 应用内确认框（R-06 / R-11）：挂在 body 上，不参与主布局 */}
      {confirmNode}
      {unsavedDocuments ? <UnsavedDocumentsDialog documents={unsavedDocuments} onChoose={(choice) => void settleUnsavedChoice(choice)} /> : null}
      {quickOpen ? <QuickOpen roots={workspace.workspaces} providerFor={workspace.providerFor} onlyMarkdown={workspace.onlyMarkdown}
        onClose={() => setQuickOpen(false)} onOpen={item => { setQuickOpen(false); void openDocument(item.path, item.root); }} /> : null}
    </main>
  );
}

export default App;
