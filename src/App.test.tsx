import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import App from "./App";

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
    render(<App />);

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByTestId("open-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("statusbar")).toBeInTheDocument();
    // 没有 __TAURI_INTERNALS__ 时必须显式告知用户处于预览形态
    expect(screen.getByTestId("browser-badge")).toBeInTheDocument();
  });

  it("打开工作区 → 展开目录 → 打开文件 → 编辑 → 保存 全流程可用", async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId("open-workspace"));
    await waitFor(() =>
      expect(screen.getByTestId("workspace-name")).toHaveTextContent("sample-workspace"),
    );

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
});
