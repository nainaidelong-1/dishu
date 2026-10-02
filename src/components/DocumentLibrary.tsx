import { useState } from "react";
import { readingDocumentId } from "../workspace/readingState";
import { ARCHIVE_LIMITS, type ArchiveState, type DocumentDraft, type DocumentVersion, type RecentDocument } from "../workspace/documentArchive";
import { Icon } from "./Icon";
import "./DocumentLibrary.css";

export interface DocumentLibraryProps {
  state: ArchiveState;
  current?: { root: string; path: string; text: string };
  currentOwner?: string;
  busy?: boolean;
  error?: string | null;
  onOpen(record: RecentDocument): void;
  onRestoreDraft(draft: DocumentDraft): void;
  onDiscardDraft(draft: DocumentDraft): void;
  onDownloadDraft?(draft: DocumentDraft): void;
  onRestoreVersion(version: DocumentVersion): void;
  onClose?(): void;
}
type Section = "drafts" | "recent" | "history";
const titles: Record<Section, string> = { drafts: "草稿恢复", recent: "最近打开", history: "历史版本" };
function basename(path: string): string { return path.replace(/\\/g, "/").split("/").pop() || path; }
function timestamp(value: number): string { return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }); }
const PREVIEW_LIMIT = 100_000;
function SourceComparison({ title, text, compare }: { title: string; text: string; compare: string }) {
  const short = text.length > PREVIEW_LIMIT;
  const previewLines = text.slice(0, PREVIEW_LIMIT).split("\n");
  const lines = previewLines.slice(0, 1000);
  const other = compare.slice(0, PREVIEW_LIMIT).split("\n");
  return <section className="document-library-source" aria-label={title}>
    <h4>{title}</h4>
    <pre tabIndex={0} aria-label={`${title}源码`}>{lines.map((line, index) => <span className={line !== other[index] ? "is-different" : ""} key={index}><i aria-hidden="true">{index + 1}</i>{line || " "}{"\n"}</span>)}</pre>
    {short || previewLines.length > 1000 ? <p>对比仅显示前 1,000 行 / 100,000 字符；恢复包含全部内容。</p> : null}
  </section>;
}

/** All changes are callbacks into the active editor; this panel never writes files. */
export function DocumentLibrary({ state, current, currentOwner, busy = false, error, onOpen, onRestoreDraft, onDiscardDraft,
  onDownloadDraft, onRestoreVersion, onClose }: DocumentLibraryProps) {
  const [section, setSection] = useState<Section>(state.drafts.length ? "drafts" : "recent");
  const [selected, setSelected] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const [expandedDraft, setExpandedDraft] = useState<string | null>(null);
  const currentKey = current ? readingDocumentId(current.root, current.path) : null;
  const versions = currentKey ? state.versions.filter(version => readingDocumentId(version.root, version.path) === currentKey) : [];
  const activeVersion = versions.find(version => version.id === selected) ?? versions[0];
  const recentRow = (record: RecentDocument, closed = false) => <li key={record.id}>
    <button type="button" className="document-library-file" disabled={busy} onClick={() => onOpen(record)}
      aria-label={`${closed ? "恢复关闭标签" : "打开最近文件"}：${record.path}`} title={`${record.root}\n${record.path}`}>
      <Icon name="document" size={17} /><span><strong>{basename(record.path)}</strong><small>{record.path}</small><small>{record.root}</small></span><time>{timestamp(record.updatedAt)}</time>
    </button>
  </li>;
  return <section className="document-library" aria-label="文档资料库" aria-busy={busy}>
    <header className="document-library-heading"><div><strong>文档资料库</strong><span>接续编辑 · 找回内容</span></div>
      {onClose ? <button type="button" className="btn btn-icon" aria-label="关闭文档资料库" onClick={onClose}><Icon name="close" size={16} /></button> : null}</header>
    <nav className="document-library-tabs" aria-label="资料库分类">{(Object.keys(titles) as Section[]).map(item => <button type="button" key={item} aria-current={section === item ? "page" : undefined}
      onClick={() => setSection(item)}>{titles[item]}{item === "drafts" && state.drafts.length ? <span>{state.drafts.length}</span> : null}</button>)}</nav>
    {error ? <p className="document-library-error" role="alert">{error}</p> : null}
    <div className="document-library-scroll">
      {section === "drafts" ? <>
        <p className="document-library-hint">恢复会放入编辑器，确认内容后再保存。其他窗口的原备份仍保留，可确认后手动删除。</p>
        {!state.drafts.length ? <p className="document-library-empty">没有待恢复草稿。编辑中的修改会自动备份到本机。</p> : <ul className="document-library-cards">{state.drafts.map(draft => <li className="document-library-card" key={draft.id}>
          <div className="document-library-card-title"><Icon name="document" size={17} /><strong title={draft.path}>{basename(draft.path)}</strong><time>{timestamp(draft.updatedAt)}</time></div>
          <p className="document-library-location" title={`${draft.root}\n${draft.path}`}>{draft.path}<br />{draft.root}</p>
          <p className="document-library-meta"><span>{draft.owner === currentOwner ? "当前窗口" : "其他窗口或上次会话"}</span><span>{draft.encoding.toUpperCase()} · {draft.text.length.toLocaleString()} 字符</span></p>
          <div className="document-library-actions"><button type="button" className="btn" disabled={busy} onClick={() => onRestoreDraft(draft)} aria-label={`恢复草稿：${draft.path}`}>恢复到编辑器</button>
            <button type="button" className="btn" onClick={() => setExpandedDraft(expandedDraft === draft.id ? null : draft.id)} aria-expanded={expandedDraft === draft.id} aria-label={`查看草稿源码：${draft.path}`}>查看源码</button>
            {onDownloadDraft ? <button type="button" className="btn" disabled={busy} onClick={() => onDownloadDraft(draft)} aria-label={`另存源码（UTF-8）：${draft.path}`}>另存源码（UTF-8）</button> : null}
            <button type="button" className="btn" disabled={busy} onClick={() => setDiscarding(discarding === draft.id ? null : draft.id)} aria-label={`删除草稿备份：${draft.path}`}>删除备份</button></div>
          {discarding === draft.id ? <div className="document-library-confirm"><p>只删除这份本地备份，磁盘文件不变。</p><button type="button" className="btn" disabled={busy} onClick={() => { setDiscarding(null); onDiscardDraft(draft); }}>确认删除此备份</button><button type="button" className="btn" onClick={() => setDiscarding(null)}>取消</button></div> : null}
          {expandedDraft === draft.id ? <SourceComparison title="草稿" text={draft.text} compare={draft.baselineText} /> : null}
        </li>)}</ul>}
      </> : null}
      {section === "recent" ? <>
        <div className="document-library-section-heading"><h3>最近关闭</h3><kbd>Ctrl + Shift + T</kbd></div>
        {state.closed.length ? <ul className="document-library-list">{state.closed.map(record => recentRow(record, true))}</ul> : <p className="document-library-empty">还没有关闭的标签</p>}
        <h3>最近打开</h3>
        {state.recent.length ? <ul className="document-library-list">{state.recent.map(record => recentRow(record))}</ul> : <p className="document-library-empty">打开过的文件会出现在这里</p>}
      </> : null}
      {section === "history" ? <>
        <p className="document-library-hint">保存时保留版本，每份文档最多 {ARCHIVE_LIMITS.versionsPerDocument} 份。恢复后可撤销，保存前不会修改磁盘文件。</p>
        {current ? <p className="document-library-current" title={`${current.root}\n${current.path}`}><Icon name="document" size={15} /><strong>{basename(current.path)}</strong></p> : null}
        {!current ? <p className="document-library-empty">先打开文档，即可查看它的历史版本。</p> : !versions.length ? <p className="document-library-empty">此文档还没有历史版本；下次保存时会记录。</p> : <>
          <ul className="document-library-versions" aria-label="版本列表">{versions.map(version => <li key={version.id}><button type="button" aria-pressed={activeVersion?.id === version.id} onClick={() => setSelected(version.id)}>
            <time>{timestamp(version.createdAt)}</time><span>{version.kind === "saved" ? "保存版本" : "保存前版本"}</span><small>{version.encoding.toUpperCase()}</small></button></li>)}</ul>
          {activeVersion ? <div className="document-library-compare"><div className="document-library-actions"><strong>与当前内容对比</strong><button type="button" className="btn" disabled={busy} onClick={() => onRestoreVersion(activeVersion)}>恢复此版本</button></div>
            {activeVersion.text === current.text ? <p className="document-library-hint">与当前正文一致</p> : null}
            <SourceComparison title="历史版本" text={activeVersion.text} compare={current.text} /><SourceComparison title="当前内容" text={current.text} compare={activeVersion.text} />
          </div> : null}
        </>}
      </> : null}
    </div>
  </section>;
}
