import { useEffect, useMemo, useRef, useState } from "react";
import { createGitRuntime, gitEntryLabel, type GitDiff, type GitStatus } from "../runtime/git";
import { Icon } from "./Icon";
import "./platformFeatures.css";

export interface GitChangesProps {
  kind: "tauri" | "browser";
  roots: Array<{ root: string; name: string }>;
  activeRoot?: string | null;
  onOpen?(root: string, path: string): void;
  onClose?(): void;
}
export function GitChanges({ kind, roots, activeRoot, onOpen, onClose }: GitChangesProps) {
  const runtime = useMemo(() => createGitRuntime(kind), [kind]);
  const [root, setRoot] = useState(activeRoot ?? roots[0]?.root ?? "");
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [diff, setDiff] = useState<GitDiff | null>(null);
  const [path, setPath] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [diffLoading, setDiffLoading] = useState(false);
  const [error, setError] = useState("");
  const [diffError, setDiffError] = useState("");
  const requestRef = useRef(0);
  const rootsKey = roots.map(item => item.root).join("\0");
  useEffect(() => {
    if (activeRoot && roots.some(item => item.root === activeRoot)) setRoot(activeRoot);
    else if (!roots.some(item => item.root === root)) setRoot(roots[0]?.root ?? "");
  }, [activeRoot, rootsKey]); // Roots may be rebuilt by the workspace on every render.
  useEffect(() => {
    let active = true; ++requestRef.current;
    setStatus(null); setDiff(null); setPath(""); setError(""); setDiffError(""); setDiffLoading(false);
    if (!root) { setLoading(false); return; }
    setLoading(true);
    void runtime.status(root).then(value => { if (active) setStatus(value); }, error => { if (active) setError(String(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; ++requestRef.current; };
  }, [root, revision, runtime]);
  async function selectPath(path: string) {
    const request = ++requestRef.current; setPath(path); setDiff(null); setDiffError(""); setDiffLoading(true);
    try { const result = await runtime.diff(root, path); if (request === requestRef.current) setDiff(result); }
    catch (error) { if (request === requestRef.current) setDiffError(String(error)); }
    finally { if (request === requestRef.current) setDiffLoading(false); }
  }
  const selected = status?.entries.find(entry => entry.path === path);
  const lines = diff?.text.split("\n") ?? [];
  return <section className="git-changes" aria-label="Git 改动" data-testid="git-changes">
    <div className="platform-section-heading"><strong>Git 改动</strong><span className="platform-badge">只读</span>{onClose && <button type="button" className="btn btn-ghost platform-close" aria-label="关闭 Git 改动" onClick={onClose}><Icon name="close" size={14} /></button>}</div>
    <div className="git-controls">
      <select aria-label="Git 工作区" value={root} onChange={event => setRoot(event.target.value)} disabled={!roots.length}>{roots.map(item => <option key={item.root} value={item.root}>{item.name}</option>)}</select>
      <button type="button" className="btn" disabled={!root || loading} onClick={() => setRevision(value => value + 1)}>刷新</button>
    </div>
    <p className="git-caption">查看磁盘文件相对于 HEAD 的改动；编辑后请先保存，再刷新。</p>
    {!root && <p className="platform-empty">先加载一个本地文件夹</p>}
    {loading && <p role="status">正在读取 Git 状态…</p>}
    {error && <p role="alert" className="platform-error">{error}</p>}
    {status && !status.available && <p className="platform-empty">{status.reason}</p>}
    {status?.available && <>
      <div className="git-summary"><span title={status.branch}>分支 · {status.branch}</span><strong>{status.entries.length}{status.truncated ? "+" : ""} 个改动</strong></div>
      {status.truncated && <p role="status">改动超过 2000 个，仅显示前 2000 个；可加载更小的文件夹查看。</p>}
      {!status.entries.length ? <p className="platform-empty">工作区干净，没有待查看的改动</p> : <ul className="git-file-list" aria-label="有改动的文件">{status.entries.map(entry => <li key={entry.path}>
        <button type="button" className={`git-file${entry.path === path ? " is-selected" : ""}`} aria-label={`${entry.path} ${gitEntryLabel(entry)}`} aria-pressed={entry.path === path} title={entry.oldPath ? `${entry.oldPath} → ${entry.path}` : entry.path} onClick={() => void selectPath(entry.path)}>
          <span className="git-file-path">{entry.path}</span><span className="git-file-status">{gitEntryLabel(entry)}</span>
        </button>
      </li>)}</ul>}
    </>}
    {path && <div className="git-diff-section"><div className="git-diff-heading"><strong title={path}>{path}</strong>{onOpen && <button className="btn btn-ghost" type="button" disabled={selected?.indexStatus === "D" || selected?.worktreeStatus === "D"} onClick={() => onOpen(root, path)}>打开文件</button>}</div>
      {selected?.oldPath && <p className="git-caption">原路径：{selected.oldPath}</p>}
      {diffLoading && <p role="status">正在读取差异…</p>}
      {diffError && <p role="alert" className="platform-error">{diffError}</p>}
      {diff && <>{(diff.truncated || lines.length > 4000) && <p role="status">内容较大，差异预览已截断。</p>}
        <pre className="git-diff" aria-label="文件差异" tabIndex={0}><code>{lines.slice(0, 4000).map((line, index) => <span key={index} className={line.startsWith("+") && !line.startsWith("+++") ? "git-added" : line.startsWith("-") && !line.startsWith("---") ? "git-removed" : line.startsWith("@@") ? "git-hunk" : ""}>{line}{index < lines.length - 1 ? "\n" : ""}</span>)}</code></pre>
      </>}
    </div>}
  </section>;
}
