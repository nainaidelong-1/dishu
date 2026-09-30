import { useEffect, useMemo, useRef, useState } from "react";
import type { StorageProvider, WorkspaceInfo } from "../storage/types";
import { basenameOf, isMarkdownPath } from "../storage/paths";
import { Icon } from "./Icon";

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
  const results = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    const active = results.current?.children.item(selected) as HTMLElement | null;
    active?.scrollIntoView?.({ block: "nearest" });
  }, [selected, matches]);
  return <div className="quick-backdrop" onClick={onClose}>
    <section className="quick-open" role="dialog" aria-modal="true" aria-label="快速打开文件" onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === "Escape") { e.preventDefault(); onClose(); }
        if (e.key === "Tab") { e.preventDefault(); input.current?.focus(); }
        if (e.key === "ArrowDown") { e.preventDefault(); setSelected(n => Math.max(0, Math.min(n + 1, Math.min(matches.length, 100) - 1))); }
        if (e.key === "ArrowUp") { e.preventDefault(); setSelected(n => Math.max(n - 1, 0)); }
        if (e.key === "Enter" && matches[selected]) { e.preventDefault(); onOpen(matches[selected]); }
      }}>
      <div className="quick-search-row"><Icon name="search" size={21} />
        <input ref={input} aria-label="搜索文件名" value={query} onChange={e => { setQuery(e.target.value); setSelected(0); }} placeholder="搜索文件名…" />
        <kbd aria-hidden="true">Esc</kbd>
      </div>
      <p className="quick-results-meta" role="status">{message || `工作区文件 · ${matches.length} 个文件`}</p>
      <div className="quick-results" ref={results}>{matches.slice(0, 100).map((file, index) => <button type="button" key={`${file.root}/${file.path}`}
        className={index === selected ? "is-active" : ""} aria-label={file.label} aria-current={index === selected ? "true" : undefined}
        onPointerMove={event => { if (event.pointerType === "mouse" && event.buttons === 0) setSelected(index); }} onClick={() => onOpen(file)}>
        <span className="quick-file-symbol" aria-hidden="true"><Icon name="document" size={17} /></span>
        <span className="quick-file-copy"><span className="quick-file-name">{basenameOf(file.path)}</span>
          <span className="quick-file-location">{file.label.slice(0, file.label.lastIndexOf("/"))}</span></span>
        {index === selected ? <Icon name="enter" size={15} className="quick-result-enter" /> : null}
      </button>)}</div>
      {!message && matches.length === 0 ? <div className="quick-empty" data-testid="quick-empty"><Icon name="search" size={26} /><p>没有找到匹配的文件</p><span>换一个关键词试试</span></div> : null}
      <footer className="quick-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Esc</kbd> 关闭</span></footer>
    </section>
  </div>;
}
