/**
 * Workspace state machine. Each loaded root has an isolated provider and tree cache;
 * the editor keeps one document open across all groups.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { WorkspaceEnvironment } from "../storage/environment";
import {
  basenameOf,
  dirnameOf,
  isMarkdownPath,
  isAbsolutePath,
  isUnderPath,
  joinRelPath,
  validateEntryName,
} from "../storage/paths";
import {
  ConflictError,
  OutsideWorkspaceError,
  StorageError,
  type DirEntry,
  type Eol,
  type ExternalPathTarget,
  type RelPath,
  type StorageProvider,
  type TextEncoding,
  type Unwatch,
  type WorkspaceInfo,
} from "../storage/types";
import { DISCARD_MESSAGE, deleteMessage, type ConfirmDelete, type ConfirmDiscard, type DirtyDocumentReference } from "./confirm";
import { documentId } from "./documentTabs";

const ROOT: RelPath = "";

export interface OpenFileState {
  workspaceRoot: string;
  path: RelPath;
  text: string;
  baselineText: string;
  baselineEncoding: string;
  baselineEol?: Eol;
  mtimeMs: number;
  eol: Eol;
  encoding: string;
}

interface WorkspaceSession {
  info: WorkspaceInfo;
  provider: StorageProvider;
  entries: Record<RelPath, DirEntry[]>;
  expanded: RelPath[];
  collapsed: boolean;
}

export interface WorkspaceController {
  /** 当前文档所在工作区的 provider；无文档时为当前选中的根目录。 */
  provider: StorageProvider;
  providerFor(root: string): StorageProvider | null;
  environmentKind: WorkspaceEnvironment["kind"];
  workspace: WorkspaceInfo | null;
  workspaces: WorkspaceInfo[];
  file: OpenFileState | null;
  documents: OpenFileState[];
  isDirty: boolean;
  hasDirtyDocuments: boolean;
  externallyChanged: boolean;
  error: string | null;
  status: string;
  busy: boolean;
  onlyMarkdown: boolean;

  entriesFor(path: RelPath, root?: string): DirEntry[];
  isExpanded(path: RelPath, root?: string): boolean;
  isWorkspaceCollapsed(root: string): boolean;

  openWorkspace(target?: string | string[]): Promise<void>;
  openExternalPath(path: string): Promise<ExternalPathTarget | null>;
  /** 注销一个已加载根目录并停止其监听；不会触碰磁盘内容。 */
  closeWorkspace(root?: string): Promise<boolean>;
  toggleWorkspace(root: string): void;
  toggleDirectory(path: RelPath, root?: string): Promise<void>;
  openFile(path: RelPath, root?: string): Promise<boolean>;
  activateDocument(root: string, path: RelPath): boolean;
  fileFor(root: string, path: RelPath): OpenFileState | null;
  isDocumentDirty(root: string, path: RelPath): boolean;
  isDocumentExternallyChanged(root: string, path: RelPath): boolean;
  closeDocument(root: string, path: RelPath): void;
  openRelativeLink(href: string): Promise<RelPath | null>;

  expandDirectory(path: RelPath, root?: string): void;
  createEntry(parent: RelPath, name: string, kind: TreeEntryKind, root?: string): Promise<RelPath | null>;
  renameEntry(path: RelPath, newName: string, root?: string): Promise<boolean>;
  removeEntry(path: RelPath, root?: string): Promise<boolean>;
  setText(text: string): void;
  setDocumentText(root: string, path: RelPath, text: string): void;
  /** Restore a document snapshot received from another application window. */
  restoreDocumentState(document: OpenFileState): void;
  setEncoding(encoding: TextEncoding): void;
  setDocumentEncoding(root: string, path: RelPath, encoding: TextEncoding): void;
  setDocumentEol(root: string, path: RelPath, eol: Eol): void;
  save(): Promise<void>;
  saveDocument(root: string, path: RelPath): Promise<boolean>;
  saveDocuments(documents: DirtyDocumentReference[]): Promise<boolean>;
  reloadFromDisk(): Promise<void>;
  reloadDocument(root: string, path: RelPath): Promise<void>;
  overwrite(): Promise<void>;
  overwriteDocument(root: string, path: RelPath): Promise<void>;
  setOnlyMarkdown(value: boolean): void;
  dismissError(): void;
  notice(message: string): void;
}

export type TreeEntryKind = "file" | "directory";

export interface WorkspaceOptions {
  confirmDiscard?: ConfirmDiscard;
  confirmDelete?: ConfirmDelete;
  onSaved?(before: OpenFileState, after: OpenFileState): Promise<void>;
}

function messageOf(error: unknown): string {
  if (error instanceof StorageError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

function sameRoot(a: string, b: string): boolean {
  const normalize = (root: string): string => root.replace(/\\/g, "/").replace(/\/$/, "");
  const left = normalize(a);
  const right = normalize(b);
  return /^[a-z]:\//i.test(left) || /^[a-z]:\//i.test(right)
    ? left.toLocaleLowerCase() === right.toLocaleLowerCase()
    : left === right;
}

function isDirtyFile(file: OpenFileState | null): boolean {
  return file !== null && (file.text !== file.baselineText || file.encoding !== file.baselineEncoding || file.eol !== (file.baselineEol ?? file.eol));
}

export function useWorkspace(
  environment: WorkspaceEnvironment,
  options: WorkspaceOptions = {},
): WorkspaceController {
  const fallbackProvider = useMemo(() => environment.createProvider(), [environment]);
  const [sessions, setSessions] = useState<WorkspaceSession[]>([]);
  const sessionsRef = useRef<WorkspaceSession[]>([]);
  const providerMapRef = useRef(new Map<string, StorageProvider>());
  const [activeRoot, setActiveRoot] = useState<string | null>(null);
  const activeRootRef = useRef<string | null>(null);
  const [file, setFile] = useState<OpenFileState | null>(null);
  const fileRef = useRef<OpenFileState | null>(null);
  const [documents, setDocuments] = useState<Record<string, OpenFileState>>({});
  const documentsRef = useRef<Record<string, OpenFileState>>({});
  const [externallyChangedIds, setExternallyChangedIds] = useState<string[]>([]);
  const externallyChangedIdsRef = useRef(new Set<string>());
  const openFileRef = useRef<(path: RelPath, root?: string) => Promise<boolean>>(async () => false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("尚未打开工作区");
  const [busy, setBusy] = useState(false);
  const [onlyMarkdown, setOnlyMarkdown] = useState(true);

  const updateSessions = useCallback((change: (current: WorkspaceSession[]) => WorkspaceSession[]): void => {
    const next = change(sessionsRef.current);
    sessionsRef.current = next;
    setSessions(next);
  }, []);

  const updateFile = useCallback((change: (current: OpenFileState | null) => OpenFileState | null): void => {
    const next = change(fileRef.current);
    fileRef.current = next;
    setFile(next);
    if (next !== null) {
      const key = documentId(next.workspaceRoot, next.path);
      const nextDocuments = { ...documentsRef.current, [key]: next };
      documentsRef.current = nextDocuments;
      setDocuments(nextDocuments);
    }
  }, []);

  const updateDocument = useCallback((root: string, path: RelPath, change: (current: OpenFileState) => OpenFileState): void => {
    const key = documentId(root, path);
    const current = documentsRef.current[key];
    if (!current) return;
    const next = change(current);
    const nextDocuments = { ...documentsRef.current, [documentId(next.workspaceRoot, next.path)]: next };
    if (documentId(next.workspaceRoot, next.path) !== key) delete nextDocuments[key];
    documentsRef.current = nextDocuments;
    setDocuments(nextDocuments);
    if (fileRef.current && documentId(fileRef.current.workspaceRoot, fileRef.current.path) === key) {
      fileRef.current = next;
      setFile(next);
    }
  }, []);

  const setExternallyChangedFor = useCallback((id: string, changed: boolean): void => {
    const next = new Set(externallyChangedIdsRef.current);
    if (changed) next.add(id);
    else next.delete(id);
    externallyChangedIdsRef.current = next;
    setExternallyChangedIds([...next]);
  }, []);

  const removeDocuments = useCallback((predicate: (document: OpenFileState) => boolean): void => {
    const removedIds = new Set(Object.entries(documentsRef.current)
      .filter(([, document]) => predicate(document))
      .map(([id]) => id));
    if (removedIds.size === 0) return;
    const nextDocuments = Object.fromEntries(Object.entries(documentsRef.current).filter(([id]) => !removedIds.has(id)));
    documentsRef.current = nextDocuments;
    setDocuments(nextDocuments);
    const remainingExternal = new Set([...externallyChangedIdsRef.current].filter((id) => !removedIds.has(id)));
    externallyChangedIdsRef.current = remainingExternal;
    setExternallyChangedIds([...remainingExternal]);
    if (fileRef.current && removedIds.has(documentId(fileRef.current.workspaceRoot, fileRef.current.path))) {
      fileRef.current = null;
      setFile(null);
    }
  }, []);

  const activateRoot = useCallback((root: string | null): void => {
    activeRootRef.current = root;
    setActiveRoot(root);
  }, []);

  const providerFor = useCallback((root: string): StorageProvider | null => {
    return providerMapRef.current.get(root) ?? null;
  }, []);

  const rootFor = useCallback((root?: string): string | null => {
    return root ?? fileRef.current?.workspaceRoot ?? activeRootRef.current;
  }, []);

  const sessionFor = useCallback((root: string): WorkspaceSession | undefined => {
    return sessionsRef.current.find((session) => sameRoot(session.info.root, root));
  }, []);

  const confirmDeleteRef = useRef<ConfirmDelete>(
    options.confirmDelete ?? (async (message) => window.confirm(message)),
  );
  confirmDeleteRef.current = options.confirmDelete ?? confirmDeleteRef.current;
  const savedCallbackRef = useRef(options.onSaved);
  savedCallbackRef.current = options.onSaved;

  const confirmDiscardRef = useRef<ConfirmDiscard>(
    options.confirmDiscard ?? (async () => window.confirm(DISCARD_MESSAGE)),
  );
  confirmDiscardRef.current = options.confirmDiscard ?? confirmDiscardRef.current;

  const guardDiscard = useCallback(async (candidates: OpenFileState[]): Promise<boolean> => {
    const dirty = candidates.filter(isDirtyFile);
    if (dirty.length === 0) return true;
    return confirmDiscardRef.current(dirty.map(({ workspaceRoot, path }) => ({ workspaceRoot, path })));
  }, []);

  const loadDirectory = useCallback(async (path: RelPath, root: string): Promise<void> => {
    const session = sessionFor(root);
    const provider = providerFor(root);
    if (!session || !provider) return;
    const list = await provider.listDirectory(path);
    updateSessions((current) => current.map((item) =>
      sameRoot(item.info.root, root) ? { ...item, entries: { ...item.entries, [path]: list } } : item,
    ));
  }, [providerFor, sessionFor, updateSessions]);

  const evaluateExternalChange = useCallback(async (root: string, path: RelPath): Promise<void> => {
    const id = documentId(root, path);
    const current = documentsRef.current[id];
    if (!current) return;
    const provider = providerFor(root);
    if (!provider) return;
    try {
      const disk = await provider.readFile(path);
      if (documentsRef.current[id] !== current) return;
      const sameAsBaseline = disk.text === current.baselineText && disk.encoding === current.baselineEncoding;
      const sameAsBuffer = disk.text === current.text && disk.encoding === current.encoding;
      setExternallyChangedFor(id, !(sameAsBaseline || sameAsBuffer));
    } catch (caught) {
      if (documentsRef.current[id] !== current) return;
      setExternallyChangedFor(id, true);
      setError(`无法读取磁盘版本，当前编辑内容已保留：${messageOf(caught)}`);
    }
  }, [providerFor, setExternallyChangedFor]);

  const refreshVisibleDirectories = useCallback(async (root: string): Promise<void> => {
    const session = sessionFor(root);
    if (!session) return;
    for (const path of [ROOT, ...session.expanded]) {
      try {
        await loadDirectory(path, root);
      } catch {
        // A watched directory may have been removed while the refresh was queued.
      }
    }
  }, [loadDirectory, sessionFor]);

  const workspaceRoots = sessions.map((session) => session.info.root).join("\u0000");

  useEffect(() => {
    if (workspaceRoots === "") return;
    let disposed = false;
    const unwatchByRoot = new Map<string, Unwatch>();
    for (const root of workspaceRoots.split("\u0000")) {
      const provider = providerFor(root);
      if (!provider) continue;
      void provider.watch(ROOT, (change) => {
        if (disposed) return;
        void refreshVisibleDirectories(root);
        void evaluateExternalChange(root, change.path);
      }).then((unwatch) => {
        if (disposed) unwatch();
        else unwatchByRoot.set(root, unwatch);
      }).catch(() => {
        // Watching is an enhancement; users can still refresh and edit files.
      });
    }
    return () => {
      disposed = true;
      for (const unwatch of unwatchByRoot.values()) unwatch();
    };
  }, [workspaceRoots, providerFor, refreshVisibleDirectories, evaluateExternalChange]);

  const registerWorkspace = useCallback(async (root: string): Promise<WorkspaceInfo> => {
    const existing = sessionsRef.current.find((session) => sameRoot(session.info.root, root));
    if (existing) return existing.info;

    const provider = providerMapRef.current.size === 0 ? fallbackProvider : environment.createProvider();
    const info = await provider.openWorkspace(root);
    const duplicate = sessionsRef.current.find((session) => sameRoot(session.info.root, info.root));
    if (duplicate) return duplicate.info;

    providerMapRef.current.set(info.root, provider);
    updateSessions((current) => [...current, { info, provider, entries: {}, expanded: [], collapsed: false }]);
    await loadDirectory(ROOT, info.root);
    return info;
  }, [environment, fallbackProvider, loadDirectory, updateSessions]);

  const openWorkspace = useCallback(async (picked?: string | string[]): Promise<void> => {
    setBusy(true);
    try {
      const roots = picked === undefined
        ? await environment.pickDirectories()
        : Array.isArray(picked) ? picked : [picked];
      const unique = [...new Set(roots.filter((root) => root.trim() !== ""))];
      if (unique.length === 0) {
        setStatus("已取消选择工作区");
        return;
      }

      const added: WorkspaceInfo[] = [];
      for (const root of unique) {
        const existed = sessionsRef.current.some((session) => sameRoot(session.info.root, root));
        const info = await registerWorkspace(root);
        if (!existed) added.push(info);
      }
      const active = added[added.length - 1] ?? sessionsRef.current[sessionsRef.current.length - 1]?.info;
      if (active) activateRoot(active.root);
      setError(null);
      setStatus(added.length === 0 ? "所选文件夹已加载" : `已打开 ${added.map((item) => item.name).join("、")}`);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }, [activateRoot, environment, registerWorkspace]);

  const openExternalPath = useCallback(async (path: string): Promise<ExternalPathTarget | null> => {
    let target: ExternalPathTarget;
    try {
      target = await environment.resolveExternalPath(path);
    } catch (caught) {
      setError(messageOf(caught));
      return null;
    }

    const registered = sessionsRef.current.find((session) => sameRoot(session.info.root, target.root));

    setBusy(true);
    try {
      const info = registered?.info ?? await registerWorkspace(target.root);
      activateRoot(info.root);
      await loadDirectory(ROOT, info.root);
      if (target.filePath !== null) {
        if (!(await openFileRef.current(target.filePath, info.root))) return null;
        setStatus(`已打开 ${target.filePath}`);
      } else {
        setStatus(`已打开 ${basenameOf(target.root)}`);
      }
      setError(null);
      return { ...target, root: info.root };
    } catch (caught) {
      setError(messageOf(caught));
      return null;
    } finally {
      setBusy(false);
    }
  }, [activateRoot, environment, loadDirectory, registerWorkspace]);

  const closeWorkspace = useCallback(async (requestedRoot?: string): Promise<boolean> => {
    const root = requestedRoot ?? rootFor();
    if (root === null) return false;
    const session = sessionFor(root);
    if (!session) return false;
    const candidates = Object.values(documentsRef.current).filter((document) => sameRoot(document.workspaceRoot, root));
    if (!(await guardDiscard(candidates))) {
      setStatus("已保留未保存的改动");
      return false;
    }

    setBusy(true);
    try {
      await session.provider.closeWorkspace();
      providerMapRef.current.delete(session.info.root);
      removeDocuments((document) => sameRoot(document.workspaceRoot, root));
      updateSessions((current) => current.filter((item) => !sameRoot(item.info.root, root)));
      const remaining = sessionsRef.current;
      const nextRoot = remaining[remaining.length - 1]?.info.root ?? null;
      activateRoot(nextRoot);
      setError(null);
      setStatus(nextRoot === null ? "尚未打开工作区" : `已从程序中移除 ${session.info.name}`);
      return true;
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }, [activateRoot, guardDiscard, removeDocuments, rootFor, sessionFor, updateSessions]);

  const toggleWorkspace = useCallback((root: string): void => {
    updateSessions((current) => current.map((session) =>
      sameRoot(session.info.root, root) ? { ...session, collapsed: !session.collapsed } : session,
    ));
  }, [updateSessions]);

  const toggleDirectory = useCallback(async (path: RelPath, rootArg?: string): Promise<void> => {
    const root = rootFor(rootArg);
    if (root === null) return;
    const session = sessionFor(root);
    if (!session) return;
    if (session.expanded.includes(path)) {
      updateSessions((current) => current.map((item) => sameRoot(item.info.root, root)
        ? { ...item, expanded: item.expanded.filter((entry) => entry !== path) }
        : item,
      ));
      return;
    }
    updateSessions((current) => current.map((item) => sameRoot(item.info.root, root)
      ? { ...item, expanded: [...item.expanded, path] }
      : item,
    ));
    try {
      await loadDirectory(path, root);
    } catch (caught) {
      setError(messageOf(caught));
    }
  }, [loadDirectory, rootFor, sessionFor, updateSessions]);

  const activateDocument = useCallback((root: string, path: RelPath): boolean => {
    const document = documentsRef.current[documentId(root, path)];
    if (!document) return false;
    activateRoot(document.workspaceRoot);
    fileRef.current = document;
    setFile(document);
    setStatus(`已打开 ${document.path}`);
    return true;
  }, [activateRoot]);

  const openFile = useCallback(async (path: RelPath, rootArg?: string): Promise<boolean> => {
    const root = rootFor(rootArg);
    if (root === null) return false;
    const cached = documentsRef.current[documentId(root, path)];
    if (cached) return activateDocument(root, path);
    const provider = providerFor(root);
    if (!provider) return false;
    try {
      const content = await provider.readFile(path);
      activateRoot(root);
      const opened: OpenFileState = {
        workspaceRoot: root,
        path: content.path,
        text: content.text,
        baselineText: content.text,
        baselineEncoding: content.encoding,
        mtimeMs: content.mtimeMs,
        eol: content.eol,
        encoding: content.encoding,
      };
      const key = documentId(opened.workspaceRoot, opened.path);
      const nextDocuments = { ...documentsRef.current, [key]: opened };
      documentsRef.current = nextDocuments;
      setDocuments(nextDocuments);
      fileRef.current = opened;
      setFile(opened);
      setExternallyChangedFor(key, false);
      setError(null);
      setStatus(`已打开 ${content.path}`);
      return true;
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    }
  }, [activateDocument, activateRoot, providerFor, rootFor, setExternallyChangedFor]);
  openFileRef.current = openFile;

  const fileFor = useCallback((root: string, path: RelPath): OpenFileState | null => {
    return documentsRef.current[documentId(root, path)] ?? null;
  }, [documents]);

  const isDocumentDirty = useCallback((root: string, path: RelPath): boolean => {
    return isDirtyFile(documents[documentId(root, path)] ?? null);
  }, [documents]);

  const isDocumentExternallyChanged = useCallback((root: string, path: RelPath): boolean => {
    return externallyChangedIds.includes(documentId(root, path));
  }, [externallyChangedIds]);

  const closeDocument = useCallback((root: string, path: RelPath): void => {
    removeDocuments((document) => documentId(document.workspaceRoot, document.path) === documentId(root, path));
  }, [removeDocuments]);

  const createEntry = useCallback(async (
    parent: RelPath,
    name: string,
    kind: TreeEntryKind,
    rootArg?: string,
  ): Promise<RelPath | null> => {
    const root = rootFor(rootArg);
    if (root === null) return null;
    const invalid = validateEntryName(name);
    if (invalid !== null) {
      setError(invalid);
      return null;
    }
    let target: RelPath;
    try {
      target = joinRelPath(parent, name);
    } catch (caught) {
      setError(messageOf(caught));
      return null;
    }
    const provider = providerFor(root);
    if (!provider) return null;
    setBusy(true);
    try {
      if (kind === "directory") {
        await provider.createDirectory(target);
        updateSessions((current) => current.map((session) => sameRoot(session.info.root, root)
          ? { ...session, expanded: parent === "" || session.expanded.includes(parent)
            ? session.expanded : [...session.expanded, parent] }
          : session,
        ));
      } else {
        await provider.createFile(target);
      }
      await loadDirectory(parent, root);
      setError(null);
      setStatus(`已新建${kind === "directory" ? "目录" : "文件"}：${target}`);
      if (kind === "file") await openFile(target, root);
      return target;
    } catch (caught) {
      setError(messageOf(caught));
      return null;
    } finally {
      setBusy(false);
    }
  }, [loadDirectory, openFile, providerFor, rootFor, updateSessions]);

  const renameEntry = useCallback(async (path: RelPath, newName: string, rootArg?: string): Promise<boolean> => {
    const root = rootFor(rootArg);
    if (root === null) return false;
    const invalid = validateEntryName(newName);
    if (invalid !== null) {
      setError(invalid);
      return false;
    }
    const parent = dirnameOf(path);
    let target: RelPath;
    try {
      target = joinRelPath(parent, newName);
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    }
    if (target === path) return true;
    const provider = providerFor(root);
    if (!provider) return false;
    setBusy(true);
    try {
      await provider.rename(path, target);
      const remap = (value: RelPath): RelPath =>
        isUnderPath(value, path) ? `${target}${value.slice(path.length)}` : value;
      const previousDocuments = documentsRef.current;
      const remappedDocuments: Record<string, OpenFileState> = {};
      const remappedExternal = new Set<string>();
      for (const [oldId, document] of Object.entries(previousDocuments)) {
        const next = sameRoot(document.workspaceRoot, root) && isUnderPath(document.path, path)
          ? { ...document, path: remap(document.path) }
          : document;
        const nextId = documentId(next.workspaceRoot, next.path);
        remappedDocuments[nextId] = next;
        if (externallyChangedIdsRef.current.has(oldId)) remappedExternal.add(nextId);
      }
      documentsRef.current = remappedDocuments;
      setDocuments(remappedDocuments);
      if (fileRef.current && sameRoot(fileRef.current.workspaceRoot, root) && isUnderPath(fileRef.current.path, path)) {
        const nextFile = remappedDocuments[documentId(root, remap(fileRef.current.path))] ?? null;
        fileRef.current = nextFile;
        setFile(nextFile);
      }
      externallyChangedIdsRef.current = remappedExternal;
      setExternallyChangedIds([...remappedExternal]);
      updateSessions((all) => all.map((session) => {
        if (!sameRoot(session.info.root, root)) return session;
        const entries: Record<RelPath, DirEntry[]> = {};
        for (const [key, value] of Object.entries(session.entries)) entries[remap(key)] = value;
        return { ...session, expanded: session.expanded.map(remap), entries };
      }));
      await loadDirectory(parent, root);
      setError(null);
      setStatus(`已重命名为：${newName}`);
      return true;
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }, [loadDirectory, providerFor, rootFor, updateSessions]);

  const removeEntry = useCallback(async (path: RelPath, rootArg?: string): Promise<boolean> => {
    const root = rootFor(rootArg);
    if (root === null) return false;
    if (!(await confirmDeleteRef.current(deleteMessage(basenameOf(path))))) {
      setStatus("已取消删除");
      return false;
    }
    const removedDocuments = Object.values(documentsRef.current).filter((document) =>
      sameRoot(document.workspaceRoot, root) && isUnderPath(document.path, path),
    );
    if (!(await guardDiscard(removedDocuments))) {
      setStatus("已取消删除");
      return false;
    }
    const provider = providerFor(root);
    if (!provider) return false;
    setBusy(true);
    try {
      await provider.remove(path);
      removeDocuments((document) => sameRoot(document.workspaceRoot, root) && isUnderPath(document.path, path));
      updateSessions((all) => all.map((session) => {
        if (!sameRoot(session.info.root, root)) return session;
        const entries = Object.fromEntries(Object.entries(session.entries)
          .filter(([key]) => !isUnderPath(key, path)));
        return {
          ...session,
          expanded: session.expanded.filter((entry) => !isUnderPath(entry, path)),
          entries,
        };
      }));
      await loadDirectory(dirnameOf(path), root);
      setError(null);
      setStatus(`已移到回收站：${path}`);
      return true;
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }, [guardDiscard, loadDirectory, providerFor, removeDocuments, rootFor, updateSessions]);

  const expandDirectory = useCallback((path: RelPath, rootArg?: string): void => {
    const root = rootFor(rootArg);
    if (root === null || path === "") return;
    updateSessions((current) => current.map((session) => sameRoot(session.info.root, root) && !session.expanded.includes(path)
      ? { ...session, expanded: [...session.expanded, path] }
      : session,
    ));
  }, [rootFor, updateSessions]);

  const setText = useCallback((text: string): void => {
    updateFile((current) => current ? { ...current, text } : current);
  }, [updateFile]);

  const setDocumentText = useCallback((root: string, path: RelPath, text: string): void => {
    updateDocument(root, path, (current) => ({ ...current, text }));
  }, [updateDocument]);

  const restoreDocumentState = useCallback((document: OpenFileState): void => {
    const key = documentId(document.workspaceRoot, document.path);
    const restored = { ...document };
    const nextDocuments = { ...documentsRef.current, [key]: restored };
    documentsRef.current = nextDocuments;
    setDocuments(nextDocuments);
    if (fileRef.current && documentId(fileRef.current.workspaceRoot, fileRef.current.path) === key) {
      fileRef.current = restored;
      setFile(restored);
    }
  }, []);

  const setEncoding = useCallback((encoding: TextEncoding): void => {
    updateFile((current) => current ? { ...current, encoding } : current);
  }, [updateFile]);

  const setDocumentEncoding = useCallback((root: string, path: RelPath, encoding: TextEncoding): void => {
    updateDocument(root, path, (current) => ({ ...current, encoding }));
  }, [updateDocument]);
  const setDocumentEol = useCallback((root: string, path: RelPath, eol: Eol): void => {
    updateDocument(root, path, current => ({ ...current, baselineEol: current.baselineEol ?? current.eol, eol }));
  }, [updateDocument]);

  const openRelativeLink = useCallback(async (href: string): Promise<RelPath | null> => {
    const current = fileRef.current;
    if (!current) {
      setStatus("没有打开的文档，无法解析相对链接");
      return null;
    }
    const hashIndex = href.indexOf("#");
    const pathPart = hashIndex === -1 ? href : href.slice(0, hashIndex);
    if (pathPart.trim() === "") return null;
    let target: RelPath;
    try {
      const decoded = decodeURIComponent(pathPart);
      if (isAbsolutePath(decoded)) throw new OutsideWorkspaceError(decoded);
      target = joinRelPath(dirnameOf(current.path), decoded);
    } catch (caught) {
      setStatus(caught instanceof OutsideWorkspaceError ? "链接越出了工作区范围，已拒绝" : messageOf(caught));
      return null;
    }
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return null;
    try {
      if (!(await provider.exists(target))) {
        setStatus(`链接目标不存在：${target}`);
        return null;
      }
    } catch {
      setStatus(`链接目标不存在：${target}`);
      return null;
    }
    try {
      await provider.listDirectory(target);
      setStatus(`链接指向的是目录：${target}`);
      return null;
    } catch {
      // A failed directory listing means the existing target is a file.
    }
    await openFile(target, current.workspaceRoot);
    return target;
  }, [openFile, providerFor]);

  const applySaved = useCallback((root: string, path: RelPath, text: string, encoding: string, mtimeMs: number, eol: Eol): void => {
    updateDocument(root, path, (value) => ({ ...value, baselineText: text, baselineEncoding: encoding, baselineEol: eol, mtimeMs }));
    setExternallyChangedFor(documentId(root, path), false);
    setStatus(`已保存 ${path}`);
    setError(null);
  }, [setExternallyChangedFor, updateDocument]);

  const saveDocument = useCallback(async (root: string, path: RelPath): Promise<boolean> => {
    const current = documentsRef.current[documentId(root, path)];
    if (!current) return true;
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return false;
    setBusy(true);
    try {
      const { mtimeMs } = await provider.writeFile(current.path, current.text, {
        eol: current.eol,
        encoding: current.encoding,
        expectedMtimeMs: current.mtimeMs,
      });
      applySaved(current.workspaceRoot, current.path, current.text, current.encoding, mtimeMs, current.eol);
      try { await savedCallbackRef.current?.(current, { ...current, baselineText: current.text, baselineEncoding: current.encoding, mtimeMs }); }
      catch (error) { setStatus(`文档已保存，但历史备份失败：${messageOf(error)}`); }
      return true;
    } catch (caught) {
      if (caught instanceof ConflictError) {
        setExternallyChangedFor(documentId(current.workspaceRoot, current.path), true);
        setError(`磁盘上的内容已被其他程序修改，未覆盖：${current.path}`);
      } else {
        setError(messageOf(caught));
      }
      return false;
    } finally {
      setBusy(false);
    }
  }, [applySaved, providerFor, setExternallyChangedFor]);

  const save = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (current) await saveDocument(current.workspaceRoot, current.path);
  }, [saveDocument]);

  const saveDocuments = useCallback(async (candidates: DirtyDocumentReference[]): Promise<boolean> => {
    const unique = [...new Set(candidates.map(({ workspaceRoot, path }) => documentId(workspaceRoot, path)))];
    for (const id of unique) {
      const document = documentsRef.current[id];
      if (document && isDirtyFile(document) && !(await saveDocument(document.workspaceRoot, document.path))) return false;
    }
    return true;
  }, [saveDocument]);

  const overwriteDocument = useCallback(async (root: string, path: RelPath): Promise<void> => {
    const current = documentsRef.current[documentId(root, path)];
    if (!current) return;
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return;
    setBusy(true);
    try {
      const { mtimeMs } = await provider.writeFile(current.path, current.text, {
        eol: current.eol,
        encoding: current.encoding,
      });
      applySaved(current.workspaceRoot, current.path, current.text, current.encoding, mtimeMs, current.eol);
      try { await savedCallbackRef.current?.(current, { ...current, baselineText: current.text, baselineEncoding: current.encoding, mtimeMs }); }
      catch (error) { setStatus(`文档已保存，但历史备份失败：${messageOf(error)}`); }
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }, [applySaved, providerFor]);

  const overwrite = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (current) await overwriteDocument(current.workspaceRoot, current.path);
  }, [overwriteDocument]);

  const reloadDocument = useCallback(async (root: string, path: RelPath): Promise<void> => {
    const current = documentsRef.current[documentId(root, path)];
    if (!current) return;
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return;
    try {
      const content = await provider.readFile(current.path);
      updateDocument(root, path, () => ({
        ...current,
        path: content.path,
        text: content.text,
        baselineText: content.text,
        baselineEncoding: content.encoding,
        baselineEol: content.eol,
        mtimeMs: content.mtimeMs,
        eol: content.eol,
        encoding: content.encoding,
      }));
      setExternallyChangedFor(documentId(root, path), false);
      setError(null);
      setStatus(`已重新载入 ${content.path}`);
    } catch (caught) {
      setError(messageOf(caught));
    }
  }, [providerFor, setExternallyChangedFor, updateDocument]);

  const reloadFromDisk = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (current) await reloadDocument(current.workspaceRoot, current.path);
  }, [reloadDocument]);

  const entriesFor = useCallback((path: RelPath, rootArg?: string): DirEntry[] => {
    const root = rootFor(rootArg);
    const entries = root ? sessionFor(root)?.entries[path] ?? [] : [];
    if (!onlyMarkdown) return entries;
    return entries.filter((entry) => entry.kind === "directory" || isMarkdownPath(entry.path));
  }, [onlyMarkdown, rootFor, sessionFor]);

  const isExpanded = useCallback((path: RelPath, rootArg?: string): boolean => {
    const root = rootFor(rootArg);
    return root !== null && (sessionFor(root)?.expanded.includes(path) ?? false);
  }, [rootFor, sessionFor]);

  const isWorkspaceCollapsed = useCallback((root: string): boolean => {
    return sessionFor(root)?.collapsed ?? false;
  }, [sessionFor]);

  const activeWorkspaceRoot = activeRoot ?? file?.workspaceRoot ?? sessions[sessions.length - 1]?.info.root ?? null;
  const workspace = activeWorkspaceRoot === null
    ? null
    : sessions.find((session) => sameRoot(session.info.root, activeWorkspaceRoot))?.info ?? null;
  const activeProvider = activeWorkspaceRoot === null ? fallbackProvider : providerFor(activeWorkspaceRoot) ?? fallbackProvider;
  const externallyChanged = file !== null && externallyChangedIds.includes(documentId(file.workspaceRoot, file.path));

  return {
    provider: activeProvider,
    providerFor,
    environmentKind: environment.kind,
    workspace,
    workspaces: sessions.map((session) => session.info),
    file,
    documents: Object.values(documents),
    isDirty: isDirtyFile(file),
    hasDirtyDocuments: Object.values(documents).some(isDirtyFile),
    externallyChanged,
    error,
    status,
    busy,
    onlyMarkdown,
    entriesFor,
    isExpanded,
    isWorkspaceCollapsed,
    openWorkspace,
    openExternalPath,
    closeWorkspace,
    toggleWorkspace,
    toggleDirectory,
    openFile,
    activateDocument,
    fileFor,
    isDocumentDirty,
    isDocumentExternallyChanged,
    closeDocument,
    openRelativeLink,
    expandDirectory,
    createEntry,
    renameEntry,
    removeEntry,
    setText,
    setDocumentText,
    restoreDocumentState,
    setEncoding,
    setDocumentEncoding,
    setDocumentEol,
    save,
    saveDocument,
    saveDocuments,
    reloadFromDisk,
    reloadDocument,
    overwrite,
    overwriteDocument,
    setOnlyMarkdown,
    dismissError: () => setError(null),
    notice: (message: string) => setStatus(message),
  };
}
