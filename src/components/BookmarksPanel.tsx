import { useEffect, useMemo, useRef, useState } from "react";
import { readingDocumentId, type Bookmark } from "../workspace/readingState";
import { Icon } from "./Icon";

export interface BookmarksPanelProps {
  bookmarks: Bookmark[];
  loadedRoots: string[];
  onOpen(bookmark: Bookmark): void;
  onRename(id: string, label: string): void;
  onRemove(id: string): void;
  onAdd?(): void;
}

interface NameEditor { id: string; draft: string; original: string }

function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || path;
}

/** A document's bookmarks stay distinct even when another root has the same file name. */
export function BookmarksPanel({ bookmarks, loadedRoots, onOpen, onRename, onRemove, onAdd }: BookmarksPanelProps) {
  const rootsKey = loadedRoots.map(root => readingDocumentId(root, "x")).join("\0");
  const visible = useMemo(() => {
    const roots = new Set(loadedRoots.map(root => readingDocumentId(root, "x")));
    return bookmarks.filter(bookmark => roots.has(readingDocumentId(bookmark.root, "x")));
  }, [bookmarks, rootsKey]);
  const groups = useMemo(() => {
    const grouped = new Map<string, Bookmark[]>();
    for (const bookmark of visible) {
      const id = readingDocumentId(bookmark.root, bookmark.path) ?? `${bookmark.root}/${bookmark.path}`;
      const group = grouped.get(id);
      if (group) group.push(bookmark);
      else grouped.set(id, [bookmark]);
    }
    return [...grouped.entries()];
  }, [visible]);
  const hiddenCount = bookmarks.length - visible.length;
  const [editor, setEditor] = useState<NameEditor | null>(null);
  // Clear synchronously before callbacks: Enter followed by blur must only submit once.
  const editorRef = useRef(editor);
  const input = useRef<HTMLInputElement>(null);
  const editingBookmark = editor ? visible.find(bookmark => bookmark.id === editor.id) : undefined;
  const editingSnapshot = editingBookmark ? JSON.stringify(editingBookmark) : "";
  const editingValid = Boolean(editor && editingSnapshot === editor.original);

  const cancelEdit = (): void => {
    editorRef.current = null;
    setEditor(null);
  };
  useEffect(() => {
    if (editor && !editingValid) {
      editorRef.current = null;
      setEditor(null);
    }
  }, [editor, editingValid]);
  useEffect(() => { if (editor?.id && editingValid) { input.current?.focus(); input.current?.select(); } }, [editor?.id, editingValid]);

  const startEdit = (bookmark: Bookmark): void => {
    const next = { id: bookmark.id, draft: bookmark.label, original: JSON.stringify(bookmark) };
    editorRef.current = next;
    setEditor(next);
  };
  const submitEdit = (): void => {
    const pending = editorRef.current;
    if (!pending) return;
    const current = visible.find(bookmark => bookmark.id === pending.id);
    const label = pending.draft.trim().slice(0, 80);
    cancelEdit();
    if (current && JSON.stringify(current) === pending.original && label && label !== current.label) {
      onRename(current.id, label);
    }
  };

  return <section className="bookmarks-panel" aria-label="书签列表">
    <div className="bookmarks-summary">
      <span>{visible.length ? `${visible.length} 个阅读位置` : "阅读书签"}</span>
      {onAdd ? <button type="button" className="btn bookmark-add" aria-label="添加当前位置书签" title="添加当前位置书签" onClick={onAdd}>
        <Icon name="book" size={14} /><span>添加当前位置</span>
      </button> : null}
    </div>
    <div className="bookmarks-scroll">
      {groups.length ? <ul className="bookmark-documents">{groups.map(([key, entries]) => {
        const first = entries[0];
        return <li className="bookmark-document" key={key}>
          <div className="bookmark-document-heading" title={`${first.root}\n${first.path}`}>
            <Icon name="book" size={15} />
            <strong>{basename(first.path)}</strong><span>{entries.length}</span>
          </div>
          <div className="bookmark-document-location"><span title={first.path}>{first.path}</span><span title={first.root}>{first.root}</span></div>
          <ul className="bookmark-entries" aria-label={`${first.root} / ${first.path} 的书签`}>
            {entries.map(bookmark => <li className={`bookmark-entry${editingValid && editor?.id === bookmark.id ? " is-editing" : ""}`} key={bookmark.id}>
              {editingValid && editor?.id === bookmark.id ? <input ref={input} className="bookmark-name-input"
                aria-label={`修改书签名称：${bookmark.label}`} maxLength={80} value={editor.draft}
                onChange={event => {
                  const next = { ...editor, draft: event.target.value.slice(0, 80) };
                  editorRef.current = next;
                  setEditor(next);
                }} onBlur={submitEdit} onKeyDown={event => {
                  if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); submitEdit(); }
                  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelEdit(); }
                }} /> : <button type="button" className="bookmark-jump" aria-label={`打开书签：${bookmark.label}`}
                  title={`${bookmark.label}\n${bookmark.path} · 第 ${bookmark.anchor.line} 行`} onClick={() => onOpen(bookmark)}>
                  <span>{bookmark.label}</span><small>第 {bookmark.anchor.line} 行</small>
                </button>}
              <div className="bookmark-actions">
                {!(editingValid && editor?.id === bookmark.id) ? <button type="button" className="btn bookmark-action"
                  aria-label={`修改书签名称：${bookmark.label}`} title="修改名称" onClick={() => startEdit(bookmark)}><Icon name="edit" size={14} /></button> : null}
                <button type="button" className="btn bookmark-action bookmark-remove" aria-label={`删除书签：${bookmark.label}`} title="删除书签"
                  onPointerDown={event => { if (editorRef.current) event.preventDefault(); }}
                  onClick={() => { if (editorRef.current?.id === bookmark.id) cancelEdit(); onRemove(bookmark.id); }}><Icon name="trash" size={14} /></button>
              </div>
            </li>)}
          </ul>
        </li>;
      })}</ul> : <div className="bookmarks-empty"><Icon name="book" size={25} /><p>还没有阅读书签</p><span>在正文停留的位置添加书签，随时回来继续阅读。</span></div>}
    </div>
    {hiddenCount ? <p className="bookmarks-hidden" role="status">另有 {hiddenCount} 个书签，重新加载对应目录后可查看</p> : null}
  </section>;
}
