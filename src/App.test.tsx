import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import App from "./App";
import { DOCUMENT_LAYOUT_KEY } from "./workspace/documentTabs";
import { SETTINGS_KEY } from "./settings/settings";
import { READING_STATE_KEY } from "./workspace/readingState";

// 编辑器内核（CodeMirror 6）在 jsdom 里起不来；App 层测试关心的是主链路与状态语义，
// 用同接口的 textarea 替身。真编辑器由 SourceEditor.test.tsx 与端到端（真实浏览器）覆盖。
vi.mock("./components/SourceEditor", () => import("./test/FakeSourceEditor"));

/**
 * 应用级测试。
 *
 * jsdom 里没有 Tauri，因此 `createEnvironment()` 必然落到浏览器预览形态、
 * 使用内置示例工作区——这反而让我们能在单元测试层驱动完整的用户操作链路
 * （打开工作区 → 展开目录 → 打开文件 → 编辑 → 保存），而不需要原生层。
 *
 * 断言刻意避开具体文案，只依赖 testid 与状态语义，减少文案调整带来的噪音。
 */
describe("App", () => {
  it("设置草稿只在保存后生效，外部点击与 Esc 丢弃草稿", async () => {
    render(<App />);
    const savedBefore = localStorage.getItem(SETTINGS_KEY);
    fireEvent.click(screen.getByTestId("open-appearance-settings"));
    fireEvent.click(screen.getByTestId("theme-dark"));
    expect(document.documentElement.dataset.theme).toBe("system");
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(savedBefore);
    fireEvent.pointerDown(screen.getByRole("main"));
    expect(screen.queryByTestId("settings-popover")).toBeNull();
    fireEvent.click(screen.getByTestId("open-appearance-settings"));
    expect(screen.getByTestId("theme-system")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("theme-dark"));
    fireEvent.click(screen.getByTestId("settings-save"));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).theme).toBe("dark");
    fireEvent.click(screen.getByTestId("theme-warm"));
    fireEvent.keyDown(screen.getByTestId("settings-popover"), { key: "Escape" });
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("设置分类入口保留同一份草稿，工作区入口可加载文件夹", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("open-reading-settings"));
    expect(screen.getByRole("region", { name: "阅读排版" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "界面风格" })).toBeNull();
    fireEvent.change(screen.getByTestId("reading-size"), { target: { value: "19" } });
    fireEvent.click(screen.getByTestId("open-settings"));
    expect(screen.getByRole("region", { name: "编辑偏好" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Tab 缩进"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("settings-save"));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({ readingSize: 19, tabSize: 4 });
    fireEvent.click(screen.getByTestId("settings-done"));
    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeVisible());
  });
  beforeEach(() => {
    window.localStorage.removeItem(READING_STATE_KEY);
    window.localStorage.removeItem(DOCUMENT_LAYOUT_KEY);
    window.localStorage.removeItem(SETTINGS_KEY);
  });

  it("能挂载并渲染出主区域与关键控件", () => {
    const { container } = render(<App />);

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByTestId("open-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("statusbar")).toBeInTheDocument();
    expect(screen.queryByTestId("status-eol")).toBeNull();
    expect(container.querySelector(".app-body")).not.toHaveClass("app-body--workspace");
    expect(container.querySelector(".app-body")).toHaveClass("app-body--focused");
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}")).toMatchObject({ sidebarVisible: false, sidebarPanel: "files" });
    // 没有 __TAURI_INTERNALS__ 时必须显式告知用户处于预览形态
    expect(screen.getByTestId("browser-badge")).toBeInTheDocument();
  });

  it("顶部搜索保留原生启动检查名称并展示快捷键，文件库显示实际目录数", async () => {
    render(<App />);
    const trigger = screen.getByRole("button", { name: "快速打开" });
    expect(trigger).toHaveClass("command-trigger");
    expect(trigger).toHaveTextContent("Ctrl P");
    expect(trigger.querySelector("svg")).toHaveAttribute("data-icon", "search");
    fireEvent.click(screen.getByTestId("open-workspace"));
    await screen.findByTestId("tree-item-README.md");
    expect(screen.getByText("文件库")).toBeInTheDocument();
    expect(screen.getByText("1 个目录")).toBeInTheDocument();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "快速打开文件" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "搜索文件名" }), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "快速打开文件" })).toBeNull();
  });

  it("侧栏启动时隐藏，视图菜单可切换侧栏内容并支持键盘操作", async () => {
    render(<App />);
    expect(document.querySelector(".app-body")).toHaveClass("app-body--focused");
    expect(screen.queryByRole("navigation", { name: "文件树" })).toBeNull();
    const sidebarToggle = screen.getByTestId("sidebar-toggle-button");
    expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(sidebarToggle);
    expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("complementary", { name: "工作区" })).not.toHaveAttribute("hidden");
    fireEvent.click(sidebarToggle);
    expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());

    const trigger = screen.getByRole("button", { name: "视图" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);

    const menu = screen.getByRole("menu", { name: "视图" });
    const sidebarItem = within(menu).getByRole("menuitemcheckbox", { name: "隐藏侧栏" });
    const treeItem = within(menu).getByRole("menuitemradio", { name: "文件目录" });
    const outlineItem = within(menu).getByRole("menuitemradio", { name: "大纲" });
    const focusItem = within(menu).getByRole("menuitemcheckbox", { name: "专注" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(sidebarItem).toHaveAttribute("aria-checked", "true");
    expect(treeItem).toHaveAttribute("aria-checked", "true");
    expect(outlineItem).toHaveAttribute("aria-checked", "false");
    expect(focusItem).toHaveAttribute("aria-checked", "false");

    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(focusItem).toHaveFocus();
    fireEvent.keyDown(focusItem, { key: "ArrowDown" });
    expect(sidebarItem).toHaveFocus();
    fireEvent.keyDown(sidebarItem, { key: "End" });
    expect(focusItem).toHaveFocus();
    fireEvent.keyDown(focusItem, { key: "Home" });
    expect(sidebarItem).toHaveFocus();

    fireEvent.click(outlineItem);
    expect(outlineItem).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("sidebar-outline-panel")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "文件树" })).toBeNull();
    fireEvent.click(screen.getByTestId("sidebar-page-bookmarks"));
    expect(screen.getByRole("region", { name: "书签" })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("sidebar-page-outline"));
    fireEvent.click(screen.getByTestId("sidebar-tab-files"));
    expect(screen.getByRole("navigation", { name: "文件树" })).toBeInTheDocument();

    fireEvent.click(sidebarItem);
    expect(document.querySelector(".app-body")).toHaveClass("app-body--focused");
    expect(screen.queryByRole("navigation", { name: "文件树" })).toBeNull();
    fireEvent.click(outlineItem);
    expect(document.querySelector(".app-body")).not.toHaveClass("app-body--focused");
    expect(screen.getByTestId("sidebar-outline-panel")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "F8" });
    expect(focusItem).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "视图" })).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    expect(screen.getByRole("menu", { name: "视图" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu", { name: "视图" })).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("打开工作区 → 展开目录 → 打开文件 → 编辑 → 保存 全流程可用", async () => {
    const { container } = render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() =>
      expect(screen.getByTestId("workspace-name")).toHaveTextContent("sample-workspace"),
    );
    expect(container.querySelector(".app-body")).toHaveClass("app-body--workspace");

    // 默认只显示 Markdown
    expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument();
    expect(screen.queryByTestId("tree-item-notes.txt")).toBeNull();
    expect(screen.getByRole("navigation", { name: "文件树" })).toContainElement(screen.getByTestId("only-markdown"));

    // 关掉过滤后非 Markdown 文件出现
    fireEvent.click(screen.getByTestId("only-markdown"));
    await waitFor(() => expect(screen.getByTestId("tree-item-notes.txt")).toBeInTheDocument());

    // 展开嵌套目录
    fireEvent.click(screen.getByTestId("tree-item-docs"));
    await waitFor(() => expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument());

    // 打开文件
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => {
      const editor = screen.getByTestId("editor") as HTMLTextAreaElement;
      expect(editor.value).toContain("示例工作区");
    });
    expect(screen.queryByTestId("dirty-dot")).toBeNull();

    // 编辑后出现脏标记
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# 改过了\n" } });
    expect(screen.getByTestId("dirty-dot")).toBeInTheDocument();
    expect(screen.getByTestId("dirty-dot").closest('[role="tab"]')).toBe(screen.getByRole("tab", { name: /README\.md/ }));
    expect(screen.getByTestId("status-save-state")).toHaveTextContent("未保存");

    // 保存后脏标记消失、状态更新
    fireEvent.click(screen.getByTestId("save"));
    await waitFor(() =>
      expect(screen.getByTestId("status-save-state")).toHaveTextContent("已保存"),
    );
    expect(screen.queryByTestId("dirty-dot")).toBeNull();
  });

  it("从程序中移除工作区后，回到未打开状态", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("workspace-name")).toHaveTextContent("sample-workspace"));
    fireEvent.click(screen.getByTestId("remove-workspace-sample-workspace"));

    await waitFor(() => expect(screen.queryByTestId("workspace-name")).toBeNull());
    expect(screen.getByTestId("open-workspace")).toHaveTextContent("打开工作区");
    expect(screen.getByText("还没有打开工作区")).toBeInTheDocument();
  });

  it("Ctrl+S 也能保存（R-25）", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());

    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeInTheDocument());

    fireEvent.change(screen.getByTestId("editor"), { target: { value: "快捷键保存\n" } });
    expect(screen.getByTestId("dirty-dot")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });

    await waitFor(() =>
      expect(screen.getByTestId("status-save-state")).toHaveTextContent("已保存"),
    );
  });

  /**
   * 用户反馈的"打开 md 像记事本"问题的回归测试。
   *
   * 断言的是"渲染后的元素存在"以及"`#`、`**` 这些记号没有原样露出"——
   * 只断言"预览区存在"是不够的，那样把渲染换成把文本塞进 div 也能过。
   */
  it("打开 md 文件后看到的是渲染结果，不是 Markdown 原文", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));

    await waitFor(() => expect(screen.getByTestId("preview")).toBeInTheDocument());

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("示例工作区");

    const preview = screen.getByTestId("preview");
    // 强调语法变成了 <strong>，而不是留下 ** 号
    expect(preview.querySelector("strong")).not.toBeNull();
    expect(preview.textContent ?? "").not.toContain("**");
    expect(preview.textContent ?? "").not.toContain("# 示例工作区");
  });

  it("新打开的 Markdown 默认预览，仍可切换到源码与预览分屏", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));

    await waitFor(() => expect(screen.getByTestId("preview")).toBeInTheDocument());

    expect(screen.getByTestId("doc-body")).toHaveAttribute("data-mode", "preview");
    // 切换到分屏后源码保留记号，预览显示渲染结果，两者共用同一份文本。
    fireEvent.change(screen.getByTestId("view-mode-select"), { target: { value: "split" } });
    const editor = screen.getByTestId("editor") as HTMLTextAreaElement;
    expect(editor.value).toContain("# 示例工作区");
    expect(screen.getByTestId("doc-body")).toHaveAttribute("data-mode", "split");
  });

  it("切到预览模式后源码视图隐藏", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("preview")).toBeInTheDocument());

    fireEvent.change(screen.getByTestId("view-mode-select"), { target: { value: "source" } });
    fireEvent.change(screen.getByTestId("view-mode-select"), { target: { value: "preview" } });
    expect(screen.getByTestId("editor").closest(".editor-slot")).toHaveAttribute("hidden");
    expect(screen.getByTestId("preview")).toBeInTheDocument();
  });

  it("多个文档使用独立标签并保留未保存草稿", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeInTheDocument());
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# README 草稿\n" } });

    fireEvent.click(screen.getByTestId("tree-item-docs"));
    await waitFor(() => expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-docs/guide.md"));
    await waitFor(() => expect(screen.getByRole("tab", { name: /guide\.md/ })).toHaveAttribute("aria-selected", "true"));

    expect(screen.getAllByRole("tab")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("tab").find((tab) => tab.textContent?.includes("README.md"))!);
    await waitFor(() => expect((screen.getByTestId("editor") as HTMLTextAreaElement).value).toContain("README 草稿"));
    fireEvent.click(screen.getAllByRole("tab").find((tab) => tab.textContent?.includes("guide.md"))!);
    await waitFor(() => expect((screen.getByTestId("editor") as HTMLTextAreaElement).value).toContain("使用说明"));

    // 文件树再次打开已经存在的文档只激活原标签，不会生成第二份。
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("tab").find((tab) => tab.textContent?.includes("README.md"))!);
    await waitFor(() => expect((screen.getByTestId("editor") as HTMLTextAreaElement).value).toContain("README 草稿"));
  });

  it("活动标签把完整按钮与内部视觉 pill 分开并保留脏标记", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));

    const tab = await screen.findByRole("tab", { name: /README\.md/ });
    expect(tab).toHaveAttribute("aria-selected", "true");
    const visual = tab.querySelector(".document-tab-visual");
    expect(visual).not.toBeNull();
    expect(visual).toHaveTextContent("README.md");
    expect(tab.parentElement).toContainElement(screen.getByRole("button", { name: "关闭 README.md" }));

    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# 草稿" } });
    expect(visual).toContainElement(screen.getByLabelText("未保存"));
    expect(tab).toHaveAttribute("aria-selected", "true");
  });

  it("分屏时文件树在空的第二面板打开文档，方向会保存", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("document-tab")).toHaveTextContent("README.md"));

    const primaryPanel = screen.getByTestId("document-panel-primary");
    const primaryTablist = within(primaryPanel).getByRole("tablist", { name: "主面板文档" });
    expect(within(primaryPanel).getByTestId("split-documents")).toBeInTheDocument();
    expect(within(primaryTablist).queryByTestId("split-documents")).toBeNull();
    fireEvent.click(within(primaryPanel).getByTestId("split-documents"));
    expect(screen.getByTestId("document-panel-secondary")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("tree-item-docs"));
    await waitFor(() => expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-docs/guide.md"));

    await waitFor(() => expect(screen.getByTestId("document-panel-secondary")).toHaveTextContent("guide.md"));
    expect(screen.getByTestId("document-panel-primary")).toHaveTextContent("README.md");
    const secondaryPanel = screen.getByTestId("document-panel-secondary");
    const secondaryTablist = within(secondaryPanel).getByRole("tablist", { name: "第二面板文档" });
    expect(within(secondaryPanel).getByTestId("toggle-document-layout")).toBeInTheDocument();
    expect(within(secondaryTablist).queryByTestId("toggle-document-layout")).toBeNull();
    expect(within(secondaryPanel).getByTestId("close-document-split")).toBeInTheDocument();
    expect(within(secondaryTablist).queryByTestId("close-document-split")).toBeNull();
    expect(screen.getAllByTestId("close-document-split")).toHaveLength(1);
    fireEvent.click(within(secondaryPanel).getByTestId("toggle-document-layout"));
    expect(window.localStorage.getItem(DOCUMENT_LAYOUT_KEY)).toContain('"direction":"vertical"');
  });

  it("状态栏跟随聚焦的文档，空面板不显示上一份文件或换行格式", async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("open-workspace"));
    await screen.findByTestId("tree-item-README.md");
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("status-path")).toHaveTextContent("README.md"));
    expect(screen.getByTestId("status-eol")).toHaveTextContent("换行：LF");
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# 未保存草稿" } });
    expect(screen.getByTestId("status-save-state")).toHaveTextContent("未保存");

    fireEvent.click(screen.getByTestId("split-documents"));
    expect(screen.getByTestId("status-path")).toHaveTextContent("—");
    expect(screen.queryByTestId("status-eol")).toBeNull();
    expect(screen.getByTestId("status-save-state")).toHaveTextContent("—");
    expect(screen.getByTestId("status-save-state")).not.toHaveClass("is-dirty", "is-warn");
    expect(screen.getByTestId("status-words")).toHaveTextContent("0 字");

    fireEvent.click(within(screen.getByTestId("document-panel-primary")).getByRole("tab"));
    expect(screen.getByTestId("status-path")).toHaveTextContent("README.md");
    expect(screen.getByTestId("status-eol")).toHaveTextContent("换行：LF");
    expect(screen.getByTestId("status-save-state")).toHaveTextContent("未保存");
  });

  it("关闭分屏时确认丢弃第二面板的脏文档", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("split-documents"));
    fireEvent.click(screen.getByTestId("tree-item-docs"));
    await waitFor(() => expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-docs/guide.md"));
    await waitFor(() => expect(screen.getByTestId("document-panel-secondary")).toHaveTextContent("guide.md"));
    const secondaryEditor = within(screen.getByTestId("document-panel-secondary")).getByTestId("editor");
    fireEvent.change(secondaryEditor, { target: { value: "# 未保存的第二面板草稿\n" } });

    fireEvent.click(within(screen.getByTestId("document-panel-secondary")).getByTestId("close-document-split"));
    expect(screen.getByTestId("unsaved-documents-dialog")).toHaveTextContent("docs/guide.md");
    fireEvent.click(screen.getByTestId("discard-unsaved-documents"));

    await waitFor(() => expect(screen.queryByTestId("document-panel-secondary")).toBeNull());
    expect(screen.queryByTestId("unsaved-documents-dialog")).toBeNull();
    expect(screen.getByTestId("document-panel-primary")).toHaveTextContent("README.md");
  });

  it("取消关闭分屏时保留第二面板的脏文档", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("split-documents"));
    fireEvent.click(screen.getByTestId("tree-item-docs"));
    await waitFor(() => expect(screen.getByTestId("tree-item-docs/guide.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-docs/guide.md"));
    await waitFor(() => expect(screen.getByTestId("document-panel-secondary")).toHaveTextContent("guide.md"));
    const secondaryEditor = within(screen.getByTestId("document-panel-secondary")).getByTestId("editor");
    fireEvent.change(secondaryEditor, { target: { value: "# 保留的第二面板草稿\n" } });

    fireEvent.click(within(screen.getByTestId("document-panel-secondary")).getByTestId("close-document-split"));
    expect(screen.getByTestId("unsaved-documents-dialog")).toHaveTextContent("docs/guide.md");
    fireEvent.click(screen.getByTestId("cancel-unsaved-action"));

    expect(screen.queryByTestId("unsaved-documents-dialog")).toBeNull();
    expect(screen.getByTestId("document-panel-secondary")).toHaveTextContent("guide.md");
    expect(within(screen.getByTestId("document-panel-secondary")).getByTestId("editor")).toHaveValue("# 保留的第二面板草稿\n");
  });

  it("关闭脏标签时列出文档并可取消", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeInTheDocument());
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# unsaved\n" } });
    fireEvent.click(screen.getByTestId("close-document-tab"));

    expect(screen.getByTestId("unsaved-documents-dialog")).toHaveTextContent("README.md");
    fireEvent.click(screen.getByTestId("cancel-unsaved-action"));
    expect(screen.getByTestId("document-tab").textContent).toContain("README.md");
    expect((screen.getByTestId("editor") as HTMLTextAreaElement).value).toContain("unsaved");
  });

  it("关闭脏标签时选择全部保存会写盘后再关闭", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect(screen.getByTestId("editor")).toBeInTheDocument());
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "# saved before close\n" } });
    fireEvent.click(screen.getByTestId("close-document-tab"));

    fireEvent.click(screen.getByTestId("save-unsaved-documents"));
    await waitFor(() => expect(screen.queryByTestId("unsaved-documents-dialog")).toBeNull());
    await waitFor(() => expect(screen.queryByRole("tab")).toBeNull());

    fireEvent.click(screen.getByTestId("tree-item-README.md"));
    await waitFor(() => expect((screen.getByTestId("editor") as HTMLTextAreaElement).value).toContain("saved before close"));
  });
});
