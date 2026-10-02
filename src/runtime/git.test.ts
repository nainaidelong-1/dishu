import { beforeEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { createGitRuntime, gitEntryLabel } from "./git";

beforeEach(() => { invoke.mockReset(); });
describe("read-only Git runtime", () => {
  it("browser mode explains the native requirement without invoking IPC", async () => {
    const runtime = createGitRuntime("browser"); expect((await runtime.status("demo")).available).toBe(false);
    await expect(runtime.diff("demo", "readme.md")).rejects.toThrow("桌面版"); expect(invoke).not.toHaveBeenCalled();
  });
  it("passes root and literal relative path as data", async () => {
    const runtime = createGitRuntime("tauri"); await runtime.status("C:/目录"); await runtime.diff("C:/目录", "--中文.md");
    expect(invoke.mock.calls).toEqual([["git_status", { root: "C:/目录" }], ["git_diff", { root: "C:/目录", path: "--中文.md" }]]);
  });
  it("labels staged, unstaged, rename, deletion, untracked and conflicts", () => {
    const label = (indexStatus: string, worktreeStatus: string) => gitEntryLabel({ path: "a", oldPath: null, indexStatus, worktreeStatus });
    expect(label("?", "?")).toBe("未跟踪"); expect(label("M", "M")).toBe("已暂存修改 · 已修改");
    expect(label("R", " ")).toBe("已暂存重命名"); expect(label(" ", "D")).toBe("已删除");
    expect(label("U", "U")).toBe("冲突"); expect(label("A", "A")).toBe("冲突"); expect(label("D", "D")).toBe("冲突");
  });
});
