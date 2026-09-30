/**
 * StorageProvider 契约层
 *
 * 设计要点（对应需求文档 NFR-09 / NFR-03）：
 * - 前端只依赖本接口，不直接调 Tauri command，因此可以在单元测试里替换为内存实现（NFR-08）。
 * - 所有路径一律是**工作区相对路径**（RelPath，正斜杠分隔、无前导斜杠）。
 *   绝对路径与 `..` 逃逸必须被拒绝，这是 NFR-03「写操作严格限定在工作区内」的落点。
 *
 * Rust 侧实现见 `src-tauri/src/storage/`。两侧的字段名、枚举取值与错误分类由契约测试盯住
 * （`src-tauri/src/storage/mod.rs` 里的 `contract_tests`），改任一侧都必须同步另一侧。
 */

/** 工作区内的相对路径。正斜杠分隔，无前导 `/`，无 `./` 前缀。根目录表示为空字符串 `""`。 */
export type RelPath = string;

/** 行尾风格 */
export type Eol = "lf" | "crlf";

/** 可在当前文档中选择的目标编码（R-14）。 */
export const TEXT_ENCODING_OPTIONS = [
  { value: "utf-8", label: "UTF-8" },
  { value: "utf-8-bom", label: "UTF-8 BOM" },
  { value: "utf-16le", label: "UTF-16 LE" },
  { value: "utf-16be", label: "UTF-16 BE" },
  { value: "gbk", label: "GBK" },
] as const;

export type TextEncoding = (typeof TEXT_ENCODING_OPTIONS)[number]["value"];

export interface DirEntry {
  name: string;
  /** 相对工作区根的路径 */
  path: RelPath;
  kind: "file" | "directory";
  /** 文件大小（字节）。目录为 undefined。 */
  size?: number;
  /** 最后修改时间（毫秒时间戳）。目录可能为 undefined。 */
  mtimeMs?: number;
}

export interface FileContent {
  path: RelPath;
  /** 文本内容（已统一为 LF，行尾风格记录在 eol 字段） */
  text: string;
  /** 原文件的行尾风格（R-14：不擅自改动） */
  eol: Eol;
  /** 探测到的编码名，例如 "utf-8"。非 UTF-8 时由实现给出具体值并需提示用户（R-14） */
  encoding: string;
  mtimeMs: number;
}

/** Search-only bounded listing. Tree browsing continues to use listDirectory. */
export interface DirectoryBatch { entries: DirEntry[]; truncated: boolean }

export interface WriteOptions {
  /** 写回时使用的行尾风格；缺省沿用读取时的风格 */
  eol?: Eol;
  /**
   * 写回时使用的编码；缺省沿用读取时的编码。
   * 传值是为了让 GBK 等非 UTF-8 文件在编辑后仍以原编码落盘，而不是被悄悄转成 UTF-8。
   * 内容无法用该编码表示时，后端会明确报错而不是替换成问号（R-14）。
   */
  encoding?: string;
  /**
   * 冲突检测（R-12）：调用方持有的、读取时看到的 mtime。
   * 若与磁盘现状不一致，实现必须抛 ConflictError，而不是静默覆盖。
   */
  expectedMtimeMs?: number;
}

export type FileChangeKind = "created" | "modified" | "deleted";

export interface FileChange {
  root: string;
  path: RelPath;
  kind: FileChangeKind;
}

/** 取消订阅函数 */
export type Unwatch = () => void;

export interface WorkspaceInfo {
  /** 工作区根路径（实现相关：本地实现为绝对路径，内存实现为虚拟名） */
  root: string;
  /** 用于界面展示的名称 */
  name: string;
}

/** 拖入或从命令行传入的路径解析结果（R-33 / R-34）。 */
export interface ExternalPathTarget {
  /** 要作为工作区打开的绝对路径 */
  root: string;
  /** 文件在工作区内的相对路径；目录目标为 null */
  filePath: RelPath | null;
}

export interface StorageProvider {
  /** 打开 / 恢复工作区 */
  openWorkspace(root: string): Promise<WorkspaceInfo>;

  /** 从程序已加载的根目录中移除；只停止监听与注销，不修改磁盘内容。 */
  closeWorkspace(): Promise<void>;

  /** 列出某目录的直接子项（不递归） */
  listDirectory(path: RelPath): Promise<DirEntry[]>;

  listDirectoryLimited(path: RelPath, limit: number): Promise<DirectoryBatch>;

  /** Enforce the read limit before allocating/decode, including file growth races. */
  readFileLimited(path: RelPath, maxBytes: number): Promise<FileContent>;

  /** 读取文本文件 */
  readFile(path: RelPath): Promise<FileContent>;

  /**
   * 写入文本文件。
   * 本地实现应采用「写临时文件 + 原子替换」，避免中断产生半截文件（风险 #2）。
   */
  writeFile(
    path: RelPath,
    text: string,
    options?: WriteOptions,
  ): Promise<{ mtimeMs: number }>;

  /** 新建空文件（若已存在则抛 AlreadyExistsError） */
  createFile(path: RelPath, text?: string): Promise<void>;

  /** 新建目录（含必要的上级目录） */
  createDirectory(path: RelPath): Promise<void>;

  /** 重命名 / 移动。目标已存在时抛 AlreadyExistsError。 */
  rename(from: RelPath, to: RelPath): Promise<void>;

  /** 删除文件或整个目录。本地实现应走系统回收站（R-06）。 */
  remove(path: RelPath): Promise<void>;

  /** 监听路径（含其子项）的变化，返回取消订阅函数 */
  watch(path: RelPath, onChange: (change: FileChange) => void): Promise<Unwatch>;

  /** 路径是否存在 */
  exists(path: RelPath): Promise<boolean>;

  /**
   * 把工作区内的图片解析成**可直接放进 `<img src>` 的 URL**（R-18）。
   *
   * 必须是同步的：渲染管线是同步函数，拿不到 await 的机会；
   * 而"能不能取到"要么是已知的（内存替身的固定资源），要么由后端协议在浏览器侧异步完成
   * （Tauri 形态返回自定义协议 URL，真正读盘发生在 WebView 请求它的时候）。
   *
   * 返回 `null` 表示这个路径拿不到资源——比如文件不存在、或不是图片。
   * 此时渲染结果保留原始 src，浏览器会加载失败，由界面统一显示占位（R-18）。
   */
  resolveAssetUrl(path: RelPath): string | null;
}

/**
 * 存储层错误的共同基类，便于上层统一处理（R-32）。
 *
 * 各子类都支持可选传入 `message` 覆盖默认文案。跨进程调用（Tauri）时后端给的说明更精确
 * ——例如"期望 directory"、具体的 IO 原因——直接采用比在本地再拼一套更好。
 */
export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends StorageError {
  constructor(
    public readonly path: string,
    message?: string,
  ) {
    super(message ?? `路径不存在：${path}`);
  }
}

export class AlreadyExistsError extends StorageError {
  constructor(
    public readonly path: string,
    message?: string,
  ) {
    super(message ?? `路径已存在：${path}`);
  }
}

/** 外部改动冲突（R-12）：磁盘上的内容在读取之后被其他程序改过 */
export class ConflictError extends StorageError {
  constructor(
    public readonly path: string,
    message?: string,
  ) {
    super(message ?? `文件已被外部修改，未覆盖：${path}`);
  }
}

/** 路径逃逸：绝对路径或 `..` 试图越出工作区（NFR-03） */
export class OutsideWorkspaceError extends StorageError {
  constructor(
    public readonly input: string,
    message?: string,
  ) {
    super(message ?? `路径超出工作区范围，已拒绝：${input}`);
  }
}

/** 路径是目录，但操作要求文件；或反之 */
export class WrongKindError extends StorageError {
  constructor(
    public readonly path: string,
    public readonly expected: "file" | "directory",
    message?: string,
  ) {
    super(message ?? `路径类型不符（期望 ${expected}）：${path}`);
  }
}
