import { describe, expect, it, vi } from "vitest";
import { ARCHIVE_LIMITS, ArchiveError, DocumentArchive, createIndexedDbArchiveBackend, createMemoryArchiveBackend, emptyArchiveState,
  type ArchiveBackend, type DocumentDraft, type DocumentVersion } from "./documentArchive";
import { DEFAULT_DOCUMENT_VIEW } from "./documentTabs";
import type { OpenFileState } from "./useWorkspace";

function document(changes: Partial<OpenFileState> = {}): OpenFileState {
  return { workspaceRoot: "D:/notes", path: "topic.md", text: "unsaved", baselineText: "original", baselineEncoding: "utf-8",
    encoding: "utf-8", eol: "lf", mtimeMs: 12, ...changes };
}
function fixture(backend: ArchiveBackend = createMemoryArchiveBackend()) {
  let id = 0;
  let time = 100;
  return { backend, archive: new DocumentArchive(backend, { now: () => time++, id: () => `id-${id++}` }) };
}
function draft(owner: string, changes: Partial<DocumentDraft> = {}): DocumentDraft {
  return { id: owner, owner, root: "D:/notes", path: `${owner}.md`, text: "unsaved", baselineText: "original", baselineEncoding: "utf-8",
    encoding: "utf-8", eol: "lf", mtimeMs: 12, updatedAt: 1, ...changes };
}
function version(id: string, changes: Partial<DocumentVersion> = {}): DocumentVersion {
  return { id, root: "D:/notes", path: "topic.md", text: id, encoding: "utf-8", eol: "lf", createdAt: 1, kind: "saved", ...changes };
}

describe("document archive", () => {
  it("backs up complete dirty document state and restores it through a fresh client", async () => {
    const { archive, backend } = fixture();
    const source = document({ encoding: "gbk", eol: "crlf", text: "草稿" });
    await archive.backup("window-a", source);
    const restored = await new DocumentArchive(backend).snapshot();
    expect(restored.drafts).toEqual([expect.objectContaining({ owner: "window-a", root: source.workspaceRoot, path: source.path,
      text: "草稿", baselineText: "original", encoding: "gbk", baselineEncoding: "utf-8", eol: "crlf", mtimeMs: 12, updatedAt: 100 })]);
  });

  it("keeps windows isolated and canonicalizes Windows paths", async () => {
    const { archive } = fixture();
    await archive.backup("a", document());
    await archive.backup("b", document({ text: "other window" }));
    await archive.backup("a", document({ workspaceRoot: "d:\\NOTES\\", path: "TOPIC.md", text: "newer" }));
    expect((await archive.snapshot()).drafts).toHaveLength(2);
    await archive.clearDraft("a", "D:/notes", "topic.md");
    expect((await archive.snapshot()).drafts.map(row => row.text)).toEqual(["other window"]);
  });

  it("removes only this owner's backup on clean state and retains encoding-only edits", async () => {
    const { archive } = fixture();
    await archive.backup("a", document());
    await archive.backup("b", document());
    await archive.backup("a", document({ text: "original" }));
    expect((await archive.snapshot()).drafts).toHaveLength(1);
    await archive.backup("a", document({ text: "original", encoding: "utf-16le" }));
    expect((await archive.snapshot()).drafts).toHaveLength(2);
  });

  it("retains EOL-only drafts and the saved baseline's actual line endings", async () => {
    const { archive } = fixture();
    const changed = document({ text: "original", baselineEol: "lf", eol: "crlf" });
    await archive.backup("a", changed);
    expect((await archive.snapshot()).drafts[0]).toMatchObject({ eol: "crlf", baselineEol: "lf" });
    await archive.recordSave("a", changed, { ...changed, baselineEol: "crlf" });
    expect((await archive.snapshot()).versions.map(row => row.eol)).toEqual(["crlf", "lf"]);
  });

  it("atomically archives old baseline and new save while retaining another window's draft", async () => {
    const { archive } = fixture();
    await archive.backup("a", document());
    await archive.backup("b", document({ text: "other" }));
    await archive.recordSave("a", document(), document({ baselineText: "unsaved", mtimeMs: 25 }));
    const state = await archive.snapshot();
    expect(state.versions.map(row => [row.text, row.kind])).toEqual([["unsaved", "saved"], ["original", "before-save"]]);
    expect(state.drafts.map(row => row.owner)).toEqual(["b"]);
  });

  it("does not clear a newer draft while a previous disk save was in flight", async () => {
    const { archive } = fixture();
    await archive.backup("a", document({ text: "typed during save" }));
    await archive.recordSave("a", document(), document({ baselineText: "unsaved" }));
    expect((await archive.snapshot()).drafts[0].text).toBe("typed during save");
  });

  it("deduplicates successive baselines and orders multiple saves even with the same clock", async () => {
    let id = 0;
    const archive = new DocumentArchive(createMemoryArchiveBackend(), { now: () => 42, id: () => String(id++) });
    await archive.recordSave("a", document(), document({ baselineText: "unsaved" }));
    await archive.recordSave("a", document({ text: "second", baselineText: "unsaved" }), document({ text: "second", baselineText: "second" }));
    await archive.recordSave("a", document({ text: "second", baselineText: "second" }), document({ text: "second", baselineText: "second" }));
    expect((await archive.versionsFor("d:\\notes", "TOPIC.md")).map(row => row.text)).toEqual(["second", "unsaved", "original"]);
  });

  it("records only location/view metadata in recent and closed items, with an explicit pop after successful reopening", async () => {
    const { archive } = fixture();
    const view = { ...DEFAULT_DOCUMENT_VIEW, sourceScrollTop: 150 };
    await archive.recordOpen("D:/notes", "one.md", view);
    await archive.recordOpen("d:\\NOTES", "ONE.md", view);
    await archive.recordClosed("D:/notes", "one.md", view);
    await archive.recordClosed("D:/notes", "two.md");
    const state = await archive.snapshot();
    expect(state.recent).toHaveLength(1);
    expect(state.closed).toHaveLength(2);
    expect(state.recent[0].view?.sourceScrollTop).toBe(150);
    expect(state.recent[0]).not.toHaveProperty("text");
    expect(state.closed[0]).not.toHaveProperty("text");
    expect((await archive.peekClosed())?.path).toBe("two.md");
    await archive.removeClosed(state.closed[0].id);
    expect((await archive.peekClosed())?.path).toBe("one.md");
  });

  it("serializes concurrent clients without lost updates and notifies subscribers", async () => {
    const { archive, backend } = fixture();
    const other = new DocumentArchive(backend);
    const listener = vi.fn();
    const unsubscribe = archive.subscribe(listener);
    await Promise.all([archive.backup("a", document()), other.backup("b", document()), other.recordOpen("D:/notes", "two.md")]);
    expect((await archive.snapshot()).drafts).toHaveLength(2);
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    await archive.clearDraft("a", "D:/notes", "topic.md");
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("does not let broken subscribers misreport successful writes as failures", async () => {
    const { archive } = fixture();
    archive.subscribe(() => { throw new Error("observer"); });
    await expect(archive.backup("a", document())).resolves.toBeUndefined();
    expect((await archive.snapshot()).drafts).toHaveLength(1);
  });

  it("bounds lists and histories, keeping the newest versions", async () => {
    const initial = emptyArchiveState();
    initial.versions = Array.from({ length: 35 }, (_, index) => version(String(index), { createdAt: index }));
    const { archive } = fixture(createMemoryArchiveBackend(initial));
    for (let index = 0; index < 110; index++) await archive.recordOpen("D:/notes", `${index}.md`);
    for (let index = 0; index < 35; index++) await archive.recordClosed("D:/notes", `${index}.md`);
    const state = await archive.snapshot();
    expect(state.recent).toHaveLength(ARCHIVE_LIMITS.recent);
    expect(state.recent[0].path).toBe("109.md");
    expect(state.closed).toHaveLength(ARCHIVE_LIMITS.closed);
    expect(state.versions).toHaveLength(ARCHIVE_LIMITS.versionsPerDocument);
    expect(state.versions[state.versions.length - 1]?.id).toBe("5");
  });

  it("refuses a new draft beyond the count budget without evicting existing drafts", async () => {
    const initial = emptyArchiveState();
    initial.drafts = Array.from({ length: ARCHIVE_LIMITS.drafts }, (_, index) => draft(`owner-${index}`));
    const { archive } = fixture(createMemoryArchiveBackend(initial));
    await expect(archive.backup("new", document())).rejects.toMatchObject({ code: "limit" });
    expect((await archive.snapshot()).drafts).toHaveLength(100);
  });

  it("rejects documents by UTF-8 bytes rather than character count", async () => {
    const { archive } = fixture();
    await expect(archive.backup("a", document({ text: "汉".repeat(Math.ceil(ARCHIVE_LIMITS.documentBytes / 3)) }))).rejects.toMatchObject({ code: "limit" });
    expect((await archive.snapshot()).drafts).toHaveLength(0);
  });

  it("prunes oldest history to meet the total byte budget while preserving drafts", async () => {
    const initial = emptyArchiveState();
    const large = "x".repeat(16 * 1024 * 1024);
    initial.versions = Array.from({ length: 4 }, (_, index) => version(String(index), { text: large, createdAt: index }));
    const { archive } = fixture(createMemoryArchiveBackend(initial));
    await archive.backup("a", document());
    const state = await archive.snapshot();
    expect(state.drafts).toHaveLength(1);
    expect(state.versions.map(row => row.id)).toEqual(["3", "2", "1"]);
  }, 20_000);

  it("surfaces quota failures and leaves old drafts unchanged", async () => {
    const { archive, backend } = fixture();
    await archive.backup("a", document());
    const failure: ArchiveBackend = { read: () => backend.read(), transact: async () => { throw new DOMException("full", "QuotaExceededError"); } };
    await expect(new DocumentArchive(failure).backup("a", document({ text: "new" }))).rejects.toThrow("存储空间不足");
    expect((await archive.snapshot()).drafts[0].text).toBe("unsaved");
  });

  it("keeps transaction failures atomic and allows later writes", async () => {
    const { archive, backend } = fixture();
    await archive.backup("a", document());
    await expect(backend.transact(state => { state.drafts.length = 0; throw new ArchiveError("stop"); })).rejects.toThrow("stop");
    await archive.recordOpen("D:/notes", "okay.md");
    expect((await archive.snapshot()).drafts).toHaveLength(1);
  });

  it("renames directory descendants across all records without touching similarly prefixed paths", async () => {
    const { archive } = fixture();
    const source = document({ path: "folder/topic.md" });
    await archive.backup("a", source);
    await archive.backup("b", source);
    await archive.recordSave("other", source, source);
    await archive.recordOpen("D:/notes", "folder/topic.md");
    await archive.recordOpen("D:/notes", "folder-two/topic.md");
    await archive.recordClosed("D:/notes", "folder/topic.md");
    await archive.renamePath("D:/notes", "folder", "moved");
    const state = await archive.snapshot();
    expect(state.drafts.every(row => row.path === "moved/topic.md")).toBe(true);
    expect(state.versions.every(row => row.path === "moved/topic.md")).toBe(true);
    expect(state.closed[0].path).toBe("moved/topic.md");
    expect(state.recent.map(row => row.path)).toContain("folder-two/topic.md");
  });

  it("does not overwrite a destination draft during rename collisions", async () => {
    const { archive } = fixture();
    await archive.backup("a", document({ path: "one.md" }));
    await archive.backup("a", document({ path: "two.md", text: "other" }));
    await expect(archive.renamePath("D:/notes", "one.md", "two.md")).rejects.toThrow("目标位置已有草稿");
    expect((await archive.snapshot()).drafts.map(row => row.path)).toEqual(["two.md", "one.md"]);
  });

  it("removes deleted paths from navigation, retaining drafts and history for recovery", async () => {
    const { archive } = fixture();
    await archive.backup("a", document());
    await archive.recordSave("b", document(), document());
    await archive.recordOpen("D:/notes", "topic.md");
    await archive.recordClosed("D:/notes", "topic.md");
    await archive.removePath("D:/notes", "topic.md");
    const state = await archive.snapshot();
    expect(state.recent).toHaveLength(0);
    expect(state.closed).toHaveLength(0);
    expect(state.drafts).toHaveLength(1);
    expect(state.versions).toHaveLength(2);
  });

  it("rejects unsafe references and mismatched save destinations", async () => {
    const { archive } = fixture();
    await expect(archive.backup("a", document({ path: "../outside.md" }))).rejects.toMatchObject({ code: "invalid" });
    await expect(archive.backup("bad\0owner", document())).rejects.toMatchObject({ code: "invalid" });
    await expect(archive.recordSave("a", document(), document({ path: "other.md" }))).rejects.toMatchObject({ code: "invalid" });
  });

  it("reports unavailable IndexedDB without silently falling back to volatile memory", async () => {
    const original = globalThis.indexedDB;
    vi.stubGlobal("indexedDB", undefined);
    try { await expect(new DocumentArchive(createIndexedDbArchiveBackend()).snapshot()).rejects.toThrow("不支持本地文档备份"); }
    finally { vi.stubGlobal("indexedDB", original); }
  });
});
