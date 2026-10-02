import { useCallback, useEffect, useRef, useState } from "react";
import { DocumentArchive, type ArchiveState } from "./documentArchive";
import type { OpenFileState } from "./useWorkspace";
import type { DirtyDocumentReference } from "./confirm";

const key = (root: string, path: string) => JSON.stringify([root, path]);
const dirty = (file: OpenFileState) => file.text !== file.baselineText || file.encoding !== file.baselineEncoding || file.eol !== (file.baselineEol ?? file.eol);
const fingerprint = (file: OpenFileState) => JSON.stringify([file.text, file.encoding, file.eol, file.baselineText, file.baselineEncoding, file.baselineEol]);

/** All work is queued before discard/save cleanup. A discarded value cannot be backed up again. */
export function useDocumentArchive(archive: DocumentArchive, owner: string, documents: OpenFileState[]) {
  const [state, setState] = useState<ArchiveState>({ drafts: [], recent: [], closed: [], versions: [] });
  const [error, setError] = useState("");
  const docsRef = useRef(documents); docsRef.current = documents;
  const suppressed = useRef(new Map<string, string>());
  const stored = useRef(new Map<string, string>());
  useEffect(() => {
    const active = new Map(documents.map(file => [key(file.workspaceRoot, file.path), fingerprint(file)]));
    for (const [id, stamp] of suppressed.current) if (active.get(id) !== stamp) { suppressed.current.delete(id); stored.current.delete(id); }
    for (const id of stored.current.keys()) if (!active.has(id)) stored.current.delete(id);
  }, [documents]);
  const pending = useRef(Promise.resolve());
  const report = useCallback((caught: unknown) => { setError(`本地备份不可用：${caught instanceof Error ? caught.message : String(caught)}`); }, []);
  const refresh = useCallback(async () => { try { setState(await archive.snapshot()); } catch (caught) { report(caught); } }, [archive, report]);
  useEffect(() => { void refresh(); return archive.subscribe(() => { void refresh(); }); }, [archive, refresh]);
  const flush = useCallback(() => {
    const job = pending.current.then(async () => {
      const captured = [...docsRef.current];
      for (const file of captured) {
        const id = key(file.workspaceRoot, file.path), stamp = fingerprint(file);
        if (suppressed.current.get(id) === stamp || stored.current.get(id) === stamp) continue;
        if (dirty(file)) await archive.backup(owner, file);
        else await archive.clearDraft(owner, file.workspaceRoot, file.path);
        stored.current.set(id, stamp);
      }
      setError("");
    });
    pending.current = job.catch(report);
    return job;
  }, [archive, owner, report]);
  useEffect(() => {
    const timer = setTimeout(() => { void flush().catch(() => {}); }, 600);
    return () => clearTimeout(timer);
  }, [documents, flush]);
  useEffect(() => {
    const flushSoon = () => { void flush().catch(() => {}); };
    document.addEventListener("visibilitychange", flushSoon);
    window.addEventListener("pagehide", flushSoon);
    const interval = setInterval(flushSoon, 5000);
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", flushSoon); window.removeEventListener("pagehide", flushSoon); };
  }, [flush]);
  const discard = useCallback(async (refs: DirtyDocumentReference[]) => {
    for (const ref of refs) {
      const file = docsRef.current.find(doc => doc.workspaceRoot === ref.workspaceRoot && doc.path === ref.path);
      if (file) suppressed.current.set(key(ref.workspaceRoot, ref.path), fingerprint(file));
    }
    try {
      await pending.current;
      for (const ref of refs) await archive.clearDraft(owner, ref.workspaceRoot, ref.path);
      setError("");
    } catch (caught) {
      for (const ref of refs) { suppressed.current.delete(key(ref.workspaceRoot, ref.path)); stored.current.delete(key(ref.workspaceRoot, ref.path)); }
      throw caught;
    }
  }, [archive, owner]);
  const saved = useCallback(async (before: OpenFileState, after: OpenFileState) => {
    stored.current.set(key(before.workspaceRoot, before.path), fingerprint(before));
    await pending.current;
    await archive.recordSave(owner, before, after);
  }, [archive, owner]);
  return { state, error, report, refresh, flush, discard, saved };
}
