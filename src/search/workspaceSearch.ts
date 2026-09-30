import { assertInsideWorkspace, basenameOf, extensionOf } from "../storage/paths";
import type { StorageProvider, WorkspaceInfo } from "../storage/types";
import { documentId } from "../workspace/documentTabs";
import type { SourceRange } from "../markdown/sourceRanges";

export interface SearchBuffer { workspaceRoot: string; path: string; text: string }
export interface SearchHit extends SourceRange {
  root: string; path: string; label: string; line: number; column: number;
  snippet: string; snippetFrom: number; snippetTo: number; matchText: string; draft: boolean;
}
export interface SearchLimits { files: number; directories: number; entries: number; perDirectory: number; fileBytes: number; totalBytes: number; hits: number }
export const SEARCH_LIMITS: SearchLimits = { files: 10_000, directories: 2_000, entries: 20_000, perDirectory: 1_000, fileBytes: 1_048_576, totalBytes: 67_108_864, hits: 1_000 };
const IGNORED_DIRECTORIES = new Set([".git", "node_modules", "target", "dist", "build", ".cache"]);
const TEXT_EXTENSIONS = new Set("md markdown mdown mkd txt text log csv tsv json jsonc yaml yml toml xml html htm css scss sass less js jsx ts tsx mjs cjs py rs c h cpp hpp cs java kt go rb sh bash ps1 bat cmd ini conf cfg sql tex bib rst adoc vue svelte r m cmake properties env gitignore gitattributes editorconfig".split(" ").map(x => `.${x}`));
const TEXT_NAMES = new Set(["readme", "license", "licence", "dockerfile", "makefile", ".env", ".gitignore", ".gitattributes", ".editorconfig"]);
export function isSearchablePath(path: string): boolean {
  const name = basenameOf(path).toLowerCase();
  return TEXT_NAMES.has(name) || TEXT_EXTENSIONS.has(extensionOf(path)) || !name.includes(".");
}
export interface SearchReport {
  hits: SearchHit[]; files: number; bytes: number; skipped: number;
  skippedExamples: string[]; limits: string[]; cancelled: boolean;
}
export function emptySearchReport(): SearchReport { return { hits: [], files: 0, bytes: 0, skipped: 0, skippedExamples: [], limits: [], cancelled: false }; }
function matcher(query: string, caseSensitive: boolean): RegExp {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), caseSensitive ? "gu" : "giu");
}
/** Literal Unicode matching retains native UTF-16 offsets used by CodeMirror. */
export function searchText(text: string, query: string, caseSensitive = false, maxHits = SEARCH_LIMITS.hits): Array<SourceRange & { line: number; column: number }> {
  if (!query || query.length > 256 || maxHits < 1) return [];
  const matches: Array<SourceRange & { line: number; column: number }> = [];
  let line = 1, lineStart = 0, scanned = 0;
  for (const match of text.matchAll(matcher(query, caseSensitive))) {
    const from = match.index;
    for (let i = scanned; i < from; i++) if (text[i] === "\n") { line++; lineStart = i + 1; }
    scanned = from;
    matches.push({ from, to: from + match[0].length, line, column: from - lineStart + 1 });
    if (matches.length >= maxHits) break;
  }
  return matches;
}
export function relocateSearchHit(text: string, hit: SearchHit, query: string, caseSensitive: boolean): SourceRange | null {
  const matches = searchText(text, query, caseSensitive);
  if (!matches.length) return null;
  return matches.reduce((closest, next) => Math.abs(next.from - hit.from) < Math.abs(closest.from - hit.from) ? next : closest);
}
function binaryText(text: string): boolean {
  if (text.includes("\0")) return true;
  const sample = text.slice(0, 8_192);
  let controls = 0;
  for (const c of sample) if (c.charCodeAt(0) < 32 && !"\n\r\t\f".includes(c)) controls++;
  return controls > Math.max(1, sample.length * 0.01);
}
export async function searchWorkspace({ roots, providerFor, buffers = [], query, caseSensitive = false, signal, limits: overrides = {}, onProgress }: {
  roots: WorkspaceInfo[]; providerFor(root: string): StorageProvider | null; buffers?: SearchBuffer[];
  query: string; caseSensitive?: boolean; signal?: AbortSignal; limits?: Partial<SearchLimits>; onProgress?(report: SearchReport): void;
}): Promise<SearchReport> {
  const report = emptySearchReport();
  if (!query) return report;
  if (query.length > 256) throw new Error("搜索词最多 256 个字符");
  const bounds = { ...SEARCH_LIMITS };
  for (const key of Object.keys(bounds) as Array<keyof SearchLimits>) {
    const value = overrides[key];
    if (value !== undefined && Number.isInteger(value) && value > 0) bounds[key] = Math.min(bounds[key], value);
  }
  const seen = new Set<string>();
  const seenDirectories = new Set<string>();
  const bufferMap = new Map(buffers.map(buffer => [documentId(buffer.workspaceRoot, buffer.path), buffer]));
  let entries = 0;
  const cancelled = (): boolean => { if (signal?.aborted) report.cancelled = true; return report.cancelled; };
  const limit = (message: string): void => { if (!report.limits.includes(message)) report.limits.push(message); };
  const skip = (path: string, reason: string): void => {
    report.skipped++;
    if (report.skippedExamples.length < 12) report.skippedExamples.push(`${path} · ${reason}`);
  };
  const stopped = (): boolean => {
    if (cancelled()) return true;
    if (report.files >= bounds.files) { limit(`达到 ${bounds.files} 个文件上限`); return true; }
    if (report.bytes >= bounds.totalBytes) { limit("达到总读取大小上限"); return true; }
    if (report.hits.length >= bounds.hits) { limit(`达到 ${bounds.hits} 条结果上限`); return true; }
    return false;
  };
  const consume = (root: WorkspaceInfo, path: string, text: string, draft: boolean, bytes: number): void => {
    report.files++;
    report.bytes += bytes;
    if (binaryText(text)) { skip(`${root.name}/${path}`, "二进制内容"); return; }
    for (const range of searchText(text, query, caseSensitive, bounds.hits - report.hits.length)) {
      const lineStart = range.from === 0 ? 0 : text.lastIndexOf("\n", range.from - 1) + 1;
      const newline = text.indexOf("\n", range.to);
      const start = Math.max(lineStart, range.from - 60);
      const end = Math.min(newline < 0 ? text.length : newline, range.to + 80);
      report.hits.push({ ...range, root: root.root, path, label: `${root.name}/${path}`, snippet: text.slice(start, end).replace(/\n/g, "↵"), snippetFrom: range.from - start, snippetTo: range.to - start, matchText: text.slice(range.from, range.to), draft });
    }
    if (report.files % 20 === 0) onProgress?.({ ...report, hits: [...report.hits] });
  };
  // Search buffers first, including drafts whose disk file was deleted meanwhile.
  for (const root of roots) for (const buffer of buffers) {
    if (documentId(root.root, "") !== documentId(buffer.workspaceRoot, "")) continue;
    if (stopped()) return report;
    const id = documentId(root.root, buffer.path);
    if (seen.has(id)) continue;
    seen.add(id);
    if (!isSearchablePath(buffer.path) || buffer.path.split("/").some(x => IGNORED_DIRECTORIES.has(x.toLowerCase()))) { skip(`${root.name}/${buffer.path}`, "非搜索范围"); continue; }
    const bytes = new TextEncoder().encode(buffer.text).length;
    if (bytes > bounds.fileBytes || bytes > bounds.totalBytes - report.bytes) {
      if (bytes <= bounds.fileBytes) limit("总读取预算不足，部分文件未搜索");
      skip(`${root.name}/${buffer.path}`, "超过读取大小上限"); continue;
    }
    consume(root, buffer.path, buffer.text, true, bytes);
    if (report.files % 20 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  for (const root of roots) {
    if (stopped()) break;
    const provider = providerFor(root.root);
    if (!provider) { skip(root.name, "目录已卸载"); continue; }
    const queue = [""];
    let cursor = 0;
    while (cursor < queue.length && !stopped()) {
      if (seenDirectories.size >= bounds.directories || entries >= bounds.entries) { limit("达到目录/条目遍历上限"); break; }
      const path = queue[cursor++];
      const id = documentId(root.root, path);
      if (seenDirectories.has(id)) continue;
      seenDirectories.add(id);
      try {
        const batch = await provider.listDirectoryLimited(path, Math.min(bounds.perDirectory, bounds.entries - entries));
        if (cancelled()) break;
        if (batch.truncated) limit(`${root.name}/${path || "（根目录）"}：超过单目录 ${bounds.perDirectory} 项上限`);
        for (const entry of batch.entries) {
          if (stopped()) break;
          if (++entries > bounds.entries) { limit("达到条目遍历上限"); break; }
          const safePath = assertInsideWorkspace(entry.path);
          if (entry.kind === "directory") {
            if (IGNORED_DIRECTORIES.has(entry.name.toLowerCase())) skip(`${root.name}/${safePath}`, "跳过生成/VCS目录");
            else if (queue.length < bounds.directories) queue.push(safePath);
            else limit("达到目录遍历上限");
            continue;
          }
          const fileId = documentId(root.root, safePath);
          if (seen.has(fileId) || bufferMap.has(fileId)) continue;
          seen.add(fileId);
          if (!isSearchablePath(safePath)) { skip(`${root.name}/${safePath}`, "非文本文件"); continue; }
          const maxBytes = Math.min(bounds.fileBytes, bounds.totalBytes - report.bytes - 1);
          if (maxBytes < 1) { limit("达到总读取大小上限"); break; }
          if ((entry.size ?? 0) > maxBytes) {
            if ((entry.size ?? 0) <= bounds.fileBytes) limit("总读取预算不足，部分文件未搜索");
            skip(`${root.name}/${safePath}`, "超过读取大小上限"); continue;
          }
          // Reserve the native read plus its one-byte oversize probe before I/O.
          // Enforce the listed size as well, so growing/failed files cannot evade the total budget.
          const readLimit = Math.min(maxBytes, Math.max(1, entry.size ?? maxBytes));
          report.bytes += readLimit + 1;
          try {
            const file = await provider.readFileLimited(safePath, readLimit);
            if (cancelled()) break;
            // GBK/UTF-16 may expand when encoded as UTF-8. The provider enforces
            // raw bytes; their reservation above must not be tested against a different encoding.
            consume(root, safePath, file.text, false, 0);
          } catch { if (!cancelled()) skip(`${root.name}/${safePath}`, "无法读取"); }
        }
      } catch { if (!cancelled()) skip(`${root.name}/${path}`, "无法列出目录"); }
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  stopped();
  return report;
}
