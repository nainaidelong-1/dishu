import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryArchiveBackend, DocumentArchive } from "./documentArchive";
import type { OpenFileState } from "./useWorkspace";
import { useDocumentArchive } from "./useDocumentArchive";

function file(changes: Partial<OpenFileState> = {}): OpenFileState {
  return { workspaceRoot: "D:/notes", path: "topic.md", text: "edited", baselineText: "disk", encoding: "utf-8", baselineEncoding: "utf-8",
    eol: "lf", baselineEol: "lf", mtimeMs: 1, ...changes };
}
function fixture(initial: OpenFileState[] = [file()]) {
  const archive = new DocumentArchive(createMemoryArchiveBackend());
  const hook = renderHook(({ documents }) => useDocumentArchive(archive, "owner", documents), { initialProps: { documents: initial } });
  return { ...hook, archive };
}
afterEach(() => vi.useRealTimers());

describe("useDocumentArchive", () => {
  it("debounces typing and skips unchanged backups on repeated flush", async () => {
    vi.useFakeTimers();
    const { result, archive, rerender } = fixture();
    const backup = vi.spyOn(archive, "backup");
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    rerender({ documents: [file({ text: "newer" })] });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(backup).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(backup).toHaveBeenCalledTimes(1);
    expect((await archive.snapshot()).drafts[0].text).toBe("newer");
    await act(async () => { await result.current.flush(); });
    expect(backup).toHaveBeenCalledTimes(1);
  });

  it("backs up encoding-only and EOL-only edits", async () => {
    const { result, archive, rerender } = fixture([file({ text: "disk", encoding: "gbk" })]);
    await act(async () => { await result.current.flush(); });
    expect((await archive.snapshot()).drafts[0].encoding).toBe("gbk");
    rerender({ documents: [file({ text: "disk", eol: "crlf" })] });
    await act(async () => { await result.current.flush(); });
    expect((await archive.snapshot()).drafts[0].eol).toBe("crlf");
  });

  it("discards only this owner's selected draft and does not re-back it up on a queued flush", async () => {
    const { result, archive } = fixture();
    await act(async () => { await result.current.flush(); });
    await archive.backup("other", file({ text: "other window" }));
    await act(async () => {
      await result.current.discard([{ workspaceRoot: "D:/notes", path: "topic.md" }]);
      await result.current.flush();
    });
    expect((await archive.snapshot()).drafts.map(row => row.owner)).toEqual(["other"]);
  });

  it("backs up a new edit after an explicitly discarded value", async () => {
    const { result, archive, rerender } = fixture();
    await act(async () => { await result.current.flush(); await result.current.discard([{ workspaceRoot: "D:/notes", path: "topic.md" }]); });
    rerender({ documents: [file({ text: "new edit" })] });
    await act(async () => { await result.current.flush(); });
    expect((await archive.snapshot()).drafts[0].text).toBe("new edit");
  });

  it("forgets discard suppression after closing and reopening the same file", async () => {
    const { result, archive, rerender } = fixture();
    await act(async () => { await result.current.flush(); await result.current.discard([{ workspaceRoot: "D:/notes", path: "topic.md" }]); });
    rerender({ documents: [] });
    rerender({ documents: [file()] });
    await act(async () => { await result.current.flush(); });
    expect((await archive.snapshot()).drafts[0].text).toBe("edited");
  });

  it("removes suppression when discard cleanup fails, allowing the unchanged editor to be backed up", async () => {
    const { result, archive } = fixture();
    const cleanup = vi.spyOn(archive, "clearDraft").mockRejectedValueOnce(new Error("cleanup failed"));
    await act(async () => { await expect(result.current.discard([{ workspaceRoot: "D:/notes", path: "topic.md" }])).rejects.toThrow("cleanup failed"); });
    cleanup.mockRestore();
    await act(async () => { await result.current.flush(); });
    expect((await archive.snapshot()).drafts[0].text).toBe("edited");
  });

  it("records saved versions after pending backups, clearing the successfully saved draft", async () => {
    const { result, archive, rerender } = fixture();
    await act(async () => {
      const flush = result.current.flush();
      await result.current.saved(file(), file({ baselineText: "edited" }));
      await flush;
    });
    rerender({ documents: [file({ baselineText: "edited" })] });
    await act(async () => { await result.current.flush(); });
    const state = await archive.snapshot();
    expect(state.drafts).toHaveLength(0);
    expect(state.versions.map(row => row.text)).toEqual(["edited", "disk"]);
  });

  it("retains an edit made while an older version was saved", async () => {
    const { result, archive, rerender } = fixture();
    rerender({ documents: [file({ text: "newer" })] });
    await act(async () => { await result.current.flush(); await result.current.saved(file(), file({ baselineText: "edited" })); });
    expect((await archive.snapshot()).drafts[0].text).toBe("newer");
  });

  it("surfaces a failed write and retries without a stuck queue", async () => {
    const { result, archive } = fixture();
    const backup = vi.spyOn(archive, "backup").mockRejectedValueOnce(new Error("full"));
    await act(async () => { await expect(result.current.flush()).rejects.toThrow("full"); });
    expect(result.current.error).toContain("full");
    await act(async () => { await result.current.flush(); });
    expect(backup).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBe("");
    await waitFor(() => expect(result.current.state.drafts).toHaveLength(1));
  });

  it("flushes a backgrounded document through visibilitychange", async () => {
    const { archive } = fixture();
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect((await archive.snapshot()).drafts[0].text).toBe("edited");
  });
});
