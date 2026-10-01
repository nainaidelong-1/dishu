import { DEFAULT_DOCUMENT_VIEW, documentId, type DocumentReference, type DocumentViewState } from "./documentTabs";

export const READING_STATE_KEY = "mdreader.reading.v1";
export const READING_STATE_LIMITS = Object.freeze({ positions: 200, bookmarks: 200, context: 160, label: 80, jsonBytes: 1024 * 1024 });
const MAX_INDEX = 1_000_000_000;
const MAX_SCROLL = 10_000_000;
const MAX_TIME = 8_640_000_000_000_000;
const MAX_PATH = 4096;
const MAX_CANDIDATES = 1000;
const MAX_HASH_CACHE_LENGTH = 20 * 1024 * 1024;
const HASH_PATTERN = /^fnv1a:[0-9a-f]{8}$/;
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);
type Reference = Pick<DocumentReference, "root" | "path">;

export interface ReadingAnchor {
  offset: number;
  /** One-based source line. */
  line: number;
  /** Exact source fragment beginning at offset, confined to that line. */
  context: string;
}

export interface ReadingPosition {
  view: DocumentViewState;
  /** Source selection anchor; kept separate from preview's visible block. */
  anchor: ReadingAnchor;
  /** Optional for compatibility with earlier v1 reading records. */
  previewAnchor?: ReadingAnchor;
  textLength: number;
  textHash: string;
  updatedAt: number;
}

export interface Bookmark {
  id: string;
  root: string;
  path: string;
  label: string;
  anchor: ReadingAnchor;
  createdAt: number;
}

export interface ReadingState {
  positions: Record<string, { root: string; path: string; position: ReadingPosition }>;
  bookmarks: Bookmark[];
}

export function emptyReadingState(): ReadingState {
  return { positions: {}, bookmarks: [] };
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null ? value as Record<string, unknown> : null;
}

function own(value: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;
}

function integer(value: unknown, minimum: number, maximum: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : null;
}

function boundedNumber(value: unknown, minimum: number, maximum: number, fallback: number, floor = false): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const bounded = Math.min(maximum, Math.max(minimum, value));
  return floor ? Math.floor(bounded) : bounded;
}

function normalizeReference(value: unknown): Reference | null {
  const raw = record(value);
  if (!raw) return null;
  const rawRoot = own(raw, "root");
  const rawPath = own(raw, "path");
  if (typeof rawRoot !== "string" || typeof rawPath !== "string" || rawRoot.length > MAX_PATH || rawPath.length > MAX_PATH) return null;
  if (rawRoot.trim() === "" || /[\u0000-\u001f\u007f]/.test(rawRoot + rawPath)) return null;
  const unifiedRoot = rawRoot.replace(/\\/g, "/");
  const windows = /^[a-z]:\//i.test(unifiedRoot) || unifiedRoot.startsWith("//");
  let root = unifiedRoot.replace(/\/+$/, "");
  if (root === "") root = "/";
  if (/^[a-z]:$/i.test(root) && windows) root += "/";
  if (windows) root = root.toLowerCase();
  const unifiedPath = rawPath.replace(/\\/g, "/");
  if (unifiedPath.startsWith("/") || /^[a-z]:/i.test(unifiedPath)) return null;
  const parts = unifiedPath.split("/");
  if (parts.includes("..")) return null;
  const meaningful = parts.filter(part => part !== "" && part !== ".");
  if (!meaningful.length || meaningful.some(part => /[<>:"|?*]/.test(part) || UNSAFE_KEYS.has(part))) return null;
  let path = meaningful.join("/");
  if (windows) path = path.toLowerCase();
  return { root, path };
}

/** Canonical lookup key, including Windows drive roots and UNC shares. */
export function readingDocumentId(root: string, path: string): string | null {
  const reference = normalizeReference({ root, path });
  return reference ? documentId(reference.root, reference.path) : null;
}

export function getReadingPosition(state: ReadingState, reference: Reference): ReadingPosition | null {
  const id = readingDocumentId(reference.root, reference.path);
  return id === null ? null : state.positions[id]?.position ?? null;
}

function safeView(value: unknown, length = MAX_INDEX): DocumentViewState {
  const raw = record(value) ?? {};
  const selection = record(own(raw, "selection")) ?? {};
  const from = boundedNumber(own(selection, "from"), 0, length, 0, true);
  const to = boundedNumber(own(selection, "to"), from, length, from, true);
  const mode = own(raw, "mode");
  return {
    mode: mode === "source" || mode === "preview" || mode === "split" ? mode : DEFAULT_DOCUMENT_VIEW.mode,
    selection: { from, to },
    caretLine: boundedNumber(own(raw, "caretLine"), 1, MAX_INDEX, 1, true),
    caretColumn: boundedNumber(own(raw, "caretColumn"), 1, MAX_INDEX, 1, true),
    sourceScrollTop: boundedNumber(own(raw, "sourceScrollTop"), 0, MAX_SCROLL, 0),
    previewScrollTop: boundedNumber(own(raw, "previewScrollTop"), 0, MAX_SCROLL, 0),
  };
}

function safeAnchor(value: unknown, length = MAX_INDEX): ReadingAnchor | null {
  const raw = record(value);
  if (!raw) return null;
  const offset = integer(own(raw, "offset"), 0, length);
  const line = integer(own(raw, "line"), 1, MAX_INDEX);
  const context = own(raw, "context");
  if (offset === null || line === null || typeof context !== "string" || context.length > READING_STATE_LIMITS.context || /[\r\n\u0000]/.test(context)) return null;
  return { offset, line, context };
}

function safePosition(value: unknown): ReadingPosition | null {
  const raw = record(value);
  if (!raw) return null;
  const textLength = integer(own(raw, "textLength"), 0, MAX_INDEX);
  const updatedAt = integer(own(raw, "updatedAt"), 0, MAX_TIME);
  const textHash = own(raw, "textHash");
  if (textLength === null || updatedAt === null || typeof textHash !== "string" || !HASH_PATTERN.test(textHash)) return null;
  const anchor = safeAnchor(own(raw, "anchor"), textLength);
  if (!anchor) return null;
  const rawPreviewAnchor = own(raw, "previewAnchor");
  const previewAnchor = rawPreviewAnchor === undefined ? undefined : safeAnchor(rawPreviewAnchor, textLength);
  if (previewAnchor === null) return null;
  return { view: safeView(own(raw, "view"), textLength), anchor, ...(previewAnchor === undefined ? {} : { previewAnchor }), textLength, textHash, updatedAt };
}

function labelText(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback.slice(0, READING_STATE_LIMITS.label);
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, READING_STATE_LIMITS.label) || fallback.slice(0, READING_STATE_LIMITS.label);
}

function bookmarkKey(bookmark: Pick<Bookmark, "root" | "path" | "anchor">): string {
  return `${documentId(bookmark.root, bookmark.path)}\u0000${bookmark.anchor.line}`;
}

function safeBookmark(value: unknown): Bookmark | null {
  const raw = record(value);
  const reference = normalizeReference(raw);
  if (!raw || !reference) return null;
  const id = own(raw, "id");
  const createdAt = integer(own(raw, "createdAt"), 0, MAX_TIME);
  const anchor = safeAnchor(own(raw, "anchor"));
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || UNSAFE_KEYS.has(id) || createdAt === null || !anchor) return null;
  return { id, ...reference, label: labelText(own(raw, "label"), `第 ${anchor.line} 行`), anchor, createdAt };
}

function newestPositions(entries: Array<{ root: string; path: string; position: ReadingPosition }>): ReadingState["positions"] {
  const ordered = entries.map((entry, index) => ({ entry, index })).sort((a, b) => b.entry.position.updatedAt - a.entry.position.updatedAt || b.index - a.index);
  const kept: Array<{ root: string; path: string; position: ReadingPosition }> = [];
  const ids = new Set<string>();
  for (const { entry } of ordered) {
    const id = documentId(entry.root, entry.path);
    if (ids.has(id)) continue;
    ids.add(id);
    kept.push(entry);
    if (kept.length === READING_STATE_LIMITS.positions) break;
  }
  // Oldest-first insertion order preserves update order when timestamps tie.
  return Object.fromEntries(kept.reverse().map(entry => [documentId(entry.root, entry.path), entry]));
}

/** Read only the bounded v1 schema; unknown versions never overwrite or migrate data. */
export function parseReadingState(value: unknown): ReadingState {
  try {
    if (typeof value === "string") {
      if (value.length > READING_STATE_LIMITS.jsonBytes || new TextEncoder().encode(value).byteLength > READING_STATE_LIMITS.jsonBytes) return emptyReadingState();
      value = JSON.parse(value) as unknown;
    }
    const raw = record(value);
    if (!raw || own(raw, "version") !== 1) return emptyReadingState();
    const rawPositions = record(own(raw, "positions")) ?? {};
    const entries: Array<{ root: string; path: string; position: ReadingPosition }> = [];
    for (const key of Object.keys(rawPositions).slice(0, MAX_CANDIDATES)) {
      if (UNSAFE_KEYS.has(key)) continue;
      const entry = record(own(rawPositions, key));
      const reference = normalizeReference(entry);
      const position = entry && safePosition(own(entry, "position"));
      if (reference && position) entries.push({ ...reference, position });
    }
    const rawBookmarks = own(raw, "bookmarks");
    const candidates = Array.isArray(rawBookmarks) ? rawBookmarks.slice(0, MAX_CANDIDATES) : [];
    const bookmarks: Bookmark[] = [];
    const ids = new Set<string>();
    const targets = new Set<string>();
    for (const candidate of candidates) {
      const bookmark = safeBookmark(candidate);
      if (!bookmark || ids.has(bookmark.id) || targets.has(bookmarkKey(bookmark))) continue;
      ids.add(bookmark.id);
      targets.add(bookmarkKey(bookmark));
      bookmarks.push(bookmark);
      if (bookmarks.length === READING_STATE_LIMITS.bookmarks) break;
    }
    return { positions: newestPositions(entries), bookmarks };
  } catch {
    return emptyReadingState();
  }
}

export function loadReadingState(storage?: Pick<Storage, "getItem">): ReadingState {
  try {
    return parseReadingState((storage ?? globalThis.localStorage).getItem(READING_STATE_KEY));
  } catch {
    return emptyReadingState();
  }
}

/** False means the application must tell the user persistence was unavailable. */
export function saveReadingState(state: ReadingState, storage?: Pick<Storage, "setItem">): boolean {
  try {
    const normalized = parseReadingState({ version: 1, ...state });
    const json = JSON.stringify({ version: 1, ...normalized });
    if (new TextEncoder().encode(json).byteLength > READING_STATE_LIMITS.jsonBytes) return false;
    (storage ?? globalThis.localStorage).setItem(READING_STATE_KEY, json);
    return true;
  } catch {
    return false;
  }
}

let lastHashedText: string | null = null;
let lastHash = "";

function textHash(text: string): string {
  if (text === lastHashedText) return lastHash;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  const result = `fnv1a:${(hash >>> 0).toString(16).padStart(8, "0")}`;
  // Keep one bounded in-memory reference so scrolling an unchanged document does
  // not rescan its contents. No full document text is written to storage.
  lastHashedText = text.length <= MAX_HASH_CACHE_LENGTH ? text : null;
  lastHash = result;
  return result;
}

function lineAt(text: string, offset: number): { line: number; start: number; end: number } {
  let line = 1;
  let start = 0;
  for (let index = text.indexOf("\n"); index !== -1 && index < offset; index = text.indexOf("\n", index + 1)) {
    line++;
    start = index + 1;
  }
  const newline = text.indexOf("\n", start);
  const end = newline === -1 ? text.length : newline;
  return { line, start, end };
}

function startOfLine(text: string, line: number): number {
  let start = 0;
  for (let current = 1; current < line; current++) {
    const newline = text.indexOf("\n", start);
    if (newline === -1) break;
    start = newline + 1;
  }
  return start;
}

export function captureReadingAnchor(text: string, offset: number): ReadingAnchor {
  const safeOffset = boundedNumber(offset, 0, Math.min(text.length, MAX_INDEX), 0, true);
  const bounds = lineAt(text, safeOffset);
  const contextEnd = Math.min(bounds.end, safeOffset + READING_STATE_LIMITS.context);
  const fragment = text.slice(safeOffset, contextEnd).replace(/\r$/, "");
  return { offset: safeOffset, line: bounds.line, context: /[\r\u0000]/.test(fragment) ? "" : fragment };
}

/** Choose the matching fragment on the nearest old line, then fall back to a clamped line. */
export function resolveReadingAnchor(text: string, anchor: ReadingAnchor): { from: number; to: number } {
  const safe = safeAnchor(anchor) ?? { offset: 0, line: 1, context: "" };
  const lineStart = startOfLine(text, safe.line);
  if (safe.context !== "") {
    const next = text.indexOf(safe.context, lineStart);
    const previous = text.lastIndexOf(safe.context, Math.max(-1, lineStart - 1));
    const candidates = [next, previous].filter(index => index !== -1);
    candidates.sort((a, b) => Math.abs(lineAt(text, a).line - safe.line) - Math.abs(lineAt(text, b).line - safe.line) || Math.abs(a - safe.offset) - Math.abs(b - safe.offset));
    if (candidates.length) return { from: candidates[0], to: candidates[0] + safe.context.length };
  }
  const end = text.indexOf("\n", lineStart);
  return { from: lineStart, to: end === -1 ? text.length : end };
}

export function captureReadingPosition(text: string, view: DocumentViewState, anchorOffset = view.selection.from, previewAnchorOffset?: number): ReadingPosition {
  return {
    view: safeView(view, Math.min(text.length, MAX_INDEX)),
    anchor: captureReadingAnchor(text, anchorOffset),
    ...(previewAnchorOffset === undefined ? {} : { previewAnchor: captureReadingAnchor(text, previewAnchorOffset) }),
    textLength: Math.min(text.length, MAX_INDEX),
    textHash: textHash(text),
    updatedAt: Date.now(),
  };
}

export function restoreReadingView(text: string, position: ReadingPosition): DocumentViewState {
  const restored = safeView(position.view, Math.min(text.length, MAX_INDEX));
  if (position.textLength === text.length && position.textHash === textHash(text)) return restored;
  const { from } = resolveReadingAnchor(text, position.anchor);
  const bounds = lineAt(text, from);
  return { ...restored, selection: { from, to: from }, caretLine: bounds.line, caretColumn: from - bounds.start + 1, sourceScrollTop: 0, previewScrollTop: 0 };
}

export function putReadingPosition(state: ReadingState, reference: Reference, text: string, view: DocumentViewState, anchorOffset = view.selection.from, previewAnchorOffset?: number): ReadingState {
  const normalized = normalizeReference(reference);
  if (!normalized) return state;
  const id = documentId(normalized.root, normalized.path);
  const entries = Object.entries(state.positions).filter(([key]) => key !== id).map(([, entry]) => entry);
  entries.push({ ...normalized, position: captureReadingPosition(text, view, anchorOffset, previewAnchorOffset) });
  return { ...state, positions: newestPositions(entries) };
}

function newBookmarkId(bookmarks: Bookmark[]): string {
  const used = new Set(bookmarks.map(bookmark => bookmark.id));
  try {
    const candidate = globalThis.crypto?.randomUUID?.();
    if (candidate && !used.has(candidate)) return candidate;
  } catch { /* The fallback also works in unavailable/insecure contexts. */ }
  let candidate: string;
  let attempt = 0;
  do {
    candidate = `bookmark-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${attempt++}`;
  } while (used.has(candidate));
  return candidate;
}

export function addReadingBookmark(state: ReadingState, reference: Reference, text: string, offset: number, label?: string): { state: ReadingState; bookmark: Bookmark } {
  const normalized = normalizeReference(reference);
  if (!normalized) throw new TypeError("书签文件路径无效");
  const anchor = captureReadingAnchor(text, offset);
  const id = documentId(normalized.root, normalized.path);
  const existing = state.bookmarks.find(bookmark => documentId(bookmark.root, bookmark.path) === id && lineAt(text, resolveReadingAnchor(text, bookmark.anchor).from).line === anchor.line);
  if (existing) return { state, bookmark: existing };
  if (state.bookmarks.length >= READING_STATE_LIMITS.bookmarks) throw new RangeError("书签已达到 200 个，请先删除不需要的书签");
  const bookmark: Bookmark = { id: newBookmarkId(state.bookmarks), ...normalized, label: labelText(label, anchor.context.trim() || `第 ${anchor.line} 行`), anchor, createdAt: Date.now() };
  return { state: { ...state, bookmarks: [...state.bookmarks, bookmark] }, bookmark };
}

export function renameReadingBookmark(state: ReadingState, id: string, label: string): ReadingState {
  const existing = state.bookmarks.find(bookmark => bookmark.id === id);
  if (!existing) return state;
  const nextLabel = labelText(label, existing.label);
  if (nextLabel === existing.label) return state;
  return { ...state, bookmarks: state.bookmarks.map(bookmark => bookmark.id === id ? { ...bookmark, label: nextLabel } : bookmark) };
}

export function removeReadingBookmark(state: ReadingState, id: string): ReadingState {
  if (!state.bookmarks.some(bookmark => bookmark.id === id)) return state;
  return { ...state, bookmarks: state.bookmarks.filter(bookmark => bookmark.id !== id) };
}

function pathMatches(reference: Reference, target: Reference): boolean {
  return reference.root === target.root && (reference.path === target.path || reference.path.startsWith(`${target.path}/`));
}

export function remapReadingPath(state: ReadingState, root: string, sourcePath: string, targetPath: string): ReadingState {
  const source = normalizeReference({ root, path: sourcePath });
  const target = normalizeReference({ root, path: targetPath });
  if (!source || !target || source.path === target.path) return state;
  const remap = (entry: Reference): Reference => pathMatches(entry, source) ? { root: target.root, path: target.path + entry.path.slice(source.path.length) } : entry;
  const entries = Object.values(state.positions).map(entry => ({ ...entry, ...remap(entry) }));
  const bookmarks: Bookmark[] = [];
  const targets = new Set<string>();
  for (const original of state.bookmarks) {
    const bookmark = { ...original, ...remap(original) };
    const key = bookmarkKey(bookmark);
    if (!targets.has(key)) { targets.add(key); bookmarks.push(bookmark); }
  }
  return { positions: newestPositions(entries), bookmarks };
}

export function removeReadingPath(state: ReadingState, root: string, path: string): ReadingState {
  const reference = normalizeReference({ root, path });
  if (!reference) return state;
  return {
    positions: Object.fromEntries(Object.entries(state.positions).filter(([, entry]) => !pathMatches(entry, reference))),
    bookmarks: state.bookmarks.filter(bookmark => !pathMatches(bookmark, reference)),
  };
}
