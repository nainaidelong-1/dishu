/**
 * 路径工具（纯函数，无副作用）
 *
 * 这是**安全边界的第一道闸**：所有来自界面的路径都必须先过 assertInsideWorkspace，
 * 否则写操作可能落到工作区之外（NFR-03）。
 */

import { OutsideWorkspaceError, type RelPath } from "./types";

/** 是否为绝对路径（含 Windows 盘符、UNC、POSIX 根） */
export function isAbsolutePath(input: string): boolean {
  if (input === "") return false;
  const unified = input.replace(/\\/g, "/");
  if (unified.startsWith("/")) return true; // POSIX 根或 UNC（\\server -> //server）
  return /^[a-zA-Z]:/.test(input); // Windows 盘符，如 C: 或 C:\foo
}

/**
 * 规范化工作区相对路径：
 * - 统一分隔符为正斜杠
 * - 去掉空段与 `.`
 * - 解析 `..`；若已到达根部还想上溯，抛 OutsideWorkspaceError
 *
 * 注意 `...` 不是上级引用，只当普通名字处理。
 */
export function normalizeRelPath(input: string): RelPath {
  const unified = input.replace(/\\/g, "/");
  const segments: string[] = [];

  for (const segment of unified.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) {
        throw new OutsideWorkspaceError(input);
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return segments.join("/");
}

/**
 * 断言路径位于工作区内，返回规范化后的相对路径。
 * 绝对路径一律拒绝——本地层的根由 openWorkspace 决定，界面不应传入绝对路径。
 */
export function assertInsideWorkspace(input: string): RelPath {
  if (isAbsolutePath(input)) {
    throw new OutsideWorkspaceError(input);
  }
  return normalizeRelPath(input);
}

/** 拼接相对路径（各段都会先规范化） */
export function joinRelPath(...parts: string[]): RelPath {
  const merged = parts.filter((p) => p !== "").join("/");
  return normalizeRelPath(merged);
}

/** 取父目录路径；根目录的父目录仍是根目录 */
export function dirnameOf(path: RelPath): RelPath {
  const normalized = normalizeRelPath(path);
  const index = normalized.lastIndexOf("/");
  return index === -1 ? "" : normalized.slice(0, index);
}

/** 取路径最后一段名字 */
export function basenameOf(path: RelPath): string {
  const normalized = normalizeRelPath(path);
  const index = normalized.lastIndexOf("/");
  return index === -1 ? normalized : normalized.slice(index + 1);
}

/** 是否位于某个目录之下（含该目录自身） */
export function isUnderPath(path: RelPath, ancestor: RelPath): boolean {
  const p = normalizeRelPath(path);
  const a = normalizeRelPath(ancestor);
  if (a === "") return true;
  return p === a || p.startsWith(a + "/");
}

/** 扩展名（小写，含点）；无扩展名返回空串 */
export function extensionOf(path: RelPath): string {
  const name = basenameOf(path);
  const index = name.lastIndexOf(".");
  if (index <= 0) return "";
  return name.slice(index).toLowerCase();
}

/**
 * 是否为 Markdown 文档（R-03：P0 默认只认 .md）。
 * 扩展名清单后续要做成可配置项（开放问题 #2），因此集中在这里判断。
 */
export function isMarkdownPath(path: RelPath, extensions: string[] = [".md"]): boolean {
  return extensions.includes(extensionOf(path));
}
