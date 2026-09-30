import { useEffect, useRef, useState } from "react";
import type { StorageProvider, WorkspaceInfo } from "../storage/types";
import { emptySearchReport, searchWorkspace, type SearchBuffer, type SearchHit, type SearchReport } from "../search/workspaceSearch";
import { Icon } from "./Icon";

export function WorkspaceSearch({ roots, providerFor, buffers, onOpen, onClose }: {
  roots: WorkspaceInfo[]; providerFor(root: string): StorageProvider | null; buffers: SearchBuffer[];
  onOpen(hit: SearchHit, query: string, caseSensitive: boolean): void; onClose(): void;
}) {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [report, setReport] = useState<SearchReport>(emptySearchReport);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const section = useRef<HTMLElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const source = useRef({ roots, providerFor, buffers });
  source.current = { roots, providerFor, buffers };
  const rootsKey = roots.map(x => x.root).join("\0");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => { controller.current?.abort(); previous?.focus(); };
  }, []);
  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    let active = true;
    setSelected(0); setError(""); setReport(emptySearchReport()); setBusy(Boolean(query));
    const timer = window.setTimeout(() => {
      if (!query) return;
      void searchWorkspace({ ...source.current, query, caseSensitive, signal: request.signal,
        onProgress: next => { if (active) setReport(next); },
      }).then(next => { if (active) { setReport(next); setBusy(false); } })
        .catch(reason => { if (active) { setError(String(reason)); setBusy(false); } });
    }, 180);
    return () => { active = false; request.abort(); window.clearTimeout(timer); };
  }, [query, caseSensitive, rootsKey]);
  useEffect(() => { (results.current?.children.item(selected) as HTMLElement | null)?.scrollIntoView?.({ block: "nearest" }); }, [selected, report.hits.length]);
  const open = (hit: SearchHit): void => onOpen(hit, query, caseSensitive);
  const status = error || (!query ? `检索 ${roots.length} 个文件夹 · 包含未保存文档` : `${busy ? "正在搜索 · " : report.cancelled ? "已停止 · " : ""}${report.hits.length} 处匹配 · 已搜索 ${report.files} 个文件`);
  return <div className="quick-backdrop" onClick={onClose}>
    <section ref={section} className="quick-open workspace-search" role="dialog" aria-modal="true" aria-label="全文搜索" onClick={e => e.stopPropagation()} onKeyDown={e => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && report.hits.length) {
        e.preventDefault(); setSelected(n => Math.max(0, Math.min(report.hits.length - 1, n + (e.key === "ArrowDown" ? 1 : -1))));
      }
      if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && report.hits[selected]) { e.preventDefault(); open(report.hits[selected]); }
      if (e.key === "Tab") {
        const controls = Array.from(section.current?.querySelectorAll<HTMLElement>("*") ?? [])
          .filter(element => ["INPUT", "BUTTON", "SUMMARY"].includes(element.tagName) && element.tabIndex >= 0 && !element.hasAttribute("disabled"));
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }}>
      <div className="quick-search-row"><Icon name="text-search" size={21} />
        <input ref={input} aria-label="搜索正文" placeholder="搜索正文，按原文匹配…" maxLength={256} value={query} onChange={e => setQuery(e.target.value)} />
        <button type="button" className="tree-action" aria-label="关闭全文搜索" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="workspace-search-options"><label><input type="checkbox" checked={caseSensitive} onChange={e => setCaseSensitive(e.target.checked)} />区分大小写</label>
        <span>全文搜索</span>{busy ? <button type="button" className="btn" onClick={() => controller.current?.abort()}>停止搜索</button> : null}</div>
      <p className="quick-results-meta" role="status">{status}</p>
      {report.limits.length ? <div className="search-limits" role="note"><strong>结果未覆盖全部文件</strong>{report.limits.map(text => <span key={text}>{text}</span>)}</div> : null}
      <div className="quick-results" ref={results}>{report.hits.map((hit, index) => <button type="button" key={`${hit.root}\0${hit.path}\0${hit.from}`} tabIndex={-1}
        aria-label={`${hit.label} 第 ${hit.line} 行 第 ${hit.column} 列`} aria-current={index === selected ? "true" : undefined} className={index === selected ? "is-active search-hit" : "search-hit"}
        onPointerMove={e => { if (e.pointerType === "mouse" && e.buttons === 0) setSelected(index); }} onClick={() => open(hit)}>
        <span className="search-hit-heading"><Icon name="document" size={15} /><span>{hit.label}</span><small>第 {hit.line} 行{hit.draft ? " · 编辑中" : ""}</small></span>
        <span className="search-snippet">{hit.snippet.slice(0, hit.snippetFrom)}<mark>{hit.snippet.slice(hit.snippetFrom, hit.snippetTo)}</mark>{hit.snippet.slice(hit.snippetTo)}</span>
      </button>)}</div>
      {!busy && query && !error && !report.hits.length ? <div className="quick-empty"><Icon name="text-search" size={26} /><p>没有找到匹配的内容</p><span>换个关键词，或关闭区分大小写</span></div> : null}
      {report.skipped ? <details className="search-skipped"><summary>已跳过 {report.skipped} 个文件或目录</summary>{report.skippedExamples.map((text, i) => <p key={i}>{text}</p>)}</details> : null}
      <footer className="quick-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 定位源码</span><span><kbd>Esc</kbd> 关闭</span></footer>
    </section>
  </div>;
}
