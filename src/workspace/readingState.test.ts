import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DOCUMENT_VIEW, documentReference, type DocumentViewState } from "./documentTabs";
import {
  READING_STATE_KEY,
  READING_STATE_LIMITS,
  addReadingBookmark,
  captureReadingAnchor,
  captureReadingPosition,
  emptyReadingState,
  getReadingPosition,
  loadReadingState,
  parseReadingState,
  putReadingPosition,
  readingDocumentId,
  remapReadingPath,
  removeReadingBookmark,
  removeReadingPath,
  renameReadingBookmark,
  resolveReadingAnchor,
  restoreReadingView,
  saveReadingState,
  type ReadingState,
} from "./readingState";

const reference = documentReference("C:\\Docs", "guide.md");
const source = "# 标题\n第一段阅读内容\nSecond paragraph\n最后一行";
const view: DocumentViewState = {
  ...DEFAULT_DOCUMENT_VIEW,
  mode: "preview",
  selection: { from: 8, to: 10 },
  caretLine: 2,
  caretColumn: 4,
  sourceScrollTop: 210,
  previewScrollTop: 640,
};

function persisted(state: ReadingState): { version: number } & ReadingState {
  return { version: 1, ...state };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("reading anchors and document views", () => {
  it("captures a one-based line and an exact, bounded fragment beginning at a UTF-16 offset", () => {
    const text = "first\n前文🙂目标" + "甲".repeat(300) + "\nnext";
    const offset = text.indexOf("目标");
    const anchor = captureReadingAnchor(text, offset);
    expect(anchor).toEqual({ offset, line: 2, context: text.slice(offset, offset + 160) });
    expect(resolveReadingAnchor(text, anchor)).toEqual({ from: offset, to: offset + 160 });
  });

  it("treats CRLF as one line and excludes the trailing carriage return from context", () => {
    expect(captureReadingAnchor("one\r\ntwo\r\nthree", 5)).toEqual({ offset: 5, line: 2, context: "two" });
  });

  it.each([NaN, Infinity, -Infinity, -10])("clamps an invalid anchor offset %s", offset => {
    expect(captureReadingAnchor("abc", offset)).toEqual({ offset: 0, line: 1, context: "abc" });
  });

  it("clamps offsets past EOF and resolves empty text safely", () => {
    expect(captureReadingAnchor("abc", 9)).toEqual({ offset: 3, line: 1, context: "" });
    expect(resolveReadingAnchor("", { offset: 200, line: 50, context: "missing" })).toEqual({ from: 0, to: 0 });
  });

  it("recovers moved text and retains its position inside a source line", () => {
    const anchor = captureReadingAnchor("heading\nprefix target suffix\nend", 15);
    const changed = "new heading\nextra\nheading\nprefix target suffix\nend";
    expect(resolveReadingAnchor(changed, anchor)).toEqual({ from: changed.indexOf("target"), to: changed.indexOf("target") + "target suffix".length });
  });

  it("chooses the duplicate context on the nearest old source line", () => {
    const anchor = { offset: 50, line: 4, context: "repeated" };
    const text = "repeated\none\ntwo\nrepeated\nlast\nrepeated";
    expect(resolveReadingAnchor(text, anchor).from).toBe(text.indexOf("repeated", 1));
  });

  it("chooses the nearer line on either side when the target line no longer contains context", () => {
    const text = "first\nneedle\nthird\nfourth\nchanged\nneedle\nlast";
    expect(resolveReadingAnchor(text, { offset: 0, line: 5, context: "needle" }).from).toBe(text.lastIndexOf("needle"));
  });

  it("falls back to the original line when context was changed or a blank line was bookmarked", () => {
    expect(resolveReadingAnchor("first\nchanged\nend", { offset: 7, line: 2, context: "old" })).toEqual({ from: 6, to: 13 });
    expect(resolveReadingAnchor("first\n\nend", { offset: 6, line: 2, context: "" })).toEqual({ from: 6, to: 6 });
    expect(resolveReadingAnchor("first\nlast", { offset: 500, line: 900, context: "old" })).toEqual({ from: 6, to: 10 });
  });

  it("keeps view mode, selection, caret and both scroll positions when the text is unchanged", () => {
    const position = captureReadingPosition(source, view);
    expect(restoreReadingView(source, position)).toEqual(view);
    expect(position.textHash).toMatch(/^fnv1a:[0-9a-f]{8}$/);
    expect(position.textLength).toBe(source.length);
  });

  it("keeps the source selection while capturing a different preview viewport anchor", () => {
    const offset = source.indexOf("Second");
    const position = captureReadingPosition(source, view, offset);
    expect(position.view.selection).toEqual(view.selection);
    expect(position.anchor.offset).toBe(offset);
    const updated = "插入一行\n" + source;
    expect(restoreReadingView(updated, position)).toMatchObject({
      mode: "preview",
      selection: { from: updated.indexOf("Second"), to: updated.indexOf("Second") },
      caretLine: 4,
      caretColumn: 1,
      sourceScrollTop: 0,
      previewScrollTop: 0,
    });
  });

  it("keeps independent source and preview anchors in split mode when the viewports diverge", () => {
    const text = "heading\nsource caret target\nmiddle\npreview visible target\nend";
    const sourceOffset = text.indexOf("source");
    const previewOffset = text.indexOf("preview");
    const splitView: DocumentViewState = { ...view, mode: "split", selection: { from: sourceOffset, to: sourceOffset + 6 } };
    const position = captureReadingPosition(text, splitView, sourceOffset, previewOffset);
    expect(position.anchor).toEqual(captureReadingAnchor(text, sourceOffset));
    expect(position.previewAnchor).toEqual(captureReadingAnchor(text, previewOffset));
    expect(position.view.selection).toEqual(splitView.selection);

    const changed = "new first line\n" + text.replace("middle\n", "middle\nextra preview line\n");
    const restored = restoreReadingView(changed, position);
    expect(restored.selection).toEqual({ from: changed.indexOf("source"), to: changed.indexOf("source") });
    expect(restored.sourceScrollTop).toBe(0);
    expect(restored.previewScrollTop).toBe(0);
    expect(resolveReadingAnchor(changed, position.previewAnchor!).from).toBe(changed.indexOf("preview visible"));
    expect(restored.selection.from).not.toBe(resolveReadingAnchor(changed, position.previewAnchor!).from);
  });

  it("persists an independent preview anchor through put, parse and load", () => {
    const previewOffset = source.indexOf("Second");
    const state = putReadingPosition(emptyReadingState(), reference, source, { ...view, mode: "split" }, view.selection.from, previewOffset);
    expect(getReadingPosition(state, reference)?.anchor.offset).toBe(view.selection.from);
    expect(getReadingPosition(state, reference)?.previewAnchor?.offset).toBe(previewOffset);
    expect(saveReadingState(state)).toBe(true);
    expect(loadReadingState()).toEqual(state);
  });

  it("retains compatibility with old v1 positions that have no preview anchor", () => {
    const state = putReadingPosition(emptyReadingState(), reference, source, view);
    const parsed = parseReadingState(persisted(state));
    expect(parsed).toEqual(state);
    expect(getReadingPosition(parsed, reference)).not.toHaveProperty("previewAnchor");
    expect(restoreReadingView(source, getReadingPosition(parsed, reference)!)).toEqual(view);
  });

  it("accepts an explicit preview offset at zero rather than treating it as absent", () => {
    const position = captureReadingPosition(source, view, view.selection.from, 0);
    expect(position.previewAnchor).toEqual(captureReadingAnchor(source, 0));
    expect(position.anchor.offset).toBe(view.selection.from);
  });

  it("independently falls back to each old line if its source context was removed", () => {
    const text = "heading\nold source\nmiddle\nold preview\nend";
    const position = captureReadingPosition(text, { ...view, mode: "split" }, text.indexOf("old source"), text.indexOf("old preview"));
    const changed = "heading\nnew source\nmiddle\nnew preview\nend";
    expect(restoreReadingView(changed, position).selection.from).toBe(changed.indexOf("new source"));
    expect(resolveReadingAnchor(changed, position.previewAnchor!).from).toBe(changed.indexOf("new preview"));
  });

  it("detects same-length content changes and discards obsolete pixel scroll positions", () => {
    const text = "one\nreading here\nend";
    const position = captureReadingPosition(text, { ...view, selection: { from: 4, to: 7 } });
    const restored = restoreReadingView(text.replace("one", "two"), position);
    expect(restored).toMatchObject({ selection: { from: 4, to: 4 }, sourceScrollTop: 0, previewScrollTop: 0 });
  });

  it("defensively clamps corrupt view numbers without mutating the caller's view", () => {
    const corrupt = { ...view, selection: { from: -5, to: Infinity }, caretLine: NaN, caretColumn: 2e20, sourceScrollTop: NaN, previewScrollTop: 2e20 };
    const position = captureReadingPosition("abc", corrupt);
    expect(position.view).toMatchObject({ selection: { from: 0, to: 0 }, caretLine: 1, caretColumn: 1e9, sourceScrollTop: 0, previewScrollTop: 1e7 });
    expect(corrupt.selection).toEqual({ from: -5, to: Infinity });
    position.view.selection = { from: 30, to: 40 };
    expect(restoreReadingView("abc", position).selection).toEqual({ from: 3, to: 3 });
  });
});

describe("bounded reading-state persistence", () => {
  it("round trips v1 data through storage without saving entire documents or drafts", () => {
    const text = "private draft ".repeat(1000);
    let state = putReadingPosition(emptyReadingState(), reference, text, view);
    state = addReadingBookmark(state, reference, text, 0).state;
    expect(saveReadingState(state)).toBe(true);
    const json = localStorage.getItem(READING_STATE_KEY)!;
    expect(json.length).toBeLessThan(1500);
    expect(json).not.toContain(text);
    expect(loadReadingState()).toEqual(state);
    expect(parseReadingState(json)).toEqual(state);
  });

  it.each([null, [], 42, "{", { version: 2 }, { positions: {}, bookmarks: [] }])("safely rejects malformed or unknown schema %j", raw => {
    expect(parseReadingState(raw)).toEqual(emptyReadingState());
  });

  it("does not read inherited schema fields or custom prototypes", () => {
    expect(parseReadingState(Object.create({ version: 1, bookmarks: [] }))).toEqual(emptyReadingState());
    expect(parseReadingState(new Date())).toEqual(emptyReadingState());
  });

  it("ignores prototype keys and reconstructs document keys from safe references", () => {
    const state = putReadingPosition(emptyReadingState(), reference, source, view);
    const entry = Object.values(state.positions)[0];
    const raw = JSON.parse(JSON.stringify({ version: 1, positions: { attacker: entry }, bookmarks: [] })) as Record<string, unknown>;
    const positions = raw.positions as Record<string, unknown>;
    Object.defineProperty(positions, "__proto__", { enumerable: true, value: { polluted: true } });
    Object.defineProperty(positions, "constructor", { enumerable: true, value: entry });
    expect(parseReadingState(raw)).toEqual(state);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("rejects invalid anchor, text hash, lengths and timestamps rather than trusting unbounded values", () => {
    const state = putReadingPosition(emptyReadingState(), reference, source, view);
    const entry = Object.values(state.positions)[0];
    for (const patch of [{ textLength: NaN }, { textLength: 1e20 }, { updatedAt: Infinity }, { updatedAt: -1 }, { textHash: "not-a-hash" }, { anchor: { ...entry.position.anchor, line: 0 } }, { anchor: { ...entry.position.anchor, offset: source.length + 1 } }, { anchor: { ...entry.position.anchor, context: "x".repeat(161) } }]) {
      expect(parseReadingState({ version: 1, positions: { unsafe: { ...entry, position: { ...entry.position, ...patch } } } }).positions).toEqual({});
    }
  });

  it("rejects a position with a malformed optional preview anchor while allowing absent values", () => {
    const state = putReadingPosition(emptyReadingState(), reference, source, view);
    const entry = Object.values(state.positions)[0];
    const valid = captureReadingAnchor(source, source.indexOf("Second"));
    for (const previewAnchor of [null, [], "anchor", { ...valid, offset: source.length + 1 }, { ...valid, line: NaN }, { ...valid, context: "a".repeat(161) }, { ...valid, context: "line\nbreak" }]) {
      expect(parseReadingState({ version: 1, positions: { invalid: { ...entry, position: { ...entry.position, previewAnchor } } } }).positions).toEqual({});
    }
    expect(parseReadingState({ version: 1, positions: { valid: { ...entry, position: { ...entry.position, previewAnchor: undefined } } } })).toEqual(state);
  });

  it("skips malformed bookmarks, duplicate IDs and duplicate file lines", () => {
    const { state, bookmark } = addReadingBookmark(emptyReadingState(), reference, source, 0);
    const raw = { version: 1, positions: {}, bookmarks: [bookmark, { ...bookmark, id: "other" }, { ...bookmark, anchor: { ...bookmark.anchor, line: 2 } }, { ...bookmark, id: "__proto__" }, { ...bookmark, id: "bad-id", createdAt: NaN }, { ...bookmark, id: "bad-context", anchor: { ...bookmark.anchor, context: "line\nbreak" } }] };
    expect(parseReadingState(raw)).toEqual(state);
  });

  it("retains bounded labels and caps parsed bookmark collections", () => {
    const bookmark = addReadingBookmark(emptyReadingState(), reference, source, 0).bookmark;
    const bookmarks = Array.from({ length: 400 }, (_, index) => ({ ...bookmark, id: `bookmark-${index}`, anchor: { ...bookmark.anchor, line: index + 1 }, label: "a".repeat(500) }));
    const result = parseReadingState({ version: 1, positions: {}, bookmarks });
    expect(result.bookmarks).toHaveLength(200);
    expect(result.bookmarks.every(item => item.label.length === 80)).toBe(true);
  });

  it("rejects JSON over 1 MiB including encoded multibyte strings", () => {
    expect(parseReadingState(" ".repeat(READING_STATE_LIMITS.jsonBytes + 1))).toEqual(emptyReadingState());
    const json = JSON.stringify({ version: 1, ignored: "甲".repeat(READING_STATE_LIMITS.jsonBytes / 2), positions: {}, bookmarks: [] });
    expect(json.length).toBeLessThan(READING_STATE_LIMITS.jsonBytes);
    expect(parseReadingState(json)).toEqual(emptyReadingState());
  });

  it("returns false without writing when a valid bounded collection still exceeds the total byte budget", () => {
    const longRoot = "C:/" + "甲".repeat(3900);
    let state = emptyReadingState();
    for (let index = 0; index < 200; index++) state = addReadingBookmark(state, { root: longRoot, path: `doc-${index}.md` }, "line", 0).state;
    const setItem = vi.fn();
    expect(saveReadingState(state, { setItem })).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("loads safely and reports failed persistence when a storage API throws", () => {
    expect(loadReadingState({ getItem: () => { throw new Error("denied"); } })).toEqual(emptyReadingState());
    expect(saveReadingState(emptyReadingState(), { setItem: () => { throw new Error("quota"); } })).toBe(false);
  });

  it("does not throw when the browser localStorage property itself is inaccessible", () => {
    const denied = vi.spyOn(globalThis, "localStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
    expect(loadReadingState()).toEqual(emptyReadingState());
    expect(saveReadingState(emptyReadingState())).toBe(false);
    denied.mockRestore();
  });

  it("catches hostile object getters and leaves ordinary records intact", () => {
    expect(parseReadingState({ version: 1, get positions() { throw new Error("getter"); } })).toEqual(emptyReadingState());
    const state = putReadingPosition(emptyReadingState(), reference, source, view);
    expect(parseReadingState(persisted(state))).toEqual(state);
  });
});

describe("reading positions and Windows path identity", () => {
  it("deduplicates Windows path casing and separator differences without trusting a supplied id", () => {
    const first = putReadingPosition(emptyReadingState(), reference, source, view);
    const second = putReadingPosition(first, documentReference("c:/DOCS/", "./GUIDE.md"), source, { ...view, previewScrollTop: 100 });
    expect(Object.keys(second.positions)).toHaveLength(1);
    expect(getReadingPosition(second, reference)?.view.previewScrollTop).toBe(100);
    expect(getReadingPosition(second, documentReference("C:\\DOCS", "guide.md"))?.view.previewScrollTop).toBe(100);
    expect(getReadingPosition(first, reference)?.view.previewScrollTop).toBe(640);
  });

  it("canonicalizes drive roots and UNC shares for lookup", () => {
    const refs = [{ root: "C:\\", path: "GUIDE.md" }, { root: "\\\\Server\\Share\\Docs", path: "Folder\\GUIDE.md" }];
    for (const ref of refs) {
      const state = putReadingPosition(emptyReadingState(), ref, source, view);
      expect(getReadingPosition(state, { root: ref.root.toLowerCase(), path: ref.path.toLowerCase() })?.view).toEqual(view);
      expect(readingDocumentId(ref.root, ref.path)).toBe(readingDocumentId(ref.root.toLowerCase(), ref.path.toLowerCase()));
    }
  });

  it("does not collapse case-sensitive non-Windows roots or different workspaces", () => {
    let state = putReadingPosition(emptyReadingState(), { root: "/docs", path: "Guide.md" }, source, view);
    state = putReadingPosition(state, { root: "/docs", path: "guide.md" }, source, view);
    state = putReadingPosition(state, { root: "C:/other", path: "guide.md" }, source, view);
    expect(Object.keys(state.positions)).toHaveLength(3);
  });

  it.each(["../secret.md", "dir/../guide.md", "/absolute.md", "C:\\outside.md", "C:outside.md", "\\\\server\\share\\file.md", "file\u0000.md", "", "./", "bad:file.md", "__proto__/file.md"])("rejects unsafe relative path %j", path => {
    const state = emptyReadingState();
    const ref = { root: "C:/Docs", path };
    expect(putReadingPosition(state, ref, source, view)).toBe(state);
    expect(getReadingPosition(state, ref)).toBeNull();
    expect(readingDocumentId(ref.root, ref.path)).toBeNull();
    expect(() => addReadingBookmark(state, ref, source, 0)).toThrow(TypeError);
    const valid = Object.values(putReadingPosition(state, reference, source, view).positions)[0];
    expect(parseReadingState({ version: 1, positions: { hostile: { ...valid, ...ref } } }).positions).toEqual({});
  });

  it("keeps only 200 recent position records without removing bookmarks", () => {
    const now = vi.spyOn(Date, "now");
    let state = addReadingBookmark(emptyReadingState(), reference, source, 0).state;
    for (let index = 0; index <= 200; index++) {
      now.mockReturnValue(index);
      state = putReadingPosition(state, { root: reference.root, path: `doc-${index}.md` }, source, view);
    }
    expect(Object.keys(state.positions)).toHaveLength(200);
    expect(getReadingPosition(state, { root: reference.root, path: "doc-0.md" })).toBeNull();
    expect(getReadingPosition(state, { root: reference.root, path: "doc-200.md" })?.updatedAt).toBe(200);
    expect(state.bookmarks).toHaveLength(1);
  });

  it("keeps the latest new position when several updates share a timestamp", () => {
    vi.spyOn(Date, "now").mockReturnValue(100);
    let state = emptyReadingState();
    for (let index = 0; index <= 200; index++) state = putReadingPosition(state, { root: reference.root, path: `doc-${index}.md` }, source, view);
    expect(getReadingPosition(state, { root: reference.root, path: "doc-200.md" })).not.toBeNull();
    expect(getReadingPosition(state, { root: reference.root, path: "doc-0.md" })).toBeNull();
  });

  it("chooses the newest normalized duplicate position while parsing", () => {
    const position = captureReadingPosition(source, view);
    const state = parseReadingState({ version: 1, positions: { first: { ...reference, position: { ...position, updatedAt: 10 } }, second: { root: "c:/DOCS", path: "GUIDE.md", position: { ...position, updatedAt: 20 } } } });
    expect(Object.keys(state.positions)).toHaveLength(1);
    expect(getReadingPosition(state, reference)?.updatedAt).toBe(20);
  });
});

describe("bookmark lifecycle and path changes", () => {
  it("uses a local stable ID and deduplicates bookmarks at different columns on the same file line", () => {
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000001");
    const first = addReadingBookmark(emptyReadingState(), reference, source, 6, "读取第一段");
    expect(first.bookmark.id).toBe("00000000-0000-4000-8000-000000000001");
    const duplicate = addReadingBookmark(first.state, { root: "c:/docs", path: "GUIDE.md" }, source, 9, "different");
    expect(duplicate.state).toBe(first.state);
    expect(duplicate.bookmark).toBe(first.bookmark);
  });

  it("provides collision-safe IDs when crypto is unavailable or throws", () => {
    vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => { throw new Error("unavailable"); });
    vi.spyOn(Date, "now").mockReturnValue(100);
    vi.spyOn(Math, "random").mockReturnValue(0.25);
    const first = addReadingBookmark(emptyReadingState(), reference, source, 0);
    const second = addReadingBookmark(first.state, reference, source, 6);
    expect(first.bookmark.id).toMatch(/^bookmark-/);
    expect(second.bookmark.id).not.toBe(first.bookmark.id);
    expect(parseReadingState(persisted(second.state))).toEqual(second.state);
  });

  it("deduplicates a bookmark after inserted lines move its actual target", () => {
    const text = "heading\nreading paragraph\nend";
    const first = addReadingBookmark(emptyReadingState(), reference, text, text.indexOf("reading"));
    const changed = "extra heading\n" + text;
    const duplicate = addReadingBookmark(first.state, reference, changed, changed.indexOf("reading"));
    expect(duplicate.state).toBe(first.state);
    expect(duplicate.bookmark.id).toBe(first.bookmark.id);
    expect(first.bookmark.anchor.line).toBe(2);
  });

  it("cleans and bounds bookmark names and provides a default for empty source lines", () => {
    const first = addReadingBookmark(emptyReadingState(), reference, source, 0, "  标题\n\t" + "长".repeat(100));
    expect(first.bookmark.label).toHaveLength(80);
    expect(first.bookmark.label).not.toMatch(/[\n\t]/);
    const blank = addReadingBookmark(first.state, reference, "first\n\nend", 6);
    expect(blank.bookmark.label).toBe("第 2 行");
  });

  it("throws at 200 bookmarks without silently dropping earlier bookmarks", () => {
    let state = emptyReadingState();
    for (let index = 0; index < 200; index++) state = addReadingBookmark(state, { root: reference.root, path: `doc-${index}.md` }, source, 0).state;
    expect(() => addReadingBookmark(state, reference, source, 0)).toThrow(RangeError);
    expect(state.bookmarks).toHaveLength(200);
    expect(addReadingBookmark(state, { root: reference.root, path: "doc-0.md" }, source, 0).state).toBe(state);
  });

  it("renames and removes one bookmark without mutating saved positions or the original state", () => {
    let state = putReadingPosition(emptyReadingState(), reference, source, view);
    const first = addReadingBookmark(state, reference, source, 0, "original");
    state = first.state;
    const renamed = renameReadingBookmark(state, first.bookmark.id, "renamed");
    expect(renamed.bookmarks[0].label).toBe("renamed");
    expect(state.bookmarks[0].label).toBe("original");
    expect(renamed.positions).toBe(state.positions);
    expect(renameReadingBookmark(state, "missing", "rename")).toBe(state);
    expect(renameReadingBookmark(state, first.bookmark.id, "  ")).toBe(state);
    const removed = removeReadingBookmark(renamed, first.bookmark.id);
    expect(removed.bookmarks).toHaveLength(0);
    expect(removed.positions).toBe(state.positions);
    expect(removeReadingBookmark(state, "missing")).toBe(state);
  });

  it("renames a file or directory subtree in the same root while preserving anchors and history", () => {
    const refs = [{ root: "C:/Docs", path: "folder/a.md" }, { root: "C:/Docs", path: "folder/deep/b.md" }, { root: "C:/Docs", path: "folder-other/c.md" }, { root: "C:/Other", path: "folder/a.md" }];
    let state = emptyReadingState();
    for (const ref of refs) {
      state = putReadingPosition(state, ref, source, view);
      state = addReadingBookmark(state, ref, source, 0).state;
    }
    const renamed = remapReadingPath(state, "c:\\DOCS", "FOLDER", "archive");
    expect(getReadingPosition(renamed, { root: "C:/Docs", path: "archive/a.md" })?.view).toEqual(view);
    expect(getReadingPosition(renamed, { root: "C:/Docs", path: "archive/deep/b.md" })?.view).toEqual(view);
    expect(getReadingPosition(renamed, refs[2])).not.toBeNull();
    expect(getReadingPosition(renamed, refs[3])).not.toBeNull();
    expect(renamed.bookmarks.map(bookmark => bookmark.path)).toEqual(["archive/a.md", "archive/deep/b.md", "folder-other/c.md", "folder/a.md"]);
    expect(renamed.bookmarks[0].anchor).toBe(state.bookmarks[0].anchor);
    expect(getReadingPosition(state, refs[0])).not.toBeNull();
    const fileRenamed = remapReadingPath(renamed, "C:/Docs", "archive/a.md", "archive/new.md");
    expect(getReadingPosition(fileRenamed, { root: "C:/Docs", path: "archive/new.md" })).not.toBeNull();
    expect(getReadingPosition(fileRenamed, { root: "C:/Docs", path: "archive/deep/b.md" })).not.toBeNull();
  });

  it("resolves position and same-line bookmark collisions when paths converge", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(10);
    let state = putReadingPosition(emptyReadingState(), { root: reference.root, path: "old.md" }, source, view);
    state = addReadingBookmark(state, { root: reference.root, path: "old.md" }, source, 0).state;
    now.mockReturnValue(20);
    state = putReadingPosition(state, { root: reference.root, path: "new.md" }, source, { ...view, previewScrollTop: 100 });
    state = addReadingBookmark(state, { root: reference.root, path: "new.md" }, source, 0).state;
    const renamed = remapReadingPath(state, reference.root, "old.md", "new.md");
    expect(Object.keys(renamed.positions)).toHaveLength(1);
    expect(getReadingPosition(renamed, { root: reference.root, path: "new.md" })?.view.previewScrollTop).toBe(100);
    expect(renamed.bookmarks).toHaveLength(1);
  });

  it("removes only matching file/subtree records, including a case-insensitive UNC root", () => {
    const refs = [{ root: "\\\\Server\\Share", path: "folder/a.md" }, { root: "\\\\Server\\Share", path: "folder/deep/b.md" }, { root: "\\\\Server\\Share", path: "folder-other/c.md" }, { root: "\\\\Server\\Other", path: "folder/a.md" }];
    let state = emptyReadingState();
    for (const ref of refs) {
      state = putReadingPosition(state, ref, source, view);
      state = addReadingBookmark(state, ref, source, 0).state;
    }
    const removed = removeReadingPath(state, "\\\\server\\SHARE", "FOLDER");
    expect(Object.keys(removed.positions)).toHaveLength(2);
    expect(removed.bookmarks).toHaveLength(2);
    expect(getReadingPosition(removed, refs[2])).not.toBeNull();
    expect(getReadingPosition(removed, refs[3])).not.toBeNull();
    expect(state.bookmarks).toHaveLength(4);
  });

  it("does not interpret removing a workspace as deleting its saved records", () => {
    const state = addReadingBookmark(putReadingPosition(emptyReadingState(), reference, source, view), reference, source, 0).state;
    expect(removeReadingPath(state, reference.root, "")).toBe(state);
    expect(remapReadingPath(state, reference.root, "guide.md", "../unsafe.md")).toBe(state);
    expect(remapReadingPath(state, reference.root, "GUIDE.md", "guide.md")).toBe(state);
  });
});
