/**
 * StorageProvider 的 Tauri 实现：把 Rust 侧的 command 包装成前端契约。
 *
 * 这一层是"接线"的关键，职责只有两件：
 * 1. **命令名的映射**——与后端函数同名，参数名由 Tauri 自动做 snake_case → camelCase 转换；
 * 2. **错误的还原**——后端返回 `{ kind, path, message }`，这里还原成对应的错误类，
 *    让上层可以 `instanceof ConflictError` 这样判断，而不用去比对字符串。
 *
 * 契约的细节（命令名、入参、枚举取值）记录在 `docs/spec.md` 第 4 节；
 * 本文件的单元测试逐条盯着这些名字，改名会被立刻发现。
 */

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { isUnderPath, normalizeRelPath } from "./paths";
import {
  AlreadyExistsError,
  ConflictError,
  NotFoundError,
  OutsideWorkspaceError,
  StorageError,
  WrongKindError,
  type DirEntry,
  type DirectoryBatch,
  type FileChange,
  type FileContent,
  type ExternalPathTarget,
  type RelPath,
  type StorageProvider,
  type Unwatch,
  type WorkspaceInfo,
  type WriteOptions,
} from "./types";

/** 后端推送变更的事件名；必须与 `src-tauri/src/storage/commands.rs` 的 `CHANGE_EVENT` 一致 */
export const CHANGE_EVENT = "storage://change";

/**
 * 图片自定义协议名。必须与 `src-tauri/src/assets.rs` 的 `ASSET_SCHEME` 一致。
 *
 * Windows 上 WebView 只认 `http://<scheme>.localhost/...` 这种形态，
 * 其它平台用标准自定义协议形式。这是 Tauri 自定义协议的平台差异，
 * 前端不拼绝对路径——协议处理函数本身就只接受**工作区相对路径**。
 */
export const ASSET_SCHEME = "mdasset";

/** 让原生层按真实文件系统类型解析桌面传入的绝对路径（R-33 / R-34）。 */
export async function inspectExternalPath(path: string): Promise<ExternalPathTarget> {
  try {
    return await invoke<ExternalPathTarget>("inspect_external_path", { path });
  } catch (raw) {
    throw toStorageError(raw);
  }
}

/** 每段单独编码：`assets/图 1.png` → `assets/%E5%9B%BE%201.png`（斜杠保持分隔语义） */
export function assetUrlFor(relPath: RelPath, workspaceRoot?: string): string {
  const normalized = normalizeRelPath(relPath);
  const encoded = normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const host = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)
    ? `http://${ASSET_SCHEME}.localhost`
    : `${ASSET_SCHEME}://localhost`;
  const rootQuery = workspaceRoot === undefined ? "" : `?root=${encodeURIComponent(workspaceRoot)}`;
  return `${host}/${encoded}${rootQuery}`;
}

/** 后端错误的序列化形态 */
interface BackendErrorPayload {
  kind?: unknown;
  path?: unknown;
  message?: unknown;
}

/**
 * 把后端错误还原成前端错误类。
 *
 * 后端的 `kind` 取值与错误类同名（见 `src-tauri/src/storage/err.rs`）。
 * 未知 kind 一律降级为 `StorageError` 而不是抛异常——后端将来新增错误类型时，
 * 前端只会提示得不够具体，而不会整个崩掉。
 */
export function toStorageError(raw: unknown): StorageError {
  const payload: BackendErrorPayload =
    typeof raw === "object" && raw !== null ? (raw as BackendErrorPayload) : {};

  const path = typeof payload.path === "string" ? payload.path : "";
  const message =
    typeof payload.message === "string" && payload.message !== "" ? payload.message : String(raw);

  switch (payload.kind) {
    case "NotFound":
      return new NotFoundError(path, message);
    case "AlreadyExists":
      return new AlreadyExistsError(path, message);
    case "Conflict":
      return new ConflictError(path, message);
    case "OutsideWorkspace":
      return new OutsideWorkspaceError(path, message);
    case "WrongKind":
      // 后端只在 message 里说明了期望的类型，按关键字还原成契约里的枚举
      return new WrongKindError(
        path,
        message.includes("directory") ? "directory" : "file",
        message,
      );
    default:
      return new StorageError(message);
  }
}

export class TauriStorageProvider implements StorageProvider {
  /** 同一根目录内多个前端订阅共享一个后端监听器。 */
  private watcherConsumers = 0;
  private workspaceRoot: string | null = null;

  private root(): string {
    if (this.workspaceRoot === null) throw new StorageError("尚未打开工作区");
    return this.workspaceRoot;
  }

  private async call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    try {
      return await invoke<T>(command, args);
    } catch (raw) {
      throw toStorageError(raw);
    }
  }

  async openWorkspace(root: string): Promise<WorkspaceInfo> {
    const info = await this.call<WorkspaceInfo>("open_workspace", { root });
    this.workspaceRoot = info.root;
    return info;
  }

  async closeWorkspace(): Promise<void> {
    const root = this.workspaceRoot;
    if (root === null) return;
    await this.call<void>("close_workspace", { root });
    this.workspaceRoot = null;
  }

  async listDirectory(path: RelPath): Promise<DirEntry[]> {
    return this.call<DirEntry[]>("list_directory", { root: this.root(), path });
  }

  async listDirectoryLimited(path: RelPath, limit: number): Promise<DirectoryBatch> {
    return this.call<DirectoryBatch>("list_directory_limited", { root: this.root(), path, limit });
  }

  async readFileLimited(path: RelPath, maxBytes: number): Promise<FileContent> {
    return this.call<FileContent>("read_file_limited", { root: this.root(), path, maxBytes });
  }

  async readFile(path: RelPath): Promise<FileContent> {
    return this.call<FileContent>("read_file", { root: this.root(), path });
  }

  async writeFile(
    path: RelPath,
    text: string,
    options: WriteOptions = {},
  ): Promise<{ mtimeMs: number }> {
    // 显式传 null：后端的 Option<T> 遇到 null 即为 None，比省略字段更明确
    return this.call<{ mtimeMs: number }>("write_file", {
      root: this.root(),
      path,
      text,
      eol: options.eol ?? null,
      encoding: options.encoding ?? null,
      expectedMtimeMs: options.expectedMtimeMs ?? null,
    });
  }

  async createFile(path: RelPath, text?: string): Promise<void> {
    await this.call<void>("create_file", { root: this.root(), path, text: text ?? null });
  }

  async createDirectory(path: RelPath): Promise<void> {
    await this.call<void>("create_directory", { root: this.root(), path });
  }

  async rename(from: RelPath, to: RelPath): Promise<void> {
    await this.call<void>("rename", { root: this.root(), from, to });
  }

  async remove(path: RelPath): Promise<void> {
    await this.call<void>("remove", { root: this.root(), path });
  }

  resolveAssetUrl(path: RelPath): string | null {
    // 只做 URL 拼装，不碰磁盘：真正的读取发生在 WebView 请求这个 URL 时，
    // 由 Rust 侧的协议处理函数做边界校验（越界、非图片、超大一律拒绝）
    try {
      return assetUrlFor(path, this.root());
    } catch {
      return null;
    }
  }

  async exists(path: RelPath): Promise<boolean> {
    return this.call<boolean>("exists", { root: this.root(), path });
  }

  async watch(path: RelPath, onChange: (change: FileChange) => void): Promise<Unwatch> {
    const scope = normalizeRelPath(path);
    const root = this.root();

    const unlisten: UnlistenFn = await listen<FileChange>(CHANGE_EVENT, (event) => {
      const change = event.payload;
      if (!change || change.root !== root || typeof change.path !== "string") return;
      // 后端推送工作区内全部变更，具体的监听范围由前端按路径前缀过滤
      if (!isUnderPath(change.path, scope)) return;
      onChange(change);
    });

    this.watcherConsumers += 1;
    if (this.watcherConsumers === 1) {
      try {
        await this.call<void>("watch_workspace", { root });
      } catch (error) {
        // 监听器启动失败要把刚注册的订阅回滚，否则计数会永远偏高
        this.watcherConsumers -= 1;
        unlisten();
        throw error;
      }
    }

    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      unlisten();
      this.watcherConsumers = Math.max(0, this.watcherConsumers - 1);
      if (this.watcherConsumers === 0) {
        void this.call<void>("unwatch_workspace", { root }).catch(() => {
          // 停止监听失败不该抛给调用方：最坏情况只是多收几条事件
        });
      }
    };
  }
}

export function createTauriStorageProvider(): StorageProvider {
  return new TauriStorageProvider();
}
