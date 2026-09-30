import { describe, expect, it, vi } from "vitest";
import { MemoryStorageProvider } from "../storage/memory";
import { isSearchablePath, relocateSearchHit, searchText, searchWorkspace } from "./workspaceSearch";

const roots = [{ root: "one", name: "One" }];
function run(initial: Record<string, string>, options: Partial<Parameters<typeof searchWorkspace>[0]> = {}) {
  const provider = new MemoryStorageProvider(initial);
  return searchWorkspace({ roots, providerFor: () => provider, query: "needle", ...options });
}
describe("workspace full-text search", () => {
  it("searches literal syntax without treating it as a regex", () => {
    const text = "a+b[0] aab0 A+B[0]";
    expect(searchText(text, "a+b[0]")).toHaveLength(2);
    expect(searchText(text, "a+b[0]", true)).toHaveLength(1);
  });
  it("retains UTF-16 offsets and correct LF line/column for Chinese and emoji", () => {
    const text = "İ 😀\n甲😀needle\nneedle";
    const hits = searchText(text, "needle");
    expect(hits[0]).toEqual({ from: 8, to: 14, line: 2, column: 4 });
    expect(hits[1]).toEqual({ from: 15, to: 21, line: 3, column: 1 });
    expect(text.slice(hits[0].from, hits[0].to)).toBe("needle");
  });
  it("handles repeated and multiline literal matches", () => {
    expect(searchText("x\nx\nx", "x").map(x => x.line)).toEqual([1, 2, 3]);
    expect(searchText("x\nx\nx", "x\nx")).toEqual([{ from: 0, to: 3, line: 1, column: 1 }]);
  });
  it("includes ordinary text/source names and excludes known binary extensions", () => {
    for (const name of ["a.md", "b.py", "LICENSE", "Dockerfile", "foo", ".env", "x.json"]) expect(isSearchablePath(name)).toBe(true);
    for (const name of ["x.png", "x.exe", "x.pdf", "x.zip"]) expect(isSearchablePath(name)).toBe(false);
  });
  it("searches nested files in all roots and keeps same relative paths separate", async () => {
    const one = new MemoryStorageProvider({ "deep/a.md": "needle", "a.txt": "no" });
    const two = new MemoryStorageProvider({ "deep/a.md": "NEEDLE" });
    const report = await searchWorkspace({ roots: [...roots, { root: "two", name: "Two" }], providerFor: root => root === "one" ? one : two, query: "needle" });
    expect(report.hits.map(x => x.label)).toEqual(["One/deep/a.md", "Two/deep/a.md"]);
    expect(report.files).toBe(3);
  });
  it("searches draft text once, including a buffer whose file was deleted", async () => {
    const report = await run({ "a.md": "needle disk", "b.md": "disk" }, { buffers: [
      { workspaceRoot: "one", path: "a.md", text: "draft needle" },
      { workspaceRoot: "one", path: "gone.md", text: "needle deleted" },
    ] });
    expect(report.hits).toHaveLength(2);
    expect(report.hits.every(x => x.draft)).toBe(true);
    expect(report.hits[0].snippet).toBe("draft needle");
    expect(report.files).toBe(3);
  });
  it("normalizes Windows roots/path identities without duplicate disk/buffer hits", async () => {
    const report = await run({ "a.md": "needle disk" }, { roots: [{ root: "D:/Work", name: "Work" }], buffers: [{ workspaceRoot: "d:\\work", path: "A.md", text: "needle draft" }] });
    expect(report.hits).toHaveLength(1);
    expect(report.hits[0].draft).toBe(true);
  });
  it("does not read generated directories or binary files", async () => {
    const provider = new MemoryStorageProvider({ "node_modules/a.md": "needle", ".git/a.md": "needle", "dist/a.md": "needle", "a.png": "needle", "a.md": "needle" });
    const listing = vi.spyOn(provider, "listDirectoryLimited");
    const read = vi.spyOn(provider, "readFileLimited");
    const report = await searchWorkspace({ roots, providerFor: () => provider, query: "needle" });
    expect(report.hits).toHaveLength(1);
    expect(listing).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
    expect(report.skipped).toBe(4);
  });
  it("rejects binary contents even behind a text extension", async () => {
    const report = await run({ "a.md": "needle\0binary", "b.txt": "needle\x01\x02\x03" });
    expect(report.hits).toHaveLength(0);
    expect(report.skipped).toBe(2);
  });
  it("shows bounded listing truncation and caps result/file count", async () => {
    const report = await run({ "a.md": "needle needle", "b.md": "needle", "c.md": "needle" }, { limits: { perDirectory: 2, hits: 1 } });
    expect(report.hits).toHaveLength(1);
    expect(report.limits.join(" ")).toContain("单目录");
    expect(report.limits.join(" ")).toContain("结果上限");
    const files = await run({ "a.md": "none", "b.md": "needle" }, { limits: { files: 1 } });
    expect(files.files).toBe(1); expect(files.limits.join(" ")).toContain("文件上限");
  });
  it("bounds directory/entry traversal independently of text file count", async () => {
    const report = await run({ "a/a.md": "needle", "b/b.md": "needle", "c/c.md": "needle" }, { limits: { directories: 1 } });
    expect(report.hits).toHaveLength(0);
    expect(report.limits.join(" ")).toContain("目录");
    const entries = await run({ "a.png": "", "b.png": "", "c.md": "needle" }, { limits: { entries: 1 } });
    expect(entries.hits).toHaveLength(0); expect(entries.limits.length).toBeGreaterThan(0);
  });
  it("skips overlarge files without reading and reserves total byte budget", async () => {
    const provider = new MemoryStorageProvider({ "a.md": "needle".repeat(20), "b.md": "needle", "c.md": "needle" });
    const read = vi.spyOn(provider, "readFileLimited");
    const report = await searchWorkspace({ roots, providerFor: () => provider, query: "needle", limits: { fileBytes: 8, totalBytes: 10 } });
    expect(read).toHaveBeenCalledTimes(1); expect(read).toHaveBeenCalledWith("b.md", 6);
    expect(report.bytes).toBe(7); expect(report.skipped).toBe(2);
  });
  it("reserves failed/growing reads so repeated errors cannot bypass total budget", async () => {
    const provider = new MemoryStorageProvider({ "a.md": "needle", "b.md": "needle" });
    vi.spyOn(provider, "readFileLimited").mockRejectedValue(new Error("grew"));
    const report = await searchWorkspace({ roots, providerFor: () => provider, query: "needle", limits: { totalBytes: 8 } });
    expect(provider.readFileLimited).toHaveBeenCalledTimes(1); expect(report.bytes).toBe(7);
    expect(report.hits).toHaveLength(0);
  });
  it("searches bounded GBK/UTF-16 source bytes even when decoded UTF-8 expands", async () => {
    for (const encoding of ["gbk", "utf-16le"]) {
      const provider = new MemoryStorageProvider();
      vi.spyOn(provider, "listDirectoryLimited").mockResolvedValue({ entries: [{ name: "a.md", path: "a.md", kind: "file", size: 4 }], truncated: false });
      vi.spyOn(provider, "readFileLimited").mockResolvedValue({ path: "a.md", text: "中文", encoding, eol: "lf", mtimeMs: 1 });
      // Two CJK characters: four source bytes without BOM, six bytes after UTF-8 encoding.
      const report = await searchWorkspace({ roots, providerFor: () => provider, query: "中文", limits: { fileBytes: 4 } });
      expect(report.hits).toHaveLength(1); expect(report.skipped).toBe(0); expect(report.bytes).toBe(5);
      expect(provider.readFileLimited).toHaveBeenCalledWith("a.md", 4);
    }
  });
  it("continues past unreadable entries and reports a capped list of examples", async () => {
    const initial = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`${i}.md`, "needle"]));
    const provider = new MemoryStorageProvider(initial);
    vi.spyOn(provider, "readFileLimited").mockRejectedValue(new Error("denied"));
    const report = await searchWorkspace({ roots, providerFor: () => provider, query: "needle" });
    expect(report.skipped).toBe(20); expect(report.skippedExamples).toHaveLength(12);
  });
  it("reports unavailable directories/roots", async () => {
    const provider = new MemoryStorageProvider();
    vi.spyOn(provider, "listDirectoryLimited").mockRejectedValue(new Error("denied"));
    expect((await searchWorkspace({ roots, providerFor: () => provider, query: "needle" })).skipped).toBe(1);
    expect((await searchWorkspace({ roots, providerFor: () => null, query: "needle" })).skipped).toBe(1);
  });
  it("cancels before scanning and after asynchronous listing/read without stale hits", async () => {
    const controller = new AbortController(); controller.abort();
    expect((await run({ "a.md": "needle" }, { signal: controller.signal })).cancelled).toBe(true);
    const later = new AbortController(); const provider = new MemoryStorageProvider({ "a.md": "needle" });
    const original = provider.listDirectoryLimited.bind(provider);
    vi.spyOn(provider, "listDirectoryLimited").mockImplementation(async (...args) => { const batch = await original(...args); later.abort(); return batch; });
    const read = vi.spyOn(provider, "readFileLimited");
    const report = await searchWorkspace({ roots, providerFor: () => provider, query: "needle", signal: later.signal });
    expect(report.cancelled).toBe(true); expect(read).not.toHaveBeenCalled();
    const during = new AbortController(); const other = new MemoryStorageProvider({ "a.md": "needle" });
    const originalRead = other.readFileLimited.bind(other);
    vi.spyOn(other, "readFileLimited").mockImplementation(async (...args) => { const file = await originalRead(...args); during.abort(); return file; });
    const done = await searchWorkspace({ roots, providerFor: () => other, query: "needle", signal: during.signal });
    expect(done.cancelled).toBe(true); expect(done.hits).toHaveLength(0);
  });
  it("relocates stale offsets in the current buffer and rejects removed matches", async () => {
    const hit = (await run({ "a.md": "needle" })).hits[0];
    expect(relocateSearchHit("prefix needle", hit, "needle", false)).toMatchObject({ from: 7, to: 13 });
    expect(relocateSearchHit("removed", hit, "needle", false)).toBeNull();
  });
  it("rejects overlong queries and keeps blank queries idle", async () => {
    expect((await run({ "a.md": "needle" }, { query: "" })).files).toBe(0);
    await expect(run({}, { query: "x".repeat(257) })).rejects.toThrow("256");
  });
});
