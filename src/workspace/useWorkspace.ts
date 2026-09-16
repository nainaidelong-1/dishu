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
  dirnameOf,
  isMarkdownPath,
  joinRelPath,
} from "../storage/paths";
import {
  ConflictError,
  OutsideWorkspaceError,
  StorageError,
  type DirEntry,
  type Eol,
  type RelPath,
  type StorageProvider,
  type Unwatch,
  type WorkspaceInfo,
} from "../storage/types";
import { DISCARD_MESSAGE, type ConfirmDiscard } from "./confirmDiscard";

/** 工作区根目录在工作区相对路径里的表示 */
const ROOT: RelPath = "";

export interface OpenFileState {
  path: RelPath;
  /** 编辑器当前内容 */
  text: string;
  /** 上次读取或保存时的内容，用来判断脏状态 */
  baselineText: string;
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
  closeWorkspace(): Promise<void>;
  toggleDirectory(path: RelPath): Promise<void>;
  openFile(path: RelPath): Promise<void>;
  /** 打开预览里指向工作区文件的相对链接（R-19），返回解析出的路径或 null */
  openRelativeLink(href: string): Promise<RelPath | null>;
  setText(text: string): void;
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

export interface WorkspaceOptions {
  /**
   * 有未保存改动时的确认入口（R-11 离开保护）。
   * 返回 true 表示"丢弃改动，继续"；false 表示"留在原地"。
   * 缺省用 `window.confirm`；Tauri 形态由 App 传原生 `ask()`。
   */
  confirmDiscard?: ConfirmDiscard;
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
  const confirmDiscardRef = useRef<ConfirmDiscard>(
    options.confirmDiscard ?? (async () => window.confirm(DISCARD_MESSAGE)),
  );
  confirmDiscardRef.current = options.confirmDiscard ?? confirmDiscardRef.current;

  const guardDiscard = useCallback(async (): Promise<boolean> => {
    const current = fileRef.current;
    if (current === null || current.text === current.baselineText) return true;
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
        setExternallyChanged(disk.text !== current.baselineText);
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
        current.text !== current.baselineText &&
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

  const setText = useCallback((text: string): void => {
    setFile((prev) => (prev ? { ...prev, text } : prev));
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
  const applySaved = useCallback((path: RelPath, text: string, mtimeMs: number): void => {
    setFile((prev) =>
      prev && prev.path === path ? { ...prev, baselineText: text, mtimeMs } : prev,
    );
    setExternallyChanged(false);
    setStatus(`已保存 ${path}`);
    setError(null);
  }, []);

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
      applySaved(current.path, current.text, mtimeMs);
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
      applySaved(current.path, current.text, mtimeMs);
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
    isDirty: file !== null && file.text !== file.baselineText,
    externallyChanged,
    error,
    status,
    busy,
    onlyMarkdown,
    entriesFor,
    isExpanded,
    openWorkspace,
    closeWorkspace,
    toggleDirectory,
    openFile,
    openRelativeLink,
    setText,
    save,
    reloadFromDisk,
    overwrite,
    setOnlyMarkdown,
    dismissError: useCallback(() => setError(null), []),
    notice: setStatus,
  };
}
