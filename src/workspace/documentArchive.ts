import type { Eol } from "../storage/types";
import type { DocumentViewState } from "./documentTabs";
import { readingDocumentId } from "./readingState";
import type { OpenFileState } from "./useWorkspace";

export const ARCHIVE_DATABASE = "mdreader.document-archive.v1";
export const ARCHIVE_LIMITS = Object.freeze({ documentBytes: 20 * 1024 * 1024, totalBytes: 64 * 1024 * 1024,
  drafts: 100, recent: 100, closed: 30, versionsPerDocument: 30, versions: 200 });

export interface ArchiveReference { root: string; path: string }
export interface DocumentDraft extends ArchiveReference {
  id: string; owner: string; text: string; baselineText: string; baselineEncoding: string;
  encoding: string; eol: Eol; baselineEol?: Eol; mtimeMs: number; updatedAt: number;
}
export interface RecentDocument extends ArchiveReference { id: string; updatedAt: number; view?: DocumentViewState }
export interface DocumentVersion extends ArchiveReference {
  id: string; text: string; encoding: string; eol: Eol; createdAt: number; kind: "before-save" | "saved";
}
export interface ArchiveState { drafts: DocumentDraft[]; recent: RecentDocument[]; closed: RecentDocument[]; versions: DocumentVersion[] }
export function emptyArchiveState(): ArchiveState { return { drafts: [], recent: [], closed: [], versions: [] }; }

/** Mutations run synchronously inside one transaction, including quota checks. */
export interface ArchiveBackend {
  read(): Promise<ArchiveState>;
  transact(update: (state: ArchiveState) => ArchiveState): Promise<ArchiveState>;
  subscribe?(listener: () => void): () => void;
  dispose?(): void;
}
export class ArchiveError extends Error {
  constructor(message: string, readonly code: "limit" | "storage" | "invalid" = "storage") { super(message); this.name = "ArchiveError"; }
}
const tables = ["drafts", "recent", "closed", "versions"] as const;
const encoder = new TextEncoder();
function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function key(root: string, path: string): string {
  const result = readingDocumentId(root, path);
  if (!result) throw new ArchiveError("文档路径无效，无法记录备份。", "invalid");
  return result;
}
function draftKey(owner: string, root: string, path: string): string {
  if (!owner || owner.length > 256 || /[\u0000-\u001f]/.test(owner)) throw new ArchiveError("备份窗口标识无效。", "invalid");
  return JSON.stringify([owner, key(root, path)]);
}
function makeDraft(owner: string, document: OpenFileState, updatedAt: number): DocumentDraft {
  const id = draftKey(owner, document.workspaceRoot, document.path);
  ensureText(document.text); ensureText(document.baselineText);
  return { id, owner, root: document.workspaceRoot, path: document.path, text: document.text,
    baselineText: document.baselineText, baselineEncoding: document.baselineEncoding, encoding: document.encoding,
    eol: document.eol, baselineEol: document.baselineEol ?? document.eol, mtimeMs: document.mtimeMs, updatedAt };
}
function isDirty(document: OpenFileState): boolean {
  return document.text !== document.baselineText || document.encoding !== document.baselineEncoding || document.eol !== (document.baselineEol ?? document.eol);
}
function ensureText(text: string): void {
  if (typeof text !== "string" || encoder.encode(text).byteLength > ARCHIVE_LIMITS.documentBytes)
    throw new ArchiveError("文档超过 20 MiB，无法自动备份或保存历史版本，请及时保存文件。", "limit");
}
function bytes(state: ArchiveState): number { return encoder.encode(JSON.stringify(state)).byteLength; }
function newest<T extends { updatedAt: number }>(rows: T[]): T[] { return [...rows].sort((a, b) => b.updatedAt - a.updatedAt); }
function versionOrder(rows: DocumentVersion[]): DocumentVersion[] { return [...rows].sort((a, b) => b.createdAt - a.createdAt); }
function bounded(state: ArchiveState, protectedVersions: Set<string> = new Set()): ArchiveState {
  if (state.drafts.length > ARCHIVE_LIMITS.drafts) throw new ArchiveError("已有 100 份待恢复草稿，请先恢复或明确删除不再需要的草稿。", "limit");
  const counts = new Map<string, number>();
  const versions = versionOrder(state.versions).filter(version => {
    const id = key(version.root, version.path);
    const count = (counts.get(id) ?? 0) + 1;
    counts.set(id, count);
    return count <= ARCHIVE_LIMITS.versionsPerDocument;
  }).slice(0, ARCHIVE_LIMITS.versions);
  const next = { ...state, versions, recent: newest(state.recent).slice(0, ARCHIVE_LIMITS.recent), closed: newest(state.closed).slice(0, ARCHIVE_LIMITS.closed) };
  while (bytes(next) > ARCHIVE_LIMITS.totalBytes) {
    let index = next.versions.length - 1;
    while (index >= 0 && protectedVersions.has(next.versions[index].id)) index--;
    if (index < 0) throw new ArchiveError("本地文档备份已达到 64 MiB 上限；原有草稿已保留，请及时保存并清理不再需要的草稿。", "limit");
    next.versions.splice(index, 1);
  }
  return next;
}
function storageError(error: unknown): Error {
  if (error instanceof ArchiveError) return error;
  const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
  return new ArchiveError(name === "QuotaExceededError"
    ? "本地存储空间不足，自动备份未完成；原有备份已保留，请及时保存文件。"
    : `无法访问本地文档备份：${error instanceof Error ? error.message : String(error)}。请及时保存文件。`);
}
function notifyListeners(listeners: Set<() => void>): void {
  for (const listener of listeners) { try { listener(); } catch { /* Observers cannot roll back a committed backup. */ } }
}

/** Injectable shared adapter. Serial transactions model IndexedDB's cross-client lock. */
export function createMemoryArchiveBackend(initial: ArchiveState = emptyArchiveState()): ArchiveBackend {
  let state = clone(initial);
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  return {
    async read() { await queue; return clone(state); },
    transact(update) {
      const pending = queue.then(() => { const next = update(clone(state)); state = clone(next); notifyListeners(listeners); return clone(state); });
      queue = pending.catch(() => undefined);
      return pending;
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

/** Separate stores allow typing to write only its draft, rather than all archived bodies. */
export function createIndexedDbArchiveBackend(databaseName = ARCHIVE_DATABASE): ArchiveBackend {
  let database: Promise<IDBDatabase> | null = null;
  let channel: BroadcastChannel | null = null;
  const listeners = new Set<() => void>();
  const notify = () => notifyListeners(listeners);
  const ensureChannel = () => {
    if (!channel && typeof BroadcastChannel !== "undefined") { channel = new BroadcastChannel(databaseName); channel.onmessage = notify; }
  };
  const open = (): Promise<IDBDatabase> => {
    if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === "undefined") { reject(new ArchiveError("当前环境不支持本地文档备份，请及时保存文件。")); return; }
      const request = indexedDB.open(databaseName, 1);
      let failed = false;
      request.onupgradeneeded = () => { tables.forEach(table => { if (!request.result.objectStoreNames.contains(table)) request.result.createObjectStore(table, { keyPath: "id" }); }); };
      request.onerror = () => { failed = true; reject(request.error); };
      request.onblocked = () => { failed = true; reject(new ArchiveError("其他窗口正在升级文档备份库，请关闭旧版窗口后重试。")); };
      request.onsuccess = () => {
        if (failed) { request.result.close(); return; }
        request.result.onversionchange = () => { request.result.close(); database = null; }; resolve(request.result);
      };
    }).catch(error => { database = null; throw storageError(error); });
    return database;
  };
  const run = async (update?: (state: ArchiveState) => ArchiveState): Promise<ArchiveState> => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([...tables], update ? "readwrite" : "readonly");
      const state = emptyArchiveState();
      let result = state;
      let failure: unknown;
      let ready = 0;
      tx.oncomplete = () => { if (update) { notify(); try { ensureChannel(); channel?.postMessage("changed"); } catch { /* The data is committed even if notifications are unavailable. */ } } resolve(result); };
      tx.onerror = () => { failure ??= tx.error; };
      tx.onabort = () => reject(storageError(failure ?? tx.error));
      tables.forEach(table => {
        const request = tx.objectStore(table).getAll();
        request.onsuccess = () => {
          (state[table] as unknown[]) = request.result;
          if (++ready !== tables.length || !update) return;
          try {
            result = update(state);
            for (const name of tables) {
              const store = tx.objectStore(name);
              const previous = new Map(state[name].map(row => [row.id, row]));
              for (const row of result[name]) {
                if (previous.get(row.id) !== row) store.put(row);
                previous.delete(row.id);
              }
              for (const id of previous.keys()) store.delete(id);
            }
          } catch (error) { failure = error; tx.abort(); }
        };
      });
    });
  };
  return {
    read: () => run(), transact: update => run(update),
    subscribe(listener) {
      listeners.add(listener);
      ensureChannel();
      return () => { listeners.delete(listener); if (!listeners.size) { channel?.close(); channel = null; } };
    },
    dispose() { channel?.close(); channel = null; listeners.clear(); void database?.then(db => db.close()).catch(() => undefined); database = null; },
  };
}

export class DocumentArchive {
  constructor(private readonly backend: ArchiveBackend = createIndexedDbArchiveBackend(),
    private readonly options: { now?: () => number; id?: () => string } = {}) {}
  private now(): number { return (this.options.now ?? Date.now)(); }
  private id(): string { return (this.options.id ?? (() => crypto.randomUUID()))(); }
  private async update(change: (state: ArchiveState) => ArchiveState): Promise<void> {
    try { await this.backend.transact(change); } catch (error) { throw storageError(error); }
  }
  async snapshot(): Promise<ArchiveState> {
    try { const state = await this.backend.read(); return { drafts: newest(state.drafts), recent: newest(state.recent), closed: newest(state.closed), versions: versionOrder(state.versions) }; }
    catch (error) { throw storageError(error); }
  }
  subscribe(listener: () => void): () => void { return this.backend.subscribe?.(listener) ?? (() => undefined); }
  dispose(): void { this.backend.dispose?.(); }
  async backup(owner: string, document: OpenFileState): Promise<void> {
    if (!isDirty(document)) return this.clearDraft(owner, document.workspaceRoot, document.path);
    const draft = makeDraft(owner, document, this.now());
    await this.update(state => bounded({ ...state, drafts: [...state.drafts.filter(row => row.id !== draft.id), draft] }));
  }
  async clearDraft(owner: string, root: string, path: string): Promise<void> { return this.removeDraft(draftKey(owner, root, path)); }
  async removeDraft(id: string): Promise<void> { await this.update(state => ({ ...state, drafts: state.drafts.filter(row => row.id !== id) })); }
  async recordOpen(root: string, path: string, view?: DocumentViewState): Promise<void> {
    const id = key(root, path);
    const row = { id, root, path, updatedAt: this.now(), ...(view ? { view: clone(view) } : {}) };
    await this.update(state => bounded({ ...state, recent: [row, ...state.recent.filter(entry => entry.id !== id)] }));
  }
  async recordClosed(root: string, path: string, view?: DocumentViewState): Promise<void> {
    key(root, path);
    const row = { id: this.id(), root, path, updatedAt: this.now(), ...(view ? { view: clone(view) } : {}) };
    await this.update(state => bounded({ ...state, closed: [row, ...state.closed] }));
  }
  async peekClosed(): Promise<RecentDocument | null> { return (await this.snapshot()).closed[0] ?? null; }
  async removeClosed(id: string): Promise<void> { await this.update(state => ({ ...state, closed: state.closed.filter(row => row.id !== id) })); }
  async versionsFor(root: string, path: string): Promise<DocumentVersion[]> { const id = key(root, path); return (await this.snapshot()).versions.filter(row => key(row.root, row.path) === id); }
  async recordSave(owner: string, before: OpenFileState, after: OpenFileState): Promise<void> {
    const documentKey = key(after.workspaceRoot, after.path);
    if (key(before.workspaceRoot, before.path) !== documentKey) throw new ArchiveError("保存前后的文档不一致，无法记录历史版本。", "invalid");
    ensureText(before.baselineText); ensureText(after.text);
    const ownerKey = draftKey(owner, after.workspaceRoot, after.path);
    await this.update(state => {
      const versions = [...state.versions];
      const time = Math.max(this.now(), ...versions.filter(row => key(row.root, row.path) === documentKey).map(row => row.createdAt + 2));
      const added = new Set<string>();
      const append = (text: string, encoding: string, eol: Eol, kind: DocumentVersion["kind"], createdAt: number) => {
        const latest = versionOrder(versions).find(row => key(row.root, row.path) === documentKey);
        if (latest?.text === text && latest.encoding === encoding && latest.eol === eol) return;
        const version = { id: this.id(), root: after.workspaceRoot, path: after.path, text, encoding, eol, kind, createdAt };
        versions.push(version); added.add(version.id);
      };
      append(before.baselineText, before.baselineEncoding, before.baselineEol ?? before.eol, "before-save", time - 1);
      append(after.text, after.encoding, after.eol, "saved", time);
      // Keep a newer edit that arrived while disk I/O was in flight.
      const drafts = state.drafts.filter(draft => draft.id !== ownerKey || (draft.text !== before.text && draft.text !== after.text) || draft.encoding !== after.encoding || draft.eol !== after.eol);
      return bounded({ ...state, versions, drafts }, added);
    });
  }
  async renamePath(root: string, from: string, to: string): Promise<void> {
    const rootKey = key(root, "placeholder.md");
    const fromKey = key(root, from);
    const mapPath = (row: ArchiveReference): string | null => {
      if (key(row.root, "placeholder.md") !== rootKey) return null;
      const candidate = key(root, row.path);
      return candidate === fromKey ? to : candidate.startsWith(`${fromKey}/`) ? `${to}/${row.path.replace(/\\/g, "/").slice(from.replace(/\\/g, "/").length + 1)}` : null;
    };
    key(root, to);
    await this.update(state => {
      const drafts = state.drafts.map(row => { const path = mapPath(row); return path === null ? row : { ...row, path, id: draftKey(row.owner, row.root, path) }; });
      if (new Set(drafts.map(row => row.id)).size !== drafts.length) throw new ArchiveError("目标位置已有草稿，原有备份已保留，请先恢复或删除重复草稿。", "invalid");
      const recent = state.recent.map(row => { const path = mapPath(row); return path === null ? row : { ...row, path, id: key(row.root, path) }; });
      return bounded({ drafts, recent: newest(recent).filter((row, index, rows) => rows.findIndex(other => other.id === row.id) === index),
        closed: state.closed.map(row => { const path = mapPath(row); return path === null ? row : { ...row, path }; }),
        versions: state.versions.map(row => { const path = mapPath(row); return path === null ? row : { ...row, path }; }) });
    });
  }
  async removePath(root: string, path: string): Promise<void> {
    const prefix = key(root, path);
    const keep = (row: ArchiveReference) => { const id = key(row.root, row.path); return id !== prefix && !id.startsWith(`${prefix}/`); };
    await this.update(state => ({ ...state, recent: state.recent.filter(keep), closed: state.closed.filter(keep) }));
  }
}
