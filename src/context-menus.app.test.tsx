import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";

vi.mock("./components/SourceEditor", () => import("./test/FakeSourceEditor"));
beforeEach(() => window.localStorage.clear());
async function setupTwoTabs(dirty = false) {
  render(<App />);
  fireEvent.click(screen.getByTestId("open-workspace"));
  fireEvent.click(await screen.findByTestId("tree-item-README.md"));
  const editor = await screen.findByTestId("editor");
  if (dirty) fireEvent.change(editor, { target: { value: "# 保留 README 草稿\n" } });
  fireEvent.click(screen.getByTestId("tree-item-docs"));
  fireEvent.click(await screen.findByTestId("tree-item-docs/guide.md"));
  await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(2));
}
const action = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));

describe("context menu integration", () => {
  it("navigation menus switch between file directory and outline and keep file filtering", async () => {
    await setupTwoTabs();
    fireEvent.contextMenu(screen.getByText("文件库"));
    expect(screen.getByRole("menu", { name: "导航快捷菜单" })).toBeInTheDocument();
    action("按修改时间排序");
    expect(screen.getByRole("combobox", { name: "文件排序" })).toHaveValue("modified");
    fireEvent.contextMenu(screen.getByRole("complementary", { name: "工作区" }));
    action("显示所有文件");
    expect(await screen.findByTestId("tree-item-notes.txt")).toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText("文件库"));
    action("显示大纲");
    expect(screen.getByRole("region", { name: "大纲" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "文件树" })).toBeNull();
    fireEvent.contextMenu(screen.getByText("地书", { exact: true }));
    action("快速打开文件");
    expect(screen.getByRole("dialog", { name: "快速打开文件" })).toBeInTheDocument();
  });
  it("empty tab strip offers pane actions while individual tabs keep their own menu", async () => {
    await setupTwoTabs();
    fireEvent.contextMenu(screen.getByRole("tablist", { name: "主面板文档" }));
    action("创建文档分屏");
    const secondary = screen.getByTestId("document-panel-secondary");
    fireEvent.contextMenu(within(secondary).getByRole("tablist"));
    expect(screen.getByRole("menuitem", { name: "关闭本面板所有标签" })).toBeDisabled();
    action("改为上下排列");
    fireEvent.contextMenu(screen.getByRole("tab", { name: /README.md/ }));
    expect(screen.getByRole("menu", { name: "标签快捷菜单" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.contextMenu(within(secondary).getByRole("tablist"));
    action("关闭此分屏面板");
    await waitFor(() => expect(screen.queryByTestId("document-panel-secondary")).toBeNull());
  });
  it("closes right tabs using the clicked tab even when it is inactive", async () => {
    await setupTwoTabs();
    fireEvent.contextMenu(screen.getByRole("tab", { name: /README.md/ }));
    action("关闭右侧标签");
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(1));
    expect(screen.getByRole("tab")).toHaveTextContent("README.md");
  });
  it("checks all dirty tabs before bulk close and cancel retains every buffer", async () => {
    await setupTwoTabs(true);
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# 保留 guide 草稿\n" } });
    fireEvent.contextMenu(screen.getByRole("tab", { name: /README.md/ }));
    action("关闭本面板所有标签");
    const dialog = await screen.findByRole("alertdialog", { name: "有未保存的文档" });
    expect(dialog).toHaveTextContent("README.md");
    expect(dialog).toHaveTextContent("docs/guide.md");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    fireEvent.click(screen.getByTestId("cancel-unsaved-action"));
    expect(screen.getByTestId("editor")).toHaveValue("# 保留 guide 草稿\n");
    fireEvent.click(screen.getByRole("tab", { name: /README.md/ }));
    expect(screen.getByTestId("editor")).toHaveValue("# 保留 README 草稿\n");
  });
  it("saves all dirty tabs before closing the panel's documents", async () => {
    await setupTwoTabs(true);
    fireEvent.contextMenu(screen.getByRole("tab", { name: /guide.md/ }));
    action("关闭本面板所有标签");
    fireEvent.click(await screen.findByTestId("save-unsaved-documents"));
    await waitFor(() => expect(screen.queryByRole("tab")).toBeNull());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    expect(await screen.findByTestId("editor")).toHaveValue("# 保留 README 草稿\n");
  });
  it("moves an inactive tab into a split and retains its draft", async () => {
    await setupTwoTabs(true);
    fireEvent.contextMenu(screen.getByRole("tab", { name: /README.md/ }));
    action("移到下方分屏");
    expect(screen.getByTestId("document-panel-primary")).toHaveTextContent("guide.md");
    const secondary = screen.getByTestId("document-panel-secondary");
    expect(within(secondary).getByTestId("editor")).toHaveValue("# 保留 README 草稿\n");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });
  it("opens a file from the tree in the other panel and reuses an existing tab", async () => {
    await setupTwoTabs();
    fireEvent.contextMenu(screen.getByTestId("tree-item-docs/guide.md"));
    action("在另一面板打开");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.queryByTestId("document-panel-secondary")).toBeNull();
    fireEvent.click(screen.getByTestId("tree-item-docs/advanced"));
    fireEvent.contextMenu(await screen.findByTestId("tree-item-docs/advanced/tips.md"));
    action("在另一面板打开");
    await waitFor(() => expect(screen.getByTestId("document-panel-secondary")).toHaveTextContent("tips.md"));
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });
  it("offers inline rename and confirms file recycling", async () => {
    await setupTwoTabs();
    fireEvent.contextMenu(screen.getByTestId("tree-item-docs/guide.md"));
    action("重命名");
    expect(screen.getByTestId("tree-rename-input")).toHaveValue("guide.md");
    fireEvent.keyDown(screen.getByTestId("tree-rename-input"), { key: "Escape" });
    fireEvent.contextMenu(screen.getByTestId("tree-item-docs/guide.md"));
    action("移到回收站…");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("回收站");
    expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument();
  });
  it("removes a root only from the app and its menu never offers recycling", async () => {
    await setupTwoTabs();
    fireEvent.contextMenu(screen.getByTestId("workspace-name"));
    expect(screen.queryByRole("menuitem", { name: "移到回收站…" })).toBeNull();
    action("从程序中移除此文件夹");
    await waitFor(() => expect(screen.queryByTestId("workspace-name")).toBeNull());
    fireEvent.click(screen.getByTestId("open-workspace"));
    expect(await screen.findByTestId("tree-item-README.md")).toBeInTheDocument();
  });
});
