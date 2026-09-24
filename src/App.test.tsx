import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import App from "./App";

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
  it("能挂载并渲染出主区域与关键控件", () => {
    const { container } = render(<App />);

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByTestId("open-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("statusbar")).toBeInTheDocument();
    expect(container.querySelector(".app-body")).not.toHaveClass("app-body--workspace");
    // 没有 __TAURI_INTERNALS__ 时必须显式告知用户处于预览形态
    expect(screen.getByTestId("browser-badge")).toBeInTheDocument();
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

  it("源码视图与预览同时存在，且源码仍是 Markdown 原文", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() => expect(screen.getByTestId("tree-item-README.md")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tree-item-README.md"));

    await waitFor(() => expect(screen.getByTestId("preview")).toBeInTheDocument());

    // 默认分屏：左边源码保留记号，右边是渲染结果，两者共用同一份文本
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

    fireEvent.click(screen.getByTestId("view-preview"));
    expect(screen.queryByTestId("editor")).toBeNull();
    expect(screen.getByTestId("preview")).toBeInTheDocument();
  });
});
