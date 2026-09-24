/**
 * 工作区状态：把 `StorageProvider` 变成界面可用的状态机。
 *
 * 覆盖 P0 主链路：打开工作区 → 文件树 → 打开文件 → 编辑 → 保存，
 * 以及 R-11（脏状态）与 R-12（外部改动冲突）两处保护。
 *
 * 与存储层的关系：本模块只依赖 `StorageProvider` 接口，因此单元测试里换成内存实现即可，
 * 不需要跑起 Tauri，也不碰真实磁盘。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { WorkspaceEnvironment } from "../storage/environment";
import {
  basenameOf,
  dirnameOf,
  isMarkdownPath,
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

/** 工作区根目录在工作区相对路径里的表示 */
const ROOT: RelPath = "";

export interface OpenFileState {
  path: RelPath;
  /** 编辑器当前内容 */
  text: string;
  /** 上次读取或保存时的内容，用来判断脏状态 */
  baselineText: string;
  /** 上次读取或保存时的编码；仅切换编码也属于未保存改动 */
  baselineEncoding: string;
  /** 上次读取或保存时磁盘上的修改时间，保存时用于冲突检测（R-12） */
  mtimeMs: number;
  eol: Eol;
  encoding: string;
}

export interface WorkspaceController {
  /** 底层存储实现：图片 URL 解析等需要与工作区同一实例（R-18） */
  provider: StorageProvider;
  environmentKind: WorkspaceEnvironment["kind"];
  workspace: WorkspaceInfo | null;
  file: OpenFileState | null;
  /** 有未保存改动（R-11） */
  isDirty: boolean;
  /** 磁盘上的内容已被外部修改（R-12） */
  externallyChanged: boolean;
  error: string | null;
  status: string;
  busy: boolean;
  /** 文件树是否只显示 Markdown（R-03） */
  onlyMarkdown: boolean;

  entriesFor(path: RelPath): DirEntry[];
  isExpanded(path: RelPath): boolean;

  openWorkspace(target?: string): Promise<void>;
  /** 打开从桌面拖入的绝对路径（R-33）。 */
  openExternalPath(path: string): Promise<void>;
  closeWorkspace(): Promise<void>;
  toggleDirectory(path: RelPath): Promise<void>;
  openFile(path: RelPath): Promise<void>;
  /** 打开预览里指向工作区文件的相对链接（R-19），返回解析出的路径或 null */
  openRelativeLink(href: string): Promise<RelPath | null>;

  /** 幂等展开目录（R-06） */
  expandDirectory(path: RelPath): void;
  /** 新建文件或目录（R-06）；返回新路径，失败（含名字非法）返回 null */
  createEntry(parent: RelPath, name: string, kind: TreeEntryKind): Promise<RelPath | null>;
  /** 重命名（R-06）；返回是否成功 */
  renameEntry(path: RelPath, newName: string): Promise<boolean>;
  /** 删除到回收站（R-06）；返回是否执行了删除 */
  removeEntry(path: RelPath): Promise<boolean>;
  setText(text: string): void;
  setEncoding(encoding: TextEncoding): void;
  save(): Promise<void>;
  /** 冲突时：放弃本地改动，加载磁盘版本 */
  reloadFromDisk(): Promise<void>;
  /** 冲突时：无视磁盘改动，强制覆盖 */
  overwrite(): Promise<void>;
  setOnlyMarkdown(value: boolean): void;
  dismissError(): void;
  /** 中性反馈（不报错，也不改变状态）：例如预览里点到暂不支持的链接 */
  notice(message: string): void;
}

/** 文件树里能新建的东西（R-06） */
export type TreeEntryKind = "file" | "directory";

export interface WorkspaceOptions {
  /**
   * 有未保存改动时的确认入口（R-11 离开保护）。
   * 返回 true 表示"丢弃改动，继续"；false 表示"留在原地"。
   * 缺省用 `window.confirm`；Tauri 形态由 App 传原生 `ask()`。
   */
  confirmDiscard?: ConfirmDiscard;

  /**
   * 删除到回收站前的确认入口（R-06）。
   * 返回 true 表示"确认移走"；false 表示"取消"。
   * 缺省用 `window.confirm`；Tauri 形态由 App 传原生 `ask()`。
   */
  confirmDelete?: ConfirmDelete;
}

function messageOf(error: unknown): string {
  if (error instanceof StorageError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

export function useWorkspace(
  environment: WorkspaceEnvironment,
  options: WorkspaceOptions = {},
): WorkspaceController {
  const provider: StorageProvider = useMemo(
    () => environment.createProvider(),
    [environment],
  );

  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [entries, setEntries] = useState<Record<RelPath, DirEntry[]>>({});
  const [expanded, setExpanded] = useState<RelPath[]>([]);
  const [file, setFile] = useState<OpenFileState | null>(null);
  const [externallyChanged, setExternallyChanged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("尚未打开工作区");
  const [busy, setBusy] = useState(false);
  const [onlyMarkdown, setOnlyMarkdown] = useState(true);

  // R-11：有未保存改动时，所有"会丢弃当前编辑"的路径都要先过这一关。
  // 回调用 ref 取最新值，避免下游 useCallback 频繁重建。
  const confirmDeleteRef = useRef<ConfirmDelete>(
    options.confirmDelete ?? (async (message) => window.confirm(message)),
  );
  confirmDeleteRef.current = options.confirmDelete ?? confirmDeleteRef.current;

  const confirmDiscardRef = useRef<ConfirmDiscard>(
    options.confirmDiscard ?? (async () => window.confirm(DISCARD_MESSAGE)),
  );
  confirmDiscardRef.current = options.confirmDiscard ?? confirmDiscardRef.current;

  const guardDiscard = useCallback(async (): Promise<boolean> => {
    const current = fileRef.current;
    if (
      current === null ||
      (current.text === current.baselineText && current.encoding === current.baselineEncoding)
    ) return true;
    return confirmDiscardRef.current();
  }, []);

  // 事件回调与异步流程需要读到"最新"的打开文件，用 ref 规避闭包捕获旧值
  const fileRef = useRef<OpenFileState | null>(null);
  useEffect(() => {
    fileRef.current = file;
  }, [file]);

  const expandedRef = useRef<RelPath[]>([]);
  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  const loadDirectory = useCallback(
    async (path: RelPath): Promise<void> => {
      const list = await provider.listDirectory(path);
      setEntries((prev) => ({ ...prev, [path]: list }));
    },
    [provider],
  );

  /**
   * 判断当前打开的文件是否被外部改过（R-12）。
   * 判据是「磁盘内容 ≠ 我们的基线内容」，而不是「收到过变更事件」——
   * 否则我们自己每次保存都会把自己判成外部改动。
   */
  const evaluateExternalChange = useCallback(
    async (path: RelPath): Promise<void> => {
      const current = fileRef.current;
      if (!current || current.path !== path) return;
      try {
        const disk = await provider.readFile(path);
        // 判据是"磁盘内容与基线是否一致"，但有两种一致就不该报冲突：
        //   1. 磁盘 == 基线：本来就没变；
        //   2. 磁盘 == 编辑器里的当前内容：这是我们自己刚写下去的那份
        //      （保存的写入本身就会触发监听器，不能自己被自己吓一跳）。
        const sameAsBaseline =
          disk.text === current.baselineText && disk.encoding === current.baselineEncoding;
        const sameAsBuffer = disk.text === current.text && disk.encoding === current.encoding;
        setExternallyChanged(!(sameAsBaseline || sameAsBuffer));
      } catch {
        // 读不到（多半是被删了）也按外部改动处理，让用户看到提示
        setExternallyChanged(true);
      }
    },
    [provider],
  );

  const refreshVisibleDirectories = useCallback(async (): Promise<void> => {
    for (const path of [ROOT, ...expandedRef.current]) {
      try {
        await loadDirectory(path);
      } catch {
        // 目录可能已被删除，忽略即可
      }
    }
  }, [loadDirectory]);

  // 打开工作区后启动监听：文件树的刷新与外部改动提示都靠它
  useEffect(() => {
    if (!workspace) return;

    let disposed = false;
    const unwatchRef: { current: Unwatch | null } = { current: null };

    void provider
      .watch(ROOT, (change) => {
        if (disposed) return;
        void refreshVisibleDirectories();
        void evaluateExternalChange(change.path);
      })
      .then((unwatch) => {
        if (disposed) {
          unwatch();
          return;
        }
        unwatchRef.current = unwatch;
      })
      .catch(() => {
        // 监听不可用不应阻塞使用；界面仍可手动刷新
      });

    return () => {
      disposed = true;
      unwatchRef.current?.();
      unwatchRef.current = null;
    };
  }, [workspace, provider, refreshVisibleDirectories, evaluateExternalChange]);

  const openWorkspace = useCallback(
    async (picked?: string): Promise<void> => {
      if (!(await guardDiscard())) {
        setStatus("已保留未保存的改动");
        return;
      }

      setBusy(true);
      try {
        // 传入了目标就直接打开（R-02 启动恢复上次工作区）；否则走系统的目录选择器
        const root = picked ?? (await environment.pickDirectory());
        if (!root) {
          setStatus("已取消选择工作区");
          return;
        }

        const info = await provider.openWorkspace(root);
        setWorkspace(info);
        setEntries({});
        setExpanded([]);
        setFile(null);
        setExternallyChanged(false);
        setError(null);
        setStatus(`已打开 ${info.name}`);
        await loadDirectory(ROOT);
      } catch (caught) {
        setError(messageOf(caught));
      } finally {
        setBusy(false);
      }
    },
    [environment, provider, loadDirectory, guardDiscard],
  );

  const openExternalPath = useCallback(
    async (path: string): Promise<void> => {
      let target: ExternalPathTarget;
      try {
        target = await environment.resolveExternalPath(path);
      } catch (caught) {
        setError(messageOf(caught));
        return;
      }

      const sameWorkspace = workspace?.root === target.root;
      const current = fileRef.current;
      if (
        sameWorkspace &&
        (target.filePath === null || current?.path === target.filePath)
      ) {
        setStatus(target.filePath === null ? "工作区已打开" : `已打开 ${target.filePath}`);
        return;
      }

      if (!(await guardDiscard())) {
        setStatus("已保留未保存的改动");
        return;
      }

      setBusy(true);
      try {
        if (!sameWorkspace) {
          const info = await provider.openWorkspace(target.root);
          setWorkspace(info);
          setEntries({});
          setExpanded([]);
          setFile(null);
        }

        const rootEntries = await provider.listDirectory(ROOT);
        setEntries((previous) => ({
          ...(sameWorkspace ? previous : {}),
          [ROOT]: rootEntries,
        }));

        if (target.filePath !== null) {
          const content = await provider.readFile(target.filePath);
          setFile({
            path: content.path,
            text: content.text,
            baselineText: content.text,
            baselineEncoding: content.encoding,
            mtimeMs: content.mtimeMs,
            eol: content.eol,
            encoding: content.encoding,
          });
          setStatus(`已打开 ${content.path}`);
        } else {
          setFile(null);
          setStatus(`已打开 ${basenameOf(target.root)}`);
        }

        setExternallyChanged(false);
        setError(null);
      } catch (caught) {
        setError(messageOf(caught));
      } finally {
        setBusy(false);
      }
    },
    [environment, guardDiscard, provider, workspace?.root],
  );

  const closeWorkspace = useCallback(async (): Promise<void> => {
    if (!(await guardDiscard())) {
      setStatus("已保留未保存的改动");
      return;
    }
    setWorkspace(null);
    setEntries({});
    setExpanded([]);
    setFile(null);
    setExternallyChanged(false);
    setError(null);
    setStatus("尚未打开工作区");
  }, [guardDiscard]);

  const toggleDirectory = useCallback(
    async (path: RelPath): Promise<void> => {
      if (expandedRef.current.includes(path)) {
        setExpanded((prev) => prev.filter((item) => item !== path));
        return;
      }
      setExpanded((prev) => [...prev, path]);
      try {
        await loadDirectory(path);
      } catch (caught) {
        setError(messageOf(caught));
      }
    },
    [loadDirectory],
  );

  const openFile = useCallback(
    async (path: RelPath): Promise<void> => {
      // R-11：换文件会丢弃当前编辑，脏状态下先确认。
      // 同一路径的重开（如刷新目录后点同一个文件）不拦——它本来就是要重新读盘。
      const current = fileRef.current;
      if (
        current !== null &&
        current.path !== path &&
        (current.text !== current.baselineText || current.encoding !== current.baselineEncoding) &&
        !(await confirmDiscardRef.current())
      ) {
        setStatus("已保留未保存的改动");
        return;
      }

      try {
        const content = await provider.readFile(path);
        setFile({
          path: content.path,
          text: content.text,
          baselineText: content.text,
          baselineEncoding: content.encoding,
          mtimeMs: content.mtimeMs,
          eol: content.eol,
          encoding: content.encoding,
        });
        setExternallyChanged(false);
        setError(null);
        setStatus(`已打开 ${content.path}`);
      } catch (caught) {
        setError(messageOf(caught));
      }
    },
    [provider],
  );

  /**
   * 新建文件或目录（R-06）。
   *
   * 名字先过 `validateEntryName` 本地校验——大多数错误（保留字符、保留名、结尾点空格）
   * 都能在提交前说清楚，不用等文件系统报错。新建文件成功后**顺手打开它**：
   * 用户新建文件的意图几乎总是"要往里写东西"。
   */
  const createEntry = useCallback(
    async (parent: RelPath, name: string, kind: TreeEntryKind): Promise<RelPath | null> => {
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

      setBusy(true);
      try {
        if (kind === "directory") {
          await provider.createDirectory(target);
          // 新目录要能被看见：让父目录展开
          setExpanded((list) => (parent === "" || list.includes(parent) ? list : [...list, parent]));
        } else {
          await provider.createFile(target);
        }
        await loadDirectory(parent);
        setError(null);
        setStatus(`已新建${kind === "directory" ? "目录" : "文件"}：${target}`);
        if (kind === "file") await openFile(target);
        return target;
      } catch (caught) {
        setError(messageOf(caught));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [provider, loadDirectory, openFile],
  );

  /**
   * 重命名文件或目录（R-06）。
   *
   * 两个容易漏的点：
   * 1. **打开的文件在被改名对象里**时，要跟着换路径（内容与脏标记都不动，只换 path），
   *    否则保存会写回一个已经不存在的路径；
   * 2. **展开状态与已加载目录的键**也要一起改，否则改名后目录会收起、看着像丢了内容。
   */
  const renameEntry = useCallback(
    async (path: RelPath, newName: string): Promise<boolean> => {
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

      setBusy(true);
      try {
        await provider.rename(path, target);

        const remap = (value: RelPath): RelPath =>
          isUnderPath(value, path) ? `${target}${value.slice(path.length)}` : value;

        const current = fileRef.current;
        if (current !== null && isUnderPath(current.path, path)) {
          const next = { ...current, path: remap(current.path) };
          fileRef.current = next;
          setFile(next);
        }

        setExpanded((list) => list.map(remap));
        setEntries((prev) => {
          const next: Record<RelPath, DirEntry[]> = {};
          for (const [key, value] of Object.entries(prev)) next[remap(key)] = value;
          return next;
        });

        await loadDirectory(parent);
        setError(null);
        setStatus(`已重命名为：${newName}`);
        return true;
      } catch (caught) {
        setError(messageOf(caught));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [provider, loadDirectory],
  );

  /**
   * 删除文件或目录（R-06）：先过脏数据保护，再确认，最后走系统回收站（NFR-03）。
   * 删掉的正好是当前打开的文件（或它的上级目录）时，关闭当前文档。
   */
  const removeEntry = useCallback(
    async (path: RelPath): Promise<boolean> => {
      const current = fileRef.current;
      const removingOpenFile = current !== null && isUnderPath(current.path, path);

      if (removingOpenFile && !(await guardDiscard())) {
        setStatus("已取消删除");
        return false;
      }

      const confirmed = await confirmDeleteRef.current(deleteMessage(basenameOf(path)));
      if (!confirmed) {
        setStatus("已取消删除");
        return false;
      }

      setBusy(true);
      try {
        await provider.remove(path);

        if (removingOpenFile) {
          fileRef.current = null;
          setFile(null);
        }
        setExpanded((list) => list.filter((entry) => !isUnderPath(entry, path)));
        setEntries((prev) => {
          const next: Record<RelPath, DirEntry[]> = {};
          for (const [key, value] of Object.entries(prev)) {
            if (!isUnderPath(key, path)) next[key] = value;
          }
          return next;
        });

        await loadDirectory(dirnameOf(path));
        setError(null);
        setStatus(`已移到回收站：${path}`);
        return true;
      } catch (caught) {
        setError(messageOf(caught));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [provider, loadDirectory, guardDiscard],
  );

  /** 幂等展开目录（R-06 新建前要能看见输入框；与 toggle 不同，重复调用不会收起） */
  const expandDirectory = useCallback((path: RelPath): void => {
    if (path === "") return;
    setExpanded((list) => (list.includes(path) ? list : [...list, path]));
  }, []);

  const setText = useCallback((text: string): void => {
    setFile((prev) => (prev ? { ...prev, text } : prev));
  }, []);

  const setEncoding = useCallback((encoding: TextEncoding): void => {
    setFile((prev) => (prev ? { ...prev, encoding } : prev));
  }, []);

  /**
   * 解析并打开预览里的工作区内相对链接（R-19）。
   * 相对基准是**当前文件所在目录**；`#锚点` 部分剥离（跨文件锚点定位未做）。
   * 返回解析出的工作区路径；null 表示没有打开（原因已写入 status）。
   */
  const openRelativeLink = useCallback(
    async (href: string): Promise<RelPath | null> => {
      const current = fileRef.current;
      if (current === null) {
        setStatus("没有打开的文档，无法解析相对链接");
        return null;
      }

      const hashIndex = href.indexOf("#");
      const pathPart = hashIndex === -1 ? href : href.slice(0, hashIndex);
      if (pathPart.trim() === "") return null;

      let target: RelPath;
      try {
        target = joinRelPath(dirnameOf(current.path), pathPart);
      } catch (caught) {
        // `../..` 试图越出工作区：与 NFR-03 一致，明确拒绝
        setStatus(
          caught instanceof OutsideWorkspaceError
            ? "链接越出了工作区范围，已拒绝"
            : messageOf(caught),
        );
        return null;
      }

      let exists = false;
      let isDirectory = false;
      try {
        exists = await provider.exists(target);
      } catch {
        exists = false;
      }
      if (!exists) {
        setStatus(`链接目标不存在：${target}`);
        return null;
      }

      // 指向目录的链接打不开：给一句明确提示，而不是抛"路径类型不符"
      try {
        await provider.listDirectory(target);
        isDirectory = true;
      } catch {
        isDirectory = false;
      }
      if (isDirectory) {
        setStatus(`链接指向的是目录：${target}`);
        return null;
      }

      await openFile(target);
      return target;
    },
    [provider, openFile],
  );

  /** 保存成功后就地更新基线，避免把"自己写的"误判成外部改动 */
  const applySaved = useCallback(
    (path: RelPath, text: string, encoding: string, mtimeMs: number): void => {
      // **同步更新 ref**，这一步不能少：文件监听器的回调是异步的，可能早于 React 重渲染，
      // 那时 `fileRef.current` 里还是保存前的旧基线，`evaluateExternalChange` 就会把
      // 我们自己刚写下去的磁盘内容判成"外部改动"——真实文件系统上必现（内存替身里偶尔才撞上）。
      const current = fileRef.current;
      if (current !== null && current.path === path) {
        fileRef.current = { ...current, baselineText: text, baselineEncoding: encoding, mtimeMs };
      }
      setFile((prev) =>
        prev && prev.path === path
          ? { ...prev, baselineText: text, baselineEncoding: encoding, mtimeMs }
          : prev,
      );
      setExternallyChanged(false);
      setStatus(`已保存 ${path}`);
      setError(null);
    },
    [],
  );

  const save = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (!current) return;

    setBusy(true);
    try {
      const { mtimeMs } = await provider.writeFile(current.path, current.text, {
        eol: current.eol,
        encoding: current.encoding,
        expectedMtimeMs: current.mtimeMs,
      });
      applySaved(current.path, current.text, current.encoding, mtimeMs);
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
  }, [provider, applySaved]);

  const overwrite = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (!current) return;

    setBusy(true);
    try {
      // 刻意不带 expectedMtimeMs：这是"以我为准"的显式选择
      const { mtimeMs } = await provider.writeFile(current.path, current.text, {
        eol: current.eol,
        encoding: current.encoding,
      });
      applySaved(current.path, current.text, current.encoding, mtimeMs);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }, [provider, applySaved]);

  const reloadFromDisk = useCallback(async (): Promise<void> => {
    const current = fileRef.current;
    if (!current) return;

    try {
      const content = await provider.readFile(current.path);
      setFile({
        path: content.path,
        text: content.text,
        baselineText: content.text,
        baselineEncoding: content.encoding,
        mtimeMs: content.mtimeMs,
        eol: content.eol,
        encoding: content.encoding,
      });
      setExternallyChanged(false);
      setError(null);
      setStatus(`已重新载入 ${content.path}`);
    } catch (caught) {
      setError(messageOf(caught));
    }
  }, [provider]);

  const entriesFor = useCallback(
    (path: RelPath): DirEntry[] => {
      const list = entries[path] ?? [];
      if (!onlyMarkdown) return list;
      return list.filter(
        (entry) => entry.kind === "directory" || isMarkdownPath(entry.path),
      );
    },
    [entries, onlyMarkdown],
  );

  const isExpanded = useCallback(
    (path: RelPath): boolean => expanded.includes(path),
    [expanded],
  );

  return {
    provider,
    environmentKind: environment.kind,
    workspace,
    file,
    isDirty:
      file !== null &&
      (file.text !== file.baselineText || file.encoding !== file.baselineEncoding),
    externallyChanged,
    error,
    status,
    busy,
    onlyMarkdown,
    entriesFor,
    isExpanded,
    openWorkspace,
    openExternalPath,
    closeWorkspace,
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
    dismissError: useCallback(() => setError(null), []),
    notice: setStatus,
  };
}
