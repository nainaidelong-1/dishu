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
import { DISCARD_MESSAGE, deleteMessage, type ConfirmDelete, type ConfirmDiscard } from "./confirm";

const ROOT: RelPath = "";

export interface OpenFileState {
  workspaceRoot: string;
  path: RelPath;
  text: string;
  baselineText: string;
  baselineEncoding: string;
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
  isDirty: boolean;
  externallyChanged: boolean;
  error: string | null;
  status: string;
  busy: boolean;
  onlyMarkdown: boolean;

  entriesFor(path: RelPath, root?: string): DirEntry[];
  isExpanded(path: RelPath, root?: string): boolean;
  isWorkspaceCollapsed(root: string): boolean;

  openWorkspace(target?: string | string[]): Promise<void>;
  openExternalPath(path: string): Promise<void>;
  /** 注销一个已加载根目录并停止其监听；不会触碰磁盘内容。 */
  closeWorkspace(root?: string): Promise<void>;
  toggleWorkspace(root: string): void;
  toggleDirectory(path: RelPath, root?: string): Promise<void>;
  openFile(path: RelPath, root?: string): Promise<void>;
  openRelativeLink(href: string): Promise<RelPath | null>;

  expandDirectory(path: RelPath, root?: string): void;
  createEntry(parent: RelPath, name: string, kind: TreeEntryKind, root?: string): Promise<RelPath | null>;
  renameEntry(path: RelPath, newName: string, root?: string): Promise<boolean>;
  removeEntry(path: RelPath, root?: string): Promise<boolean>;
  setText(text: string): void;
  setEncoding(encoding: TextEncoding): void;
  save(): Promise<void>;
  reloadFromDisk(): Promise<void>;
  overwrite(): Promise<void>;
  setOnlyMarkdown(value: boolean): void;
  dismissError(): void;
  notice(message: string): void;
}

export type TreeEntryKind = "file" | "directory";

export interface WorkspaceOptions {
  confirmDiscard?: ConfirmDiscard;
  confirmDelete?: ConfirmDelete;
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
  return file !== null && (file.text !== file.baselineText || file.encoding !== file.baselineEncoding);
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
  const [externallyChanged, setExternallyChanged] = useState(false);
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

  const confirmDiscardRef = useRef<ConfirmDiscard>(
    options.confirmDiscard ?? (async () => window.confirm(DISCARD_MESSAGE)),
  );
  confirmDiscardRef.current = options.confirmDiscard ?? confirmDiscardRef.current;

  const guardDiscard = useCallback(async (): Promise<boolean> => {
    if (!isDirtyFile(fileRef.current)) return true;
    return confirmDiscardRef.current();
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
    const current = fileRef.current;
    if (!current || !sameRoot(current.workspaceRoot, root) || current.path !== path) return;
    const provider = providerFor(root);
    if (!provider) return;
    try {
      const disk = await provider.readFile(path);
      if (fileRef.current !== current) return;
      const sameAsBaseline = disk.text === current.baselineText && disk.encoding === current.baselineEncoding;
      const sameAsBuffer = disk.text === current.text && disk.encoding === current.encoding;
      setExternallyChanged(!(sameAsBaseline || sameAsBuffer));
    } catch (caught) {
      if (fileRef.current !== current) return;
      setExternallyChanged(true);
      setError(`无法读取磁盘版本，当前编辑内容已保留：${messageOf(caught)}`);
    }
  }, [providerFor]);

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

  const openExternalPath = useCallback(async (path: string): Promise<void> => {
    let target: ExternalPathTarget;
    try {
      target = await environment.resolveExternalPath(path);
    } catch (caught) {
      setError(messageOf(caught));
      return;
    }

    const registered = sessionsRef.current.find((session) => sameRoot(session.info.root, target.root));
    const current = fileRef.current;
    const sameFile = target.filePath !== null && current !== null &&
      sameRoot(current.workspaceRoot, target.root) && current.path === target.filePath;
    if (sameFile || (target.filePath === null && registered && current === null && sameRoot(activeRootRef.current ?? "", target.root))) {
      setStatus(target.filePath === null ? "工作区已加载" : `已打开 ${target.filePath}`);
      return;
    }
    if (!(await guardDiscard())) {
      setStatus("已保留未保存的改动");
      return;
    }

    setBusy(true);
    try {
      const info = registered?.info ?? await registerWorkspace(target.root);
      activateRoot(info.root);
      await loadDirectory(ROOT, info.root);
      if (target.filePath !== null) {
        const provider = providerFor(info.root)!;
        const content = await provider.readFile(target.filePath);
        updateFile(() => ({
          workspaceRoot: info.root,
          path: content.path,
          text: content.text,
          baselineText: content.text,
          baselineEncoding: content.encoding,
          mtimeMs: content.mtimeMs,
          eol: content.eol,
          encoding: content.encoding,
        }));
        setStatus(`已打开 ${content.path}`);
      } else {
        updateFile(() => null);
        setStatus(`已打开 ${basenameOf(target.root)}`);
      }
      setExternallyChanged(false);
      setError(null);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }, [activateRoot, environment, guardDiscard, loadDirectory, providerFor, registerWorkspace, updateFile]);

  const closeWorkspace = useCallback(async (requestedRoot?: string): Promise<void> => {
    const root = requestedRoot ?? rootFor();
    if (root === null) return;
    const session = sessionFor(root);
    if (!session) return;
    if (fileRef.current && sameRoot(fileRef.current.workspaceRoot, root) && !(await guardDiscard())) {
      setStatus("已保留未保存的改动");
      return;
    }

    setBusy(true);
    try {
      await session.provider.closeWorkspace();
      providerMapRef.current.delete(session.info.root);
      updateSessions((current) => current.filter((item) => !sameRoot(item.info.root, root)));
      if (fileRef.current && sameRoot(fileRef.current.workspaceRoot, root)) {
        updateFile(() => null);
        setExternallyChanged(false);
      }
      const remaining = sessionsRef.current;
      const nextRoot = remaining[remaining.length - 1]?.info.root ?? null;
      activateRoot(nextRoot);
      setError(null);
      setStatus(nextRoot === null ? "尚未打开工作区" : `已从程序中移除 ${session.info.name}`);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }, [activateRoot, guardDiscard, rootFor, sessionFor, updateFile, updateSessions]);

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

  const openFile = useCallback(async (path: RelPath, rootArg?: string): Promise<void> => {
    const root = rootFor(rootArg);
    if (root === null) return;
    const current = fileRef.current;
    const switching = current !== null && (!sameRoot(current.workspaceRoot, root) || current.path !== path);
    if (switching && isDirtyFile(current) && !(await confirmDiscardRef.current())) {
      setStatus("已保留未保存的改动");
      return;
    }
    const provider = providerFor(root);
    if (!provider) return;
    try {
      const content = await provider.readFile(path);
      activateRoot(root);
      updateFile(() => ({
        workspaceRoot: root,
        path: content.path,
        text: content.text,
        baselineText: content.text,
        baselineEncoding: content.encoding,
        mtimeMs: content.mtimeMs,
        eol: content.eol,
        encoding: content.encoding,
      }));
      setExternallyChanged(false);
      setError(null);
      setStatus(`已打开 ${content.path}`);
    } catch (caught) {
      setError(messageOf(caught));
    }
  }, [activateRoot, providerFor, rootFor, updateFile]);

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
      const current = fileRef.current;
      if (current && sameRoot(current.workspaceRoot, root) && isUnderPath(current.path, path)) {
        updateFile((value) => value ? { ...value, path: remap(value.path) } : value);
      }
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
  }, [loadDirectory, providerFor, rootFor, updateFile, updateSessions]);

  const removeEntry = useCallback(async (path: RelPath, rootArg?: string): Promise<boolean> => {
    const root = rootFor(rootArg);
    if (root === null) return false;
    const current = fileRef.current;
    const removingOpenFile = current !== null && sameRoot(current.workspaceRoot, root) && isUnderPath(current.path, path);
    if (removingOpenFile && !(await guardDiscard())) {
      setStatus("已取消删除");
      return false;
    }
    if (!(await confirmDeleteRef.current(deleteMessage(basenameOf(path))))) {
      setStatus("已取消删除");
      return false;
    }
    const provider = providerFor(root);
    if (!provider) return false;
    setBusy(true);
    try {
      await provider.remove(path);
      if (removingOpenFile) {
        updateFile(() => null);
        setExternallyChanged(false);
      }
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
  }, [guardDiscard, loadDirectory, providerFor, rootFor, updateFile, updateSessions]);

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

  const setEncoding = useCallback((encoding: TextEncoding): void => {
    updateFile((current) => current ? { ...current, encoding } : current);
  }, [updateFile]);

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

  const applySaved = useCallback((root: string, path: RelPath, text: string, encoding: string, mtimeMs: number): void => {
    const current = fileRef.current;
    if (current && sameRoot(current.workspaceRoot, root) && current.path === path) {
      updateFile((value) => value ? { ...value, baselineText: text, baselineEncoding: encoding, mtimeMs } : value);
    }
    setExternallyChanged(false);
    setStatus(`已保存 ${path}`);
    setError(null);
  }, [updateFile]);

  const save = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (!current) return;
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return;
    setBusy(true);
    try {
      const { mtimeMs } = await provider.writeFile(current.path, current.text, {
        eol: current.eol,
        encoding: current.encoding,
        expectedMtimeMs: current.mtimeMs,
      });
      applySaved(current.workspaceRoot, current.path, current.text, current.encoding, mtimeMs);
    } catch (caught) {
      if (caught instanceof ConflictError) {
        setExternallyChanged(true);
        setError(`磁盘上的内容已被其他程序修改，未覆盖：${current.path}`);
      } else {
        setError(messageOf(caught));
      }
    } finally {
      setBusy(false);
    }
  }, [applySaved, providerFor]);

  const overwrite = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (!current) return;
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return;
    setBusy(true);
    try {
      const { mtimeMs } = await provider.writeFile(current.path, current.text, {
        eol: current.eol,
        encoding: current.encoding,
      });
      applySaved(current.workspaceRoot, current.path, current.text, current.encoding, mtimeMs);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }, [applySaved, providerFor]);

  const reloadFromDisk = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (!current) return;
    const provider = providerFor(current.workspaceRoot);
    if (!provider) return;
    try {
      const content = await provider.readFile(current.path);
      updateFile(() => ({
        ...current,
        path: content.path,
        text: content.text,
        baselineText: content.text,
        baselineEncoding: content.encoding,
        mtimeMs: content.mtimeMs,
        eol: content.eol,
        encoding: content.encoding,
      }));
      setExternallyChanged(false);
      setError(null);
      setStatus(`已重新载入 ${content.path}`);
    } catch (caught) {
      setError(messageOf(caught));
    }
  }, [providerFor, updateFile]);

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

  const activeWorkspaceRoot = file?.workspaceRoot ?? activeRoot ?? sessions[sessions.length - 1]?.info.root ?? null;
  const workspace = activeWorkspaceRoot === null
    ? null
    : sessions.find((session) => sameRoot(session.info.root, activeWorkspaceRoot))?.info ?? null;
  const activeProvider = activeWorkspaceRoot === null ? fallbackProvider : providerFor(activeWorkspaceRoot) ?? fallbackProvider;

  return {
    provider: activeProvider,
    providerFor,
    environmentKind: environment.kind,
    workspace,
    workspaces: sessions.map((session) => session.info),
    file,
    isDirty: isDirtyFile(file),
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
    openRelativeLink,
    expandDirectory,
    createEntry,
    renameEntry,
    removeEntry,
    setText,
    setEncoding,
    save,
    reloadFromDisk,
    overwrite,
    setOnlyMarkdown,
    dismissError: () => setError(null),
    notice: (message: string) => setStatus(message),
  };
}
