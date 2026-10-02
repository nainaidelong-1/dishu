import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { GitChanges } from "./GitChanges";
const roots = [{ root: "C:/one", name: "One" }, { root: "C:/two", name: "Two" }];
const status = { available: true, reason: null, branch: "main", truncated: false, entries: [
  { path: "新.md", oldPath: "旧.md", indexStatus: "R", worktreeStatus: " " },
  { path: "delete.md", oldPath: null, indexStatus: " ", worktreeStatus: "D" },
] };
beforeEach(() => { invoke.mockReset(); });

describe("GitChanges", () => {
  it("loads status, highlights a diff and opens the selected workspace document", async () => {
    const onOpen = vi.fn(); const onClose = vi.fn();
    invoke.mockImplementation(async command => command === "git_status" ? status : { path: "新.md", text: "@@ -1 +1 @@\n-before\n+after", binary: false, truncated: false });
    render(<GitChanges kind="tauri" roots={roots} onOpen={onOpen} onClose={onClose} />);
    await screen.findByText("分支 · main"); fireEvent.click(screen.getByRole("button", { name: "新.md 已暂存重命名" }));
    await screen.findByLabelText("文件差异");
    expect(screen.getByLabelText("文件差异").querySelector(".git-added")).toHaveTextContent("+after");
    fireEvent.click(screen.getByRole("button", { name: "打开文件" })); expect(onOpen).toHaveBeenCalledWith("C:/one", "新.md");
    fireEvent.click(screen.getByRole("button", { name: "关闭 Git 改动" })); expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "delete.md 已删除" }));
    expect(screen.getByRole("button", { name: "打开文件" })).toBeDisabled();
  });
  it("workspace changes clear stale diff and refresh reads the selected root", async () => {
    invoke.mockResolvedValue(status); render(<GitChanges kind="tauri" roots={roots} />); await screen.findByText("分支 · main");
    fireEvent.change(screen.getByRole("combobox", { name: "Git 工作区" }), { target: { value: "C:/two" } });
    await waitFor(() => expect(invoke).toHaveBeenLastCalledWith("git_status", { root: "C:/two" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "刷新" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await waitFor(() => expect(invoke.mock.calls.filter(call => call[0] === "git_status")).toHaveLength(3));
  });
  it("ignores a diff that resolves after the root was changed", async () => {
    let resolve!: (value: unknown) => void;
    invoke.mockImplementation(command => command === "git_status" ? Promise.resolve(status) : new Promise(done => { resolve = done; }));
    render(<GitChanges kind="tauri" roots={roots} />); await screen.findByText("分支 · main");
    fireEvent.click(screen.getByRole("button", { name: "新.md 已暂存重命名" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "C:/two" } });
    await act(async () => { resolve({ path: "新.md", text: "STALE", binary: false, truncated: false }); });
    expect(screen.queryByText("STALE")).toBeNull(); expect(screen.queryByLabelText("文件差异")).toBeNull();
  });
  it("explains missing git, browser mode and errors", async () => {
    invoke.mockRejectedValue(new Error("Git 读取失败")); const view = render(<GitChanges kind="tauri" roots={roots} />);
    await screen.findByRole("alert"); expect(screen.getByRole("alert")).toHaveTextContent("Git 读取失败");
    view.rerender(<GitChanges kind="browser" roots={roots} />); await screen.findByText("Git 查看仅在桌面版可用");
  });
  it("has a clean state and bounds displayed diff lines", async () => {
    invoke.mockImplementation(async command => command === "git_status" ? status : { path: "新.md", text: "line\n".repeat(4500), binary: false, truncated: false });
    render(<GitChanges kind="tauri" roots={roots} />); await screen.findByText("分支 · main");
    fireEvent.click(screen.getByRole("button", { name: "新.md 已暂存重命名" }));
    await screen.findByText("内容较大，差异预览已截断。"); expect(screen.getByLabelText("文件差异").querySelectorAll("span")).toHaveLength(4000);
  });
});
