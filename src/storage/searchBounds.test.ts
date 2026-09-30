import { describe, expect, it, vi } from "vitest";
const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
import { MemoryStorageProvider } from "./memory";
import { TauriStorageProvider } from "./tauri";

describe("search-only storage contracts", () => {
  it("maps bounded commands/arguments without changing normal tree APIs", async () => {
    invokeMock.mockImplementation(async (command, args) => command === "open_workspace" ? { root: args.root, name: "root" } : command === "list_directory_limited" ? { entries: [], truncated: true } : { text: "x" });
    const provider = new TauriStorageProvider(); await provider.openWorkspace("D:/root");
    expect(await provider.listDirectoryLimited("docs", 100)).toEqual({ entries: [], truncated: true });
    expect(invokeMock).toHaveBeenLastCalledWith("list_directory_limited", { root: "D:/root", path: "docs", limit: 100 });
    await provider.readFileLimited("docs/a.md", 1024);
    expect(invokeMock).toHaveBeenLastCalledWith("read_file_limited", { root: "D:/root", path: "docs/a.md", maxBytes: 1024 });
  });
  it("bounds memory listings at collection and measures UTF-8 bytes", async () => {
    const provider = new MemoryStorageProvider({ "a.md": "😀中文", "b.md": "b", "c.md": "c" });
    const batch = await provider.listDirectoryLimited("", 2);
    expect(batch.entries).toHaveLength(2); expect(batch.truncated).toBe(true);
    expect(batch.entries[0].size).toBe(10);
    expect(await provider.listDirectory("" )).toHaveLength(3);
    await expect(provider.readFileLimited("a.md", 9)).rejects.toThrow("上限");
    expect((await provider.readFileLimited("a.md", 10)).text).toBe("😀中文");
    await expect(provider.listDirectoryLimited("", 0)).rejects.toThrow();
    await expect(provider.listDirectoryLimited("", 1001)).rejects.toThrow();
    await expect(provider.readFileLimited("a.md", 1_048_577)).rejects.toThrow();
  });
});
