/**
 * StorageProvider 的内存实现
 *
 * 用途有两个，缺一不可：
 * 1. **测试替身**——单元测试与 UI 测试不需要真实磁盘，也不需要跑起 Tauri（NFR-08）；
 * 2. **开发桩**——在 Rust 侧文件读写命令尚未落地前，界面可以先用它跑通。
 *
 * 行为刻意贴近真实文件系统（而不是无脑宽容）：
 * - 父目录不存在时新建文件会失败，与真实 FS 一致，便于提前暴露路径错误；
 * - `writeFile` 会真正推进 mtime，因此 R-12 的冲突检测可以被测试到。
 */

import {
  AlreadyExistsError,
  ConflictError,
  NotFoundError,
  StorageError,
  WrongKindError,
  type DirEntry,
  type DirectoryBatch,
  type Eol,
  type FileChange,
  type FileChangeKind,
  type FileContent,
  type RelPath,
  type StorageProvider,
  type Unwatch,
  type WorkspaceInfo,
  type WriteOptions,
} from "./types";
import { assertInsideWorkspace, basenameOf, dirnameOf, isUnderPath } from "./paths";
import { detectEol, toLf } from "./text";

interface MemoryFile {
  /** 统一为 LF 的正文 */
  text: string;
  eol: Eol;
  encoding: string;
  mtimeMs: number;
}

interface MemoryWatcher {
  path: RelPath;
  onChange: (change: FileChange) => void;
}

export class MemoryStorageProvider implements StorageProvider {
  private readonly files = new Map<RelPath, MemoryFile>();
  private readonly directories = new Set<RelPath>([""]);
  private readonly watchers = new Set<MemoryWatcher>();
  private clock = 1_700_000_000_000;
  private workspace: WorkspaceInfo | null = { root: "memory://workspace", name: "workspace" };

  /**
   * @param initial 预置内容，键为工作区相对路径（含必要父目录，会自动补齐）
   */
  /**
   * @param initial 文本文件（路径 → 内容）
   * @param assets  图片等二进制资源（路径 → data URL），供 R-18 的图片渲染使用。
   *                内存形态没有磁盘可读，所以资源也是"直接给现成的 URL"。
   */
  private readonly assets = new Map<RelPath, string>();

  constructor(initial: Record<string, string> = {}, assets: Record<string, string> = {}) {
    for (const [path, text] of Object.entries(initial)) {
      const normalized = assertInsideWorkspace(path);
      this.ensureDirectoryChain(dirnameOf(normalized));
      this.files.set(normalized, {
        text: toLf(text),
        eol: detectEol(text),
        encoding: "utf-8",
        mtimeMs: this.tick(),
      });
    }

    for (const [path, url] of Object.entries(assets)) {
      this.assets.set(assertInsideWorkspace(path), url);
    }
  }

  // ---------- 内部工具 ----------

  private tick(): number {
    this.clock += 1000;
    return this.clock;
  }

  private ensureDirectoryChain(path: RelPath): void {
    let current = "";
    for (const segment of path.split("/")) {
      if (segment === "") continue;
      current = current === "" ? segment : `${current}/${segment}`;
      this.directories.add(current);
    }
  }

  private requireDirectory(path: RelPath): void {
    if (!this.directories.has(path)) {
      throw new NotFoundError(path);
    }
  }

  private emit(path: RelPath, kind: FileChangeKind): void {
    for (const watcher of this.watchers) {
      if (isUnderPath(path, watcher.path)) {
        watcher.onChange({ root: this.workspace?.root ?? "", path, kind });
      }
    }
  }

  /** 测试辅助：拿到全部文件的纯文本快照 */
  snapshot(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [path, file] of this.files) {
      out[path] = file.text;
    }
    return out;
  }

  // ---------- StorageProvider ----------

  async openWorkspace(root: string): Promise<WorkspaceInfo> {
    this.workspace = {
      root,
      name: basenameOf(root) || root,
    };
    this.directories.add("");
    return this.workspace;
  }

  async closeWorkspace(): Promise<void> {
    this.workspace = null;
    this.watchers.clear();
  }

  async listDirectory(path: RelPath): Promise<DirEntry[]> {
    const target = assertInsideWorkspace(path);
    this.requireDirectory(target);

    const entries: DirEntry[] = [];

    for (const [filePath, file] of this.files) {
      if (dirnameOf(filePath) !== target) continue;
      entries.push({
        name: basenameOf(filePath),
        path: filePath,
        kind: "file",
        size: file.text.length,
        mtimeMs: file.mtimeMs,
      });
    }

    for (const dirPath of this.directories) {
      if (dirPath === "" || dirPath === target) continue;
      if (dirnameOf(dirPath) !== target) continue;
      entries.push({
        name: basenameOf(dirPath),
        path: dirPath,
        kind: "directory",
      });
    }

    entries.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return entries;
  }

  async readFile(path: RelPath): Promise<FileContent> {
    const target = assertInsideWorkspace(path);
    if (this.directories.has(target) && !this.files.has(target)) {
      throw new WrongKindError(target, "file");
    }
    const file = this.files.get(target);
    if (!file) throw new NotFoundError(target);
    return {
      path: target,
      text: file.text,
      eol: file.eol,
      encoding: file.encoding,
      mtimeMs: file.mtimeMs,
    };
  }

  async listDirectoryLimited(path: RelPath, limit: number): Promise<DirectoryBatch> {
    const target = assertInsideWorkspace(path);
    this.requireDirectory(target);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1_000) throw new StorageError("目录搜索上限必须在 1–1000 之间");
    const entries: DirEntry[] = [];
    let truncated = false;
    const add = (entry: DirEntry): boolean => {
      if (entries.length === limit) { truncated = true; return false; }
      entries.push(entry); return true;
    };
    for (const path of this.directories) {
      if (!path || dirnameOf(path) !== target) continue;
      if (!add({ name: basenameOf(path), path, kind: "directory" })) break;
    }
    if (!truncated) for (const [path, file] of this.files) {
      if (dirnameOf(path) !== target) continue;
      if (!add({ name: basenameOf(path), path, kind: "file", size: new TextEncoder().encode(file.text).length, mtimeMs: file.mtimeMs })) break;
    }
    entries.sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "directory" ? -1 : 1);
    return { entries, truncated };
  }

  async readFileLimited(path: RelPath, maxBytes: number): Promise<FileContent> {
    if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > 1_048_576) throw new StorageError("搜索文件上限必须在 1–1048576 字节之间");
    const file = await this.readFile(path);
    if (new TextEncoder().encode(file.text).length > maxBytes) throw new StorageError("文件超过搜索大小上限");
    return file;
  }

  async writeFile(
    path: RelPath,
    text: string,
    options: WriteOptions = {},
  ): Promise<{ mtimeMs: number }> {
    const target = assertInsideWorkspace(path);
    if (this.directories.has(target)) throw new WrongKindError(target, "file");

    const existing = this.files.get(target);
    // 与真实文件系统一致：父目录不存在则失败（新建与覆盖都要满足）
    this.requireDirectory(dirnameOf(target));

    if (options.expectedMtimeMs !== undefined) {
      if (!existing) throw new NotFoundError(target);
      if (existing.mtimeMs !== options.expectedMtimeMs) throw new ConflictError(target);
    }

    const eol = options.eol ?? existing?.eol ?? detectEol(text);
    const mtimeMs = this.tick();
    this.files.set(target, {
      text: toLf(text),
      eol,
      encoding: options.encoding ?? existing?.encoding ?? "utf-8",
      mtimeMs,
    });

    this.emit(target, existing ? "modified" : "created");
    return { mtimeMs };
  }

  async createFile(path: RelPath, text = ""): Promise<void> {
    const target = assertInsideWorkspace(path);
    if (target === "") throw new StorageError("不能把工作区根目录创建为文件");
    if (this.files.has(target) || this.directories.has(target)) {
      throw new AlreadyExistsError(target);
    }
    this.requireDirectory(dirnameOf(target));

    this.files.set(target, {
      text: toLf(text),
      eol: detectEol(text),
      encoding: "utf-8",
      mtimeMs: this.tick(),
    });
    this.emit(target, "created");
  }

  async createDirectory(path: RelPath): Promise<void> {
    const target = assertInsideWorkspace(path);
    if (this.files.has(target)) throw new AlreadyExistsError(target);
    // 幂等：目录已存在时不做任何事，也不派发事件
    if (this.directories.has(target)) return;
    this.ensureDirectoryChain(target);
    // 只为请求的路径派发事件；中间层级由实现内部补齐
    this.emit(target, "created");
  }

  async rename(from: RelPath, to: RelPath): Promise<void> {
    const source = assertInsideWorkspace(from);
    const target = assertInsideWorkspace(to);
    if (source === "") throw new StorageError("不能重命名工作区根目录");
    if (target === "") throw new StorageError("不能把内容移动到工作区根目录");

    const isFile = this.files.has(source);
    const isDirectory = this.directories.has(source) && source !== "";
    if (!isFile && !isDirectory) throw new NotFoundError(source);

    if (this.files.has(target) || (this.directories.has(target) && target !== "")) {
      throw new AlreadyExistsError(target);
    }
    this.requireDirectory(dirnameOf(target));

    if (isFile) {
      const file = this.files.get(source)!;
      this.files.delete(source);
      this.files.set(target, { ...file, mtimeMs: this.tick() });
      this.emit(source, "deleted");
      this.emit(target, "created");
      return;
    }

    // 目录：搬运整棵子树
    const movedFiles: Array<[RelPath, MemoryFile]> = [];
    for (const [filePath, file] of this.files) {
      if (!isUnderPath(filePath, source)) continue;
      const suffix = filePath.slice(source.length);
      this.files.delete(filePath);
      movedFiles.push([target + suffix, file]);
    }
    for (const [filePath, file] of movedFiles) {
      this.files.set(filePath, file);
    }

    const movedDirs: RelPath[] = [];
    for (const dirPath of this.directories) {
      if (dirPath === "" || !isUnderPath(dirPath, source)) continue;
      movedDirs.push(dirPath);
    }
    for (const dirPath of movedDirs) {
      const suffix = dirPath.slice(source.length);
      this.directories.delete(dirPath);
      this.directories.add(target + suffix);
    }

    this.emit(source, "deleted");
    this.emit(target, "created");
  }

  async remove(path: RelPath): Promise<void> {
    const target = assertInsideWorkspace(path);
    if (target === "") throw new StorageError("不能删除工作区根目录");

    if (this.files.has(target)) {
      this.files.delete(target);
      this.emit(target, "deleted");
      return;
    }

    if (this.directories.has(target)) {
      for (const filePath of [...this.files.keys()]) {
        if (isUnderPath(filePath, target)) this.files.delete(filePath);
      }
      for (const dirPath of [...this.directories]) {
        if (dirPath !== "" && isUnderPath(dirPath, target)) this.directories.delete(dirPath);
      }
      this.emit(target, "deleted");
      return;
    }

    throw new NotFoundError(target);
  }

  async watch(path: RelPath, onChange: (change: FileChange) => void): Promise<Unwatch> {
    const target = assertInsideWorkspace(path);
    const watcher: MemoryWatcher = { path: target, onChange };
    this.watchers.add(watcher);
    return () => {
      this.watchers.delete(watcher);
    };
  }

  resolveAssetUrl(path: RelPath): string | null {
    // 两个契约点：
    // 1. 资源表里没有就返回 null——界面会退化成"加载失败占位"，而不是请求一个必然 404 的地址；
    // 2. 越界路径同样返回 null 而不是抛错——两个实现（内存/Tauri）行为一致，
    //    调用方（App 的解析器）就不必各写一份 try/catch。
    try {
      return this.assets.get(assertInsideWorkspace(path)) ?? null;
    } catch {
      return null;
    }
  }

  async exists(path: RelPath): Promise<boolean> {
    const target = assertInsideWorkspace(path);
    return this.files.has(target) || this.directories.has(target);
  }
}
