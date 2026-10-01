/**
 * 文档区测试：三种视图模式的行为。
 *
 * 最要紧的一条是「**默认能看到渲染结果**」——用户反馈的"打开 md 像记事本"，
 * 根因就是此前只有源码视图。这里把它变成断言，防止将来有人把默认改回源码。
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";

import type { OpenFileState } from "../workspace/useWorkspace";
import { EditorPane, isMarkdownPath, type EditorPaneProps, type ViewMode } from "./EditorPane";

// 编辑器内核在 jsdom 里跑不起来（缺 ResizeObserver），而本文件验证的是
// 视图模式 / 脏标记 / 冲突处理这些**上层逻辑**——用同接口的替身替代即可。
// 真编辑器的行为由 SourceEditor.test.tsx 与端到端覆盖。
vi.mock("./SourceEditor", () => import("../test/FakeSourceEditor"));

function file(path: string, text = "# 标题\n\n正文\n"): OpenFileState {
  return {
    workspaceRoot: "memory://sample-workspace",
    path,
    text,
    baselineText: text,
    baselineEncoding: "utf-8",
    encoding: "utf-8",
    eol: "lf",
    mtimeMs: 1,
  };
}

/**
 * 视图模式受控于调用方（与 App 一致），测试里用一个持态壳来模拟：
 * 选择视图下拉后壳更新 mode，再断言渲染结果。
 */
function EditorPaneHarness(
  props: Omit<EditorPaneProps, "mode" | "onModeChange"> & { initialMode?: ViewMode },
) {
  const [mode, setMode] = useState<ViewMode>(props.initialMode ?? "split");
  return <EditorPane {...props} mode={mode} onModeChange={setMode} />;
}

function renderPane(
  overrides: Partial<Omit<EditorPaneProps, "mode" | "onModeChange">> & {
    initialMode?: ViewMode;
  } = {},
) {
  const handlers = {
    onChange: vi.fn(),
    onEncodingChange: vi.fn(),
    onSave: vi.fn(),
    onReload: vi.fn(),
    onOverwrite: vi.fn(),
    onCaretChange: vi.fn(),
    onNotice: vi.fn(),
    onSplitRatioChange: vi.fn(),
  };
  const view = render(
    <EditorPaneHarness
      file={file("README.md")}
      isDirty={false}
      externallyChanged={false}
      busy={false}
      splitRatio={0.5}
      {...handlers}
      {...overrides}
    />,
  );
  return { view, handlers };
}

describe("isMarkdownPath", () => {
  it("空面板的可见按钮调用对应入口，装饰不进入可访问名称", () => {
    const onQuickOpen = vi.fn(); const onOpenWorkspace = vi.fn();
    renderPane({ file: null, onQuickOpen, onOpenWorkspace });
    expect(screen.getByText("还没有打开文档")).toBeInTheDocument();
    expect(screen.getByTestId("empty-quick-open")).toHaveAccessibleName("快速打开文件");
    fireEvent.click(screen.getByTestId("empty-quick-open")); fireEvent.click(screen.getByTestId("empty-open-workspace"));
    expect(onQuickOpen).toHaveBeenCalledTimes(1); expect(onOpenWorkspace).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("document-toolbar")).toBeNull();
  });
  it("compares disk content without replacing the current draft", async () => {
    const { handlers } = renderPane({ externallyChanged: true, readDisk: async () => "disk text" });
    fireEvent.click(screen.getByRole("button", { name: "并排对比" }));
    expect(await screen.findByLabelText("磁盘版本")).toHaveValue("disk text");
    expect(screen.getByLabelText("我的版本")).toHaveValue("# 标题\n\n正文\n");
    expect(handlers.onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "关闭对比" }));
    expect(screen.queryByLabelText("版本对比")).toBeNull();
  });
  it("supports a vertical split with an accessible horizontal handle", () => {
    renderPane({ verticalSplit: true });
    expect(screen.getByTestId("doc-body")).toHaveClass("doc-body-vertical");
    expect(screen.getByRole("separator")).toHaveAttribute("aria-orientation", "horizontal");
  });
  it("识别常见 Markdown 扩展名，忽略大小写", () => {
    for (const path of ["a.md", "docs/b.MD", "x.markdown", "y.mkd", "z.Mdown"]) {
      expect(isMarkdownPath(path), path).toBe(true);
    }
  });

  it("非 Markdown 文件返回 false", () => {
    for (const path of ["a.txt", "a.md.bak", "notes", "a.markdownx"]) {
      expect(isMarkdownPath(path), path).toBe(false);
    }
  });
});

describe("EditorPane · 视图模式", () => {
  it.each(["preview", "source", "split"] as const)("%s 模式将格式和文档操作合并，不再重复显示文件名", (mode) => {
    renderPane({ initialMode: mode });
    const toolbar = screen.getByTestId("document-toolbar");
    for (const id of ["format-bold", "format-italic", "format-underline", "text-style-menu", "encoding-chip", "view-mode-select", "save"]) {
      expect(screen.getByTestId(id).closest(".doc-toolbar")).toBe(toolbar);
    }
    expect(screen.getByTestId("editor-toolbar")).toHaveClass("editor-toolbar--embedded");
    expect(screen.queryByTestId("current-path")).toBeNull();
    expect(toolbar.querySelector(".doc-path")).toBeNull();
    expect(screen.getByTestId("doc-body").previousElementSibling).toBe(toolbar);
  });

  it("视图采用单个原生下拉，切换时当前模式与图标一致", () => {
    const { view } = renderPane();
    const selector = screen.getByRole("combobox", { name: "视图模式" });
    expect(selector).toHaveValue("split");
    expect(selector.querySelectorAll("option")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "源码" })).toBeNull();
    expect(view.container.querySelector(".view-chevron")).toHaveAttribute("aria-hidden", "true");
    for (const [mode, icon] of [["source", "code"], ["preview", "preview"], ["split", "split"]]) {
      fireEvent.change(selector, { target: { value: mode } });
      expect(selector).toHaveValue(mode);
      expect(view.container.querySelector(".view-current-icon")).toHaveAttribute("data-icon", icon);
    }
  });

  it("视图下拉拒绝对非 Markdown 文件切换到预览", () => {
    renderPane({ file: file("notes.txt", "纯文本") });
    const selector = screen.getByRole("combobox", { name: "视图模式" });
    expect(selector).toHaveValue("source");
    fireEvent.change(selector, { target: { value: "preview" } });
    expect(screen.queryByTestId("preview")).toBeNull();
    expect(screen.queryByRole("button", { name: "切换分屏方向" })).toBeNull();
  });

  it("打开 Markdown 文件时默认是分屏：源码与渲染结果同时在", () => {
    renderPane();
    expect(screen.getByTestId("editor")).toBeInTheDocument();
    expect(screen.getByTestId("preview")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("标题");
  });

  it("切到预览时隐藏但保留源码编辑器历史", () => {
    renderPane();
    fireEvent.change(screen.getByTestId("view-mode-select"), { target: { value: "preview" } });

    expect(screen.getByTestId("editor").closest(".editor-slot")).toHaveAttribute("hidden");
    expect(screen.getByTestId("preview")).toBeInTheDocument();
    expect(screen.getByTestId("doc-body")).toHaveAttribute("data-mode", "preview");
  });

  it("切到源码时隐藏预览", () => {
    renderPane();
    fireEvent.change(screen.getByTestId("view-mode-select"), { target: { value: "source" } });

    expect(screen.getByTestId("editor")).toBeInTheDocument();
    expect(screen.queryByTestId("preview")).toBeNull();
    expect(screen.getByTestId("doc-body")).toHaveAttribute("data-mode", "source");
  });

  it("非 Markdown 文件只给源码视图，分屏与预览选项不可用", () => {
    renderPane({ file: file("notes.txt", "纯文本") });

    expect(screen.getByTestId("editor")).toBeInTheDocument();
    expect(screen.queryByTestId("preview")).toBeNull();
    expect(screen.getByTestId("view-split")).toBeDisabled();
    expect(screen.getByTestId("view-preview")).toBeDisabled();
  });

  it("分屏模式下有分隔条，可以拖拽调整比例（R-36）", () => {
    renderPane();
    expect(screen.getByTestId("split-handle")).toBeInTheDocument();
    // 列定义由比例生成：0.5 → 两侧各 0.5fr
    expect(screen.getByTestId("doc-body").style.gridTemplateColumns).toBe(
      "minmax(0, 0.5fr) var(--split-handle-w) minmax(0, 0.5fr)",
    );
  });

  it("比例变化反映到列定义上", () => {
    renderPane({ splitRatio: 0.7 });
    expect(screen.getByTestId("doc-body").style.gridTemplateColumns).toBe(
      "minmax(0, 0.7fr) var(--split-handle-w) minmax(0, 0.3fr)",
    );
  });

  it("工具栏插入公式块：改动真的落到文档上（R-38）", () => {
    const { handlers } = renderPane({ file: file("README.md", "前文") });

    fireEvent.click(screen.getByTestId("insert-menu"));
    fireEvent.click(screen.getByTestId("insert-mathBlock"));

    expect(handlers.onChange).toHaveBeenCalledTimes(1);
    expect(handlers.onChange.mock.calls[0][0]).toContain("$$");
  });

  it("工具栏「格式」显示当前行格式（R-38）", () => {
    renderPane({ file: file("README.md", "# 一级标题\n正文") });
    // 初始光标在第 1 行 → 显示一级标题
    expect(screen.getByTestId("format-menu")).toHaveTextContent("格式：标题 1");
  });

  it("代码块内的标题命令被拒绝，并给出提示而不是静默无事发生（R-38）", () => {
    const { handlers } = renderPane({ file: file("README.md", "```\ncode\n```") });
    // 把光标放进代码块内部（否则命令会正常执行）
    const editor = screen.getByTestId("editor") as HTMLTextAreaElement;
    editor.setSelectionRange(5, 5);

    fireEvent.click(screen.getByTestId("format-menu"));
    fireEvent.click(screen.getByTestId("heading-1"));

    expect(handlers.onChange).not.toHaveBeenCalled();
    expect(handlers.onNotice).toHaveBeenCalledWith(expect.stringContaining("不支持"));
  });

  it("纯预览模式只显示行内格式工具", () => {
    renderPane({ initialMode: "preview" });
    expect(screen.getByTestId("editor-toolbar")).toHaveAttribute("data-compact", "true");
    expect(screen.getByTestId("text-style-menu")).toBeInTheDocument();
    expect(screen.queryByTestId("format-menu")).toBeNull();
    expect(screen.queryByTestId("insert-menu")).toBeNull();
  });

  it("双击预览区块后在原位置编辑源码，并通过 CodeMirror 替换文档范围", () => {
    const { handlers } = renderPane({ file: file("README.md", "# 标题\n\n正文\n"), initialMode: "preview" });
    fireEvent.doubleClick(screen.getByRole("heading", { level: 1 }));

    const sourceEditor = screen.getByTestId("preview-source-editor");
    expect(sourceEditor).toHaveValue("# 标题");
    fireEvent.change(sourceEditor, { target: { value: "## 新标题" } });
    fireEvent.keyDown(sourceEditor, { key: "Enter", ctrlKey: true });

    expect(handlers.onChange).toHaveBeenCalledWith("## 新标题\n\n正文\n");
  });

  it("源码/预览单栏模式下没有分隔条", () => {
    renderPane({ initialMode: "source" });
    expect(screen.queryByTestId("split-handle")).toBeNull();
  });

  it("非 Markdown 文件锁源码时没有分隔条", () => {
    renderPane({ file: file("notes.txt", "纯文本") });
    expect(screen.queryByTestId("split-handle")).toBeNull();
  });

  it("没有打开文件时给出引导而不是空白", () => {
    renderPane({ file: null });
    expect(screen.getByText("还没有打开文档")).toBeInTheDocument();
    expect(screen.getByText("从左侧文件树选择文件，或用 Ctrl+P 搜索。")).toBeInTheDocument();
    expect(document.querySelector(".empty-glyph svg")).toHaveAttribute("data-icon", "document");
    expect(document.querySelector(".empty-glyph svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("EditorPane · 既有行为不能被视觉改动破坏", () => {
  it("rearms preview readiness when the same pane switches split and preview, allowing scroll updates", async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => frames.push(callback));
    const scrollTo = vi.fn();
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo;
    const flushFrames = (): void => { act(() => { for (const frame of frames.splice(0)) frame(0); }); };
    try {
      const changed = vi.fn();
      renderPane({
        file: file("scroll.md", "# Reading\n\nFirst paragraph\n\nSecond paragraph"),
        viewState: { mode: "split", selection: { from: 0, to: 0 }, caretLine: 1, caretColumn: 1, sourceScrollTop: 0, previewScrollTop: 240 },
        previewRef: { current: null }, onViewStateChange: changed,
      });
      const preview = screen.getByTestId("preview");
      await waitFor(() => expect(frames.length).toBeGreaterThan(0));
      flushFrames();
      for (const [mode, top] of [["preview", 125], ["split", 175]] as const) {
        scrollTo.mockClear();
        fireEvent.change(screen.getByTestId("view-mode-select"), { target: { value: mode } });
        // Both modes reuse the preview DOM; its rendered callback must still run.
        expect(screen.getByTestId("preview")).toBe(preview);
        expect(frames.length).toBeGreaterThan(0);
        flushFrames();
        expect(scrollTo).toHaveBeenCalledWith({ top: 240, behavior: "instant" });
        changed.mockClear();
        preview.scrollTop = top;
        fireEvent.scroll(preview);
        expect(changed).not.toHaveBeenCalled();
        await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ previewScrollTop: top })));
      }
    } finally {
      raf.mockRestore();
      HTMLElement.prototype.scrollTo = originalScrollTo;
    }
  });

  it("keeps navigation pending across stale preview DOM and an obsolete rendered frame until current source is mapped", async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => frames.push(callback));
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const flushFrames = (): void => { act(() => { for (const frame of frames.splice(0)) frame(0); }); };
    try {
      const previewRef = { current: null };
      const handled = vi.fn();
      const { view, handlers } = renderPane({ file: file("moving.md", "# Before\n\nObsolete paragraph"), previewRef });
      const preview = screen.getByTestId("preview");
      await waitFor(() => expect(frames.length).toBeGreaterThan(0));
      scrollIntoView.mockClear();
      const next = `# Updated\n\n${"New material before the target.\n\n".repeat(8)}Latest destination\n\nAfter target`;
      const from = next.indexOf("Latest destination");
      view.rerender(<EditorPaneHarness {...handlers} file={file("moving.md", next)} isDirty={true} externallyChanged={false}
        busy={false} splitRatio={0.5} previewRef={previewRef}
        navigation={{ requestId: 17, range: { from, to: from + "Latest destination".length } }} onNavigationHandled={handled} />);
      // Debouncing deliberately leaves the old article while the new source is pending.
      expect(screen.getByTestId("preview")).toBe(preview);
      expect(screen.getByRole("heading", { name: "Before" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Updated" })).toBeNull();
      expect(handled).toHaveBeenCalledExactlyOnceWith(17);
      expect(scrollIntoView).not.toHaveBeenCalled();
      // The old onRendered frame must not consume the new navigation request.
      flushFrames();
      expect(scrollIntoView).not.toHaveBeenCalled();
      await screen.findByRole("heading", { name: "Updated" });
      expect(screen.queryByRole("heading", { name: "Before" })).toBeNull();
      await waitFor(() => expect(frames.length).toBeGreaterThan(0));
      flushFrames();
      const instantTargets = scrollIntoView.mock.calls.flatMap((args, index) => args[0]?.behavior === "instant"
        ? [scrollIntoView.mock.contexts[index] as HTMLElement] : []);
      expect(instantTargets).toHaveLength(1);
      expect(instantTargets[0]).toHaveTextContent("Latest destination");
      expect(instantTargets[0]).toHaveAttribute("data-source-start", String(from));
      expect(instantTargets[0].isConnected).toBe(true);
      expect(handled).toHaveBeenCalledTimes(1);
    } finally {
      raf.mockRestore();
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("restores saved preview scrolling before applying an explicit heading jump", async () => {
    const scrollTo = vi.fn();
    const scrollIntoView = vi.fn();
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollTo = scrollTo;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      const handled = vi.fn();
      renderPane({
        file: file("jump.md", "# Start\n\n## Destination\n\nend"),
        viewState: { mode: "split", selection: { from: 0, to: 0 }, caretLine: 1, caretColumn: 1, sourceScrollTop: 0, previewScrollTop: 240 },
        previewRef: { current: null }, previewHeading: "destination", onPreviewHeadingHandled: handled,
      });
      await waitFor(() => expect(handled).toHaveBeenCalledWith("destination"));
      expect(scrollTo).toHaveBeenCalledWith({ top: 240, behavior: "instant" });
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
      const headingCall = scrollIntoView.mock.calls.findIndex((args, index) => args[0]?.behavior === "smooth"
        && (scrollIntoView.mock.contexts[index] as HTMLElement).textContent === "Destination");
      expect(headingCall).toBeGreaterThanOrEqual(0);
      expect(scrollTo.mock.invocationCallOrder[0]).toBeLessThan(scrollIntoView.mock.invocationCallOrder[headingCall]);
    } finally {
      HTMLElement.prototype.scrollTo = originalScrollTo;
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
  it("文档工具栏不再显示难理解的行尾标签", () => {
    renderPane({ file: { ...file("windows.md"), eol: "crlf" } });
    expect(screen.queryByTestId("eol-chip")).toBeNull();
    expect(screen.getByTestId("document-toolbar")).not.toHaveTextContent("行尾");
  });
  it("忙碌时保留原生编码选择器并禁用整块悬停反馈", () => {
    renderPane({ busy: true });
    const encoding = screen.getByRole("combobox", { name: "文件编码" });
    expect(encoding).toBeDisabled();
    expect(encoding.closest(".encoding-chip")).toHaveAttribute("aria-disabled", "true");
    expect(encoding.closest(".encoding-chip")).toHaveAttribute("title", expect.stringContaining("保存时使用"));
  });
  it("有未保存改动时，保存按钮可用且有明确提示", () => {
    renderPane({ isDirty: true });
    expect(screen.getByTestId("save")).toBeEnabled();
    expect(screen.getByTestId("save")).toHaveAttribute("title", "保存（有未保存的改动）");
    expect(screen.getByTestId("save")).toHaveAttribute("data-save-state", "modified");
    expect(screen.getByTestId("save")).toHaveTextContent("保存");
  });

  it("未改动时保存按钮不可用", () => {
    renderPane({ isDirty: false });
    expect(screen.getByTestId("save")).toBeDisabled();
    expect(screen.getByTestId("save")).toHaveTextContent("已保存");
    expect(screen.getByTestId("save")).toHaveAttribute("data-save-state", "saved");
  });

  it("非 UTF-8 文件给出编码提示", () => {
    const nonUtf8: OpenFileState = { ...file("gbk.md"), encoding: "gbk" };
    renderPane({ file: nonUtf8 });
    expect(screen.getByTestId("encoding-warning")).toBeInTheDocument();
    expect(screen.getByTestId("encoding-chip")).toHaveValue("gbk");
  });

  it("编码选择器可以选择目标保存编码", () => {
    const { handlers } = renderPane();
    fireEvent.change(screen.getByTestId("encoding-chip"), { target: { value: "utf-16le" } });

    expect(handlers.onEncodingChange).toHaveBeenCalledWith("utf-16le");
    expect(screen.getByTestId("encoding-chip")).toHaveValue("utf-8");
  });

  it("冲突时给出两种处理入口", () => {
    const { handlers } = renderPane({ externallyChanged: true });
    expect(screen.getByTestId("conflict-banner")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("reload-from-disk"));
    fireEvent.click(screen.getByTestId("overwrite-disk"));
    expect(handlers.onReload).toHaveBeenCalled();
    expect(handlers.onOverwrite).toHaveBeenCalled();
  });
});
