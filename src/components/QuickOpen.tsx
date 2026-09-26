import { useEffect, useMemo, useRef, useState } from "react";
import type { StorageProvider, WorkspaceInfo } from "../storage/types";
import { isMarkdownPath } from "../storage/paths";

export interface IndexedFile { root: string; path: string; label: string }
export async function indexFiles(roots: WorkspaceInfo[], providerFor: (root: string) => StorageProvider | null, cancelled: () => boolean = () => false): Promise<IndexedFile[]> {
  const result: IndexedFile[] = [];
  for (const root of roots) {
    const provider = providerFor(root.root);
    if (!provider) continue;
    const queue = [""];
    const seen = new Set<string>();
    while (queue.length && !cancelled()) {
      const path = queue.shift()!;
      if (seen.has(path)) continue;
      seen.add(path);
      for (const entry of await provider.listDirectory(path)) {
        if (entry.kind === "directory") queue.push(entry.path);
        else result.push({ root: root.root, path: entry.path, label: `${root.name}/${entry.path}` });
      }
    }
  }
  return result;
}
export function fuzzyMatch(text: string, query: string): boolean {
  let at = 0;
  const lower = text.toLocaleLowerCase();
  for (const char of query.toLocaleLowerCase().trim()) {
    at = lower.indexOf(char, at);
    if (at < 0) return false;
    at++;
  }
  return true;
}
export function QuickOpen({ roots, providerFor, onlyMarkdown, onOpen, onClose }: {
  roots: WorkspaceInfo[]; providerFor(root: string): StorageProvider | null; onlyMarkdown: boolean;
  onOpen(file: IndexedFile): void; onClose(): void;
}) {
  const [files, setFiles] = useState<IndexedFile[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [message, setMessage] = useState("正在索引文件…");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    let cancelled = false;
    void indexFiles(roots, providerFor, () => cancelled).then(next => {
      if (!cancelled) { setFiles(next); setMessage(""); }
    }).catch(error => { if (!cancelled) setMessage(`读取文件列表失败：${String(error)}`); });
    return () => { cancelled = true; previous?.focus(); };
  }, []);
  const matches = useMemo(() => files.filter(file => (!onlyMarkdown || isMarkdownPath(file.path)) && fuzzyMatch(file.path, query)), [files, query, onlyMarkdown]);
  return <div className="quick-backdrop" onClick={onClose}>
    <section className="quick-open" role="dialog" aria-modal="true" aria-label="快速打开文件" onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === "Escape") { e.preventDefault(); onClose(); }
        if (e.key === "Tab") { e.preventDefault(); input.current?.focus(); }
        if (e.key === "ArrowDown") { e.preventDefault(); setSelected(n => Math.max(0, Math.min(n + 1, Math.min(matches.length, 100) - 1))); }
        if (e.key === "ArrowUp") { e.preventDefault(); setSelected(n => Math.max(n - 1, 0)); }
        if (e.key === "Enter" && matches[selected]) { e.preventDefault(); onOpen(matches[selected]); }
      }}>
      <input ref={input} aria-label="搜索文件名" value={query} onChange={e => { setQuery(e.target.value); setSelected(0); }} placeholder="搜索文件名 · Enter 打开 · Esc 关闭" />
      <p role="status">{message || `${matches.length} 个文件`}</p>
      <div className="quick-results">{matches.slice(0, 100).map((file, index) => <button type="button" key={`${file.root}/${file.path}`} className={index === selected ? "is-active" : ""} onClick={() => onOpen(file)}>{file.label}</button>)}</div>
    </section>
  </div>;
}
