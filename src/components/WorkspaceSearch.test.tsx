import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryStorageProvider } from "../storage/memory";
import { WorkspaceSearch } from "./WorkspaceSearch";

const roots = [{ root: "one", name: "One" }];
function mount(provider: MemoryStorageProvider, extra = {}) {
  const onOpen = vi.fn(), onClose = vi.fn();
  const view = render(<WorkspaceSearch roots={roots} providerFor={() => provider} buffers={[]} onOpen={onOpen} onClose={onClose} {...extra} />);
  return { ...view, onOpen, onClose, input: screen.getByRole("textbox", { name: "搜索正文" }) };
}
describe("WorkspaceSearch", () => {
  it("starts focused and waits for a query, displaying snippets/lines and keyboard navigation", async () => {
    const { input, onOpen, onClose } = mount(new MemoryStorageProvider({ "a.md": "first needle\nsecond needle" }));
    expect(input).toHaveFocus(); expect(screen.getByRole("status")).toHaveTextContent("包含未保存文档");
    fireEvent.change(input, { target: { value: "needle" } });
    await screen.findByRole("button", { name: "One/a.md 第 1 行 第 7 列" });
    expect(document.querySelectorAll(".search-snippet mark")).toHaveLength(2);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "One/a.md 第 2 行 第 8 列" })).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onOpen.mock.calls[0][0]).toMatchObject({ line: 2, from: 20 });
    expect(onOpen.mock.calls[0].slice(1)).toEqual(["needle", false]);
    fireEvent.keyDown(input, { key: "Escape" }); expect(onClose).toHaveBeenCalled();
  });
  it("searches drafts, switches case sensitivity, and discards superseded queries", async () => {
    const { input } = mount(new MemoryStorageProvider({ "a.md": "old" }), { buffers: [{ workspaceRoot: "one", path: "a.md", text: "Needle latest" }] });
    fireEvent.change(input, { target: { value: "old" } });
    fireEvent.change(input, { target: { value: "needle" } });
    const hit = await screen.findByRole("button", { name: "One/a.md 第 1 行 第 1 列" });
    expect(hit).toHaveTextContent("编辑中"); expect(hit).toHaveTextContent("latest");
    fireEvent.click(screen.getByRole("checkbox", { name: "区分大小写" }));
    await screen.findByText("没有找到匹配的内容"); expect(screen.queryByRole("button", { name: /One\/a.md/ })).toBeNull();
  });
  it("stops an in-flight search and retains the canceled status", async () => {
    const provider = new MemoryStorageProvider({ "a.md": "needle" });
    let complete!: (batch: { entries: []; truncated: false }) => void;
    vi.spyOn(provider, "listDirectoryLimited").mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    const { input } = mount(provider);
    fireEvent.change(input, { target: { value: "needle" } });
    await waitFor(() => expect(provider.listDirectoryLimited).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "停止搜索" })); complete({ entries: [], truncated: false });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("已停止"));
  });
  it("exposes limits and skipped examples instead of claiming an exhaustive result", async () => {
    const provider = new MemoryStorageProvider({ "a.png": "needle" });
    const original = provider.listDirectoryLimited.bind(provider);
    vi.spyOn(provider, "listDirectoryLimited").mockImplementation(async (...args) => ({ ...await original(...args), truncated: true }));
    const { input } = mount(provider); fireEvent.change(input, { target: { value: "needle" } });
    await screen.findByText("结果未覆盖全部文件"); expect(screen.getByText("已跳过 1 个文件或目录")).toBeInTheDocument();
  });
  it("traps keyboard focus and restores the previous control on unmount", () => {
    const before = document.createElement("button"); document.body.append(before); before.focus();
    const { input, unmount } = mount(new MemoryStorageProvider());
    fireEvent.keyDown(input, { key: "Tab", shiftKey: true }); expect(screen.getByRole("checkbox")).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("checkbox"), { key: "Tab" }); expect(input).toHaveFocus();
    unmount(); expect(before).toHaveFocus(); before.remove();
  });
});
