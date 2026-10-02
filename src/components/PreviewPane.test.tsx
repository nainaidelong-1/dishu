/**
 * 预览面板测试。
 *
 * 这一组直接对着"用户看到什么"断言：标题是不是 `<h1>`、列表有没有 `<ul>`、
 * 代码块有没有高亮——也就是"打开 md 像记事本"这个问题的反面。
 *
 * 另有两类不可省的用例：
 *   - **点击链接不能让 webview 导航走**（预览区最容易踩的坑）；
 *   - **注入内容不能落到 DOM 里**（R-20，与渲染管线测试形成两层防线）。
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreviewPane } from "./PreviewPane";
import { ContextMenuProvider } from "./ContextMenu";

const { openUrlMock } = vi.hoisted(() => ({ openUrlMock: vi.fn() }));

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: openUrlMock }));

/** jsdom 没有实现 scrollIntoView */
let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  openUrlMock.mockReset();
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as typeof Element.prototype.scrollIntoView;
});

afterEach(() => {
  vi.useRealTimers();
  document.getSelection()?.removeAllRanges();
});

describe("PreviewPane · 表格操作", () => {
  const table = "前文\n\n| A | B |\n| --- | --- |\n| **x** | y |\n\n后文";

  it("uses the clicked cell to insert a column with one source edit", () => {
    const onSourceEdit = vi.fn();
    const onChange = vi.fn();
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={table} onSourceEdit={onSourceEdit} onChange={onChange} debounceMs={0} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelector("td strong")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "在右侧插入列" }));
    expect(onSourceEdit).toHaveBeenCalledTimes(1);
    expect(onSourceEdit).toHaveBeenCalledWith({ range: { from: table.indexOf("| A"), to: table.lastIndexOf("|") + 1 },
      source: "| A |  | B |\n| --- | --- | --- |\n| **x** |  | y |" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows row, column and alignment actions only for a real Markdown table", () => {
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={table} onSourceEdit={vi.fn()} debounceMs={0} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelector("th")!);
    expect(screen.getByRole("menuitem", { name: "删除当前行（表头不能删除）" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "在上方插入行（表头上方不能插入数据行）" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "在下方插入行" })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: "当前列居中" })).toBeEnabled();
    fireEvent.contextMenu(container.querySelector("article p")!);
    expect(screen.queryByRole("menuitem", { name: "当前列居中" })).toBeNull();
  });

  it("disables deleting the final column but retains cell source editing", () => {
    const onSourceEdit = vi.fn();
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={"| A |\n| --- |\n| content |"} onSourceEdit={onSourceEdit} debounceMs={0} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelector("td")!);
    expect(screen.getByRole("menuitem", { name: "删除当前列（至少保留一列）" })).toBeDisabled();
    fireEvent.click(screen.getByRole("menuitem", { name: "编辑此区块" }));
    expect(screen.getByTestId("preview-source-editor")).toHaveValue("content");
    fireEvent.change(screen.getByTestId("preview-source-editor"), { target: { value: "changed" } });
    fireEvent.keyDown(screen.getByTestId("preview-source-editor"), { key: "Enter", ctrlKey: true });
    expect(onSourceEdit).toHaveBeenCalledTimes(1);
    expect(onSourceEdit.mock.calls[0]![0].source).toBe("changed");
  });

  it("provides the onChange fallback and handles a synthesized empty cell", () => {
    const markdown = "| A | B |\n| --- | --- |\n| x |";
    const onChange = vi.fn();
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={markdown} onChange={onChange} debounceMs={0} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelectorAll("td")[1]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "当前列右对齐" }));
    expect(onChange).toHaveBeenCalledWith("| A | B |\n| --- | ---: |\n| x |");
  });

  it("prevents stale menu actions and disables new ones during preview debounce", () => {
    const onSourceEdit = vi.fn(); const onNotice = vi.fn();
    const ui = (markdown: string) => <ContextMenuProvider><PreviewPane markdown={markdown} onSourceEdit={onSourceEdit} onNotice={onNotice} debounceMs={10000} /></ContextMenuProvider>;
    const { container, rerender } = render(ui(table));
    fireEvent.contextMenu(container.querySelector("td")!);
    rerender(ui(`新内容\n\n${table}`));
    fireEvent.click(screen.getByRole("menuitem", { name: "在下方插入行" }));
    expect(onSourceEdit).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalledWith("源码已更新，请重新打开表格菜单");
    fireEvent.contextMenu(container.querySelector("td")!);
    expect(screen.getByRole("menuitem", { name: "在下方插入行" })).toBeDisabled();
  });

  it("keeps structural actions disabled for a read-only preview", () => {
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={table} debounceMs={0} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelector("td")!);
    expect(screen.getByRole("menuitem", { name: "在下方插入行" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "当前列左对齐" })).toBeDisabled();
  });
});

describe("PreviewPane · 渲染", () => {
  it("adds a bookmark at the right-clicked source block and reports rendered readiness", async () => {
    const onBookmark = vi.fn(); const onRendered = vi.fn();
    const markdown = "# 标题\n\n需要回来阅读的段落";
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={markdown} debounceMs={0} onBookmark={onBookmark} onRendered={onRendered} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelector("article p")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "为此处添加书签" }));
    expect(onBookmark).toHaveBeenCalledWith(markdown.indexOf("需要"));
    await waitFor(() => expect(onRendered).toHaveBeenCalledWith(markdown));
  });
  it("context editing uses the formula source and keeps inline textarea's native menu", () => {
    const onSourceEdit = vi.fn();
    const markdown = "前文 \\(P_{\\mathrm{flex}}(t)\\) 后文";
    const { container } = render(<ContextMenuProvider><PreviewPane markdown={markdown} debounceMs={0} onSourceEdit={onSourceEdit} /></ContextMenuProvider>);
    fireEvent.contextMenu(container.querySelector(".katex")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "编辑此区块" }));
    const editor = screen.getByTestId("preview-source-editor");
    expect(editor).toHaveValue("\\(P_{\\mathrm{flex}}(t)\\)");
    fireEvent.contextMenu(editor);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(onSourceEdit).not.toHaveBeenCalled();
  });
  it("disables block editing outside document content and avoids copying an empty selection", () => {
    render(<ContextMenuProvider><PreviewPane markdown="正文" debounceMs={0} onSourceEdit={vi.fn()} /></ContextMenuProvider>);
    fireEvent.contextMenu(screen.getByTestId("preview"));
    expect(screen.getByRole("menuitem", { name: "编辑此区块" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "复制选中文字" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "全选正文" })).toBeEnabled();
  });
  it("在预览中选择半句话时把对应区间交给源码视图（R-40）", () => {
    const markdown = "前文 **半句话** 后文";
    const onSourceSelection = vi.fn();
    const { container } = render(
      <PreviewPane markdown={markdown} debounceMs={0} onSourceSelection={onSourceSelection} />,
    );
    const textSpan = Array.from(container.querySelectorAll(".md-source-text")).find(
      (element) => element.textContent === "半句话",
    );
    const text = textSpan?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, 3);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);

    fireEvent.mouseUp(screen.getByTestId("preview"));

    const start = markdown.indexOf("半句话") + 1;
    expect(onSourceSelection).toHaveBeenCalledWith({ from: start, to: start + 2 });
  });

  it.each([
    { name: "折叠光标", from: 3, to: 3 },
    { name: "文字选区", from: 3, to: 10 },
  ])("保留代码中的$name，不为同步定位重建点击目标", ({ from, to }) => {
    const markdown = "```text\n你是一名 PyTorch 开发者。\n  保留缩进\n```";
    function Harness() {
      const [selection, setSelection] = useState<{ from: number; to: number } | null>(null);
      return <PreviewPane markdown={markdown} debounceMs={0} sourceRange={selection ?? undefined} onSourceSelection={setSelection} />;
    }
    const { container } = render(<Harness />);
    const code = container.querySelector("pre code")!;
    const originalText = code.firstChild as Text;
    const range = document.createRange();
    range.setStart(originalText, from);
    range.setEnd(originalText, to);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.mouseUp(code);
    expect(code.firstChild).toBe(originalText);
    expect(selection.anchorNode).toBe(originalText);
    expect(selection.focusNode).toBe(originalText);
    expect(selection.toString()).toBe(originalText.textContent!.slice(from, to));
    expect(code.querySelector(".md-source-selection")).toBeNull();
    fireEvent.doubleClick(code);
    expect(screen.getByTestId("preview-source-editor")).toHaveValue(markdown);
  });

  it("标题渲染为 h1/h2 而不是普通文字", () => {
    render(<PreviewPane markdown={"# 一级标题\n\n## 二级标题"} debounceMs={0} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("一级标题");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("二级标题");
  });

  it("无序列表渲染为列表项", () => {
    render(<PreviewPane markdown={"- 一\n- 二\n- 三"} debounceMs={0} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("代码块渲染为 pre/code 并带语言类名", () => {
    const { container } = render(
      <PreviewPane markdown={"```ts\nconst a = 1;\n```"} debounceMs={0} />,
    );
    const code = container.querySelector("pre code");
    expect(code).not.toBeNull();
    expect(code?.className).toContain("language-ts");
  });

  it("链接渲染为可点击的 a，且带 title", () => {
    render(<PreviewPane markdown={'[例子](https://example.com "说明")'} debounceMs={0} />);
    const link = screen.getByRole("link", { name: "例子" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("title", "说明");
  });

  it("表格渲染为 table（外层带滚动容器）", () => {
    const { container } = render(
      <PreviewPane markdown={"| a | b |\n|---|---|\n| 1 | 2 |"} debounceMs={0} />,
    );
    expect(container.querySelector(".table-scroll table")).not.toBeNull();
    expect(screen.getByRole("columnheader", { name: "a" })).toBeInTheDocument();
  });

  it("空文件给出提示而不是空白", () => {
    render(<PreviewPane markdown="" debounceMs={0} />);
    expect(screen.getByText("这个文件是空的。")).toBeInTheDocument();
  });

  it("注入内容不会进入 DOM（R-20 的第二层防线）", () => {
    const { container } = render(
      <PreviewPane
        markdown={'<script>window.__pwned = true</script>\n\n<img src=x onerror="window.__pwned = true">'}
        debounceMs={0}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("onerror");
    expect((window as unknown as Record<string, unknown>).__pwned).toBeUndefined();
  });
});

describe("PreviewPane · 代码复制交互", () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  let writeText: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  });
  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  });

  it("复制纯代码时保留缩进和换行，状态栏更新后按钮反馈仍然存在", async () => {
    const source = "第一行\n  bits-watts\n\n最后一行\n";
    function Harness() {
      const [notice, setNotice] = useState("");
      return <><output data-testid="copy-notice">{notice}</output><PreviewPane markdown={`\`\`\`text\n${source}\`\`\``} debounceMs={0} onNotice={message => setNotice(message)} /></>;
    }
    const { container } = render(<Harness />);
    const button = screen.getByRole("button", { name: "复制代码" });
    const code = container.querySelector("pre code")!;
    expect(code.textContent).toBe(source);
    await act(async () => { fireEvent.click(button); });
    expect(writeText).toHaveBeenCalledWith(source);
    expect(screen.getByTestId("copy-notice")).toHaveTextContent("代码已复制");
    expect(screen.getByRole("button", { name: "已复制" })).toBe(button);
    expect(container.querySelectorAll(".code-controls")).toHaveLength(1);
    expect(code.textContent).toBe(source);
    expect(code).not.toHaveTextContent("复制代码");
    expect(code).not.toHaveTextContent("已复制");
  });

  it("重新渲染文档时替换旧按钮，旧的异步结果不污染新的代码块", async () => {
    let resolve!: () => void;
    writeText.mockReturnValueOnce(new Promise<void>(done => { resolve = done; }));
    const notice = vi.fn();
    const { container, rerender } = render(<PreviewPane markdown={"```text\n旧代码\n```"} debounceMs={0} onNotice={notice} />);
    const oldButton = screen.getByRole("button", { name: "复制代码" });
    fireEvent.click(oldButton);
    expect(oldButton).toHaveTextContent("复制中…");
    rerender(<PreviewPane markdown={"```text\n新代码\n```"} debounceMs={0} onNotice={notice} />);
    const nextButton = screen.getByRole("button", { name: "复制代码" });
    expect(nextButton).not.toBe(oldButton);
    expect(oldButton.isConnected).toBe(false);
    await act(async () => { resolve(); });
    expect(notice).not.toHaveBeenCalled();
    expect(nextButton).toHaveTextContent("复制代码");
    expect(container.querySelectorAll(".code-controls")).toHaveLength(1);
    await act(async () => { fireEvent.click(nextButton); });
    expect(writeText).toHaveBeenLastCalledWith("新代码\n");
    expect(nextButton).toHaveTextContent("已复制");
  });
});

describe("PreviewPane · 预览内源码编辑", () => {
  it("移除常驻说明后仍能双击展开源码进行编辑", () => {
    render(<PreviewPane markdown="# 标题" debounceMs={0} onChange={vi.fn()} />);
    expect(screen.queryByText("双击区块可编辑 Markdown 源码")).toBeNull();
    expect(document.querySelector(".preview-edit-tip")).toBeNull();
    fireEvent.doubleClick(screen.getByRole("heading", { name: "标题" }));
    expect(screen.getByTestId("preview-source-editor")).toHaveValue("# 标题");
  });
  it("双击标题后展开整段 Markdown 源码，并保留标题标记", () => {
    const markdown = "# 老标题 ###\n\n正文";
    const onChange = vi.fn();
    render(<PreviewPane markdown={markdown} debounceMs={0} onChange={onChange} />);
    const heading = screen.getByRole("heading", { level: 1 });

    fireEvent.doubleClick(heading);
    const sourceEditor = screen.getByTestId("preview-source-editor");
    expect(sourceEditor).toHaveValue("# 老标题 ###");
    fireEvent.change(sourceEditor, { target: { value: "## 新标题" } });
    fireEvent.keyDown(sourceEditor, { key: "Enter", ctrlKey: true });

    expect(onChange).toHaveBeenCalledWith("## 新标题\n\n正文");
    expect(screen.queryByTestId("preview-source-editor")).toBeNull();
  });

  it("只展开双击的列表项、引用、表格单元格或代码块源码", () => {
    const cases = [
      {
        markdown: "- 旧项\n- 保留项",
        selector: "li",
        initial: "- 旧项",
        replacement: "- 新项",
        expected: "- 新项\n- 保留项",
      },
      {
        markdown: "> 旧引用",
        selector: "blockquote",
        initial: "> 旧引用",
        replacement: "> 新引用",
        expected: "> 新引用",
      },
      {
        markdown: "| **旧值** | 另一列 |\n|---|---|\n| 保留 | 内容 |",
        selector: "thead th",
        initial: "**旧值**",
        replacement: "**新值 \\| 文本**",
        expected: "| **新值 \\| 文本** | 另一列 |\n|---|---|\n| 保留 | 内容 |",
      },
      {
        markdown: "| 有内容 |   |\n|---|---|\n| x | y |",
        selector: "thead th:nth-child(2)",
        initial: "",
        replacement: "新列",
        expected: "| 有内容 | 新列 |\n|---|---|\n| x | y |",
      },
      {
        markdown: "```ts\nconst x = 1;\n```",
        selector: "pre code",
        initial: "```ts\nconst x = 1;\n```",
        replacement: "```js\nconst y = 2;\n```",
        expected: "```js\nconst y = 2;\n```",
      },
    ];

    for (const testCase of cases) {
      const onChange = vi.fn();
      const { container, unmount } = render(
        <PreviewPane markdown={testCase.markdown} debounceMs={0} onChange={onChange} />,
      );
      const block = container.querySelector<HTMLElement>(testCase.selector);
      expect(block, testCase.selector).not.toBeNull();
      fireEvent.doubleClick(block as HTMLElement);
      const sourceEditor = screen.getByTestId("preview-source-editor");
      if (testCase.initial === "") {
        expect((sourceEditor as HTMLTextAreaElement).value.trim(), testCase.selector).toBe("");
      } else {
        expect(sourceEditor, testCase.selector).toHaveValue(testCase.initial);
      }
      fireEvent.change(sourceEditor, { target: { value: testCase.replacement } });
      fireEvent.keyDown(sourceEditor, { key: "Enter", ctrlKey: true });

      expect(onChange, testCase.selector).toHaveBeenCalledWith(testCase.expected);
      unmount();
    }
  });

  it("编辑段落源码时保留图片和公式标记", () => {
    const cases: Array<{ markdown: string; selector: string; expected: string; failImage?: boolean }> = [
      {
        markdown: "旧文 ![示意图](assets/a.png) 后文",
        selector: "p",
        expected: "新文 ![示意图](assets/a.png) 后文",
      },
      {
        markdown: "旧文 ![缺失图片](assets/missing.png) 后文",
        selector: "p",
        expected: "新文 ![缺失图片](assets/missing.png) 后文",
        failImage: true,
      },
      {
        markdown: "旧文 $x+1$ 后文",
        selector: "p",
        expected: "新文 $x+1$ 后文",
      },
    ];

    for (const testCase of cases) {
      const onChange = vi.fn();
      const { container, unmount } = render(
        <PreviewPane markdown={testCase.markdown} debounceMs={0} onChange={onChange} />,
      );
      if (testCase.failImage) container.querySelector("img")?.dispatchEvent(new Event("error"));
      const paragraph = container.querySelector<HTMLElement>(testCase.selector);
      expect(paragraph).not.toBeNull();
      fireEvent.doubleClick(paragraph as HTMLElement);
      const sourceEditor = screen.getByTestId("preview-source-editor");
      expect(sourceEditor).toHaveValue(testCase.markdown);
      fireEvent.change(sourceEditor, { target: { value: testCase.expected } });
      fireEvent.keyDown(sourceEditor, { key: "Enter", ctrlKey: true });

      expect(onChange).toHaveBeenCalledWith(testCase.expected);
      unmount();
    }
  });

  it("双击行内或块级公式时只展开对应 LaTeX 源码", () => {
    const markdown = String.raw`前文 \(P_{\mathrm{flex}}(t)\) 后文

\[
P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
\]`;
    const onChange = vi.fn();
    function ControlledPreview() {
      const [value, setValue] = useState(markdown);
      return <PreviewPane markdown={value} debounceMs={0} onChange={(next) => {
        onChange(next);
        setValue(next);
      }} />;
    }
    const { container } = render(<ControlledPreview />);
    const formulas = Array.from(container.querySelectorAll<HTMLElement>(
      '.katex[data-source-kind="token"], .katex-display[data-source-kind="token"]',
    ));
    expect(formulas).toHaveLength(2);

    const inlineSource = String.raw`\(P_{\mathrm{flex}}(t)\)`;
    fireEvent.doubleClick(formulas[0] as HTMLElement);
    let sourceEditor = screen.getByTestId("preview-source-editor");
    expect(sourceEditor).toHaveValue(inlineSource);
    fireEvent.change(sourceEditor, { target: { value: String.raw`\(P_{\mathrm{flex}}(t+1)\)` } });
    fireEvent.keyDown(sourceEditor, { key: "Enter", ctrlKey: true });
    expect(onChange).toHaveBeenCalledWith(markdown.replace(inlineSource, String.raw`\(P_{\mathrm{flex}}(t+1)\)`));

    onChange.mockClear();
    const displaySource = String.raw`\[
P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
\]`;
    const updatedMarkdown = markdown.replace(inlineSource, String.raw`\(P_{\mathrm{flex}}(t+1)\)`);
    const updatedDisplay = container.querySelector<HTMLElement>(
      '.katex-display[data-source-kind="token"]',
    );
    expect(updatedDisplay).not.toBeNull();
    fireEvent.doubleClick(updatedDisplay as HTMLElement);
    sourceEditor = screen.getByTestId("preview-source-editor");
    expect(sourceEditor).toHaveValue(displaySource);
    const replacementDisplay = String.raw`\[
P_{\mathrm{flex}}(t) = P_{\mathrm{GLB}}(t) - P_{\mathrm{ST}}(t)
\]`;
    fireEvent.change(sourceEditor, { target: { value: replacementDisplay } });
    fireEvent.keyDown(sourceEditor, { key: "Enter", ctrlKey: true });
    expect(onChange).toHaveBeenCalledWith(updatedMarkdown.replace(displaySource, replacementDisplay));
  });

  it("离开源码编辑框时提交，按 Esc 时取消", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PreviewPane markdown="# 原标题" debounceMs={0} onChange={onChange} />,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    fireEvent.doubleClick(heading);
    const sourceEditor = screen.getByTestId("preview-source-editor");
    fireEvent.change(sourceEditor, { target: { value: "# 离开时提交" } });
    fireEvent.blur(sourceEditor);
    expect(onChange).toHaveBeenCalledWith("# 离开时提交");

    onChange.mockClear();
    rerender(<PreviewPane markdown="# 取消编辑" debounceMs={0} onChange={onChange} />);
    fireEvent.doubleClick(screen.getByRole("heading", { level: 1 }));
    const cancelledEditor = screen.getByTestId("preview-source-editor");
    fireEvent.change(cancelledEditor, { target: { value: "# 不应提交" } });
    fireEvent.keyDown(cancelledEditor, { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("预览聚焦时 Ctrl+Z 和 Ctrl+Y 委托给文档撤销历史", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    render(<PreviewPane markdown="# 标题" debounceMs={0} onUndo={onUndo} onRedo={onRedo} />);
    const preview = screen.getByTestId("preview");

    fireEvent.keyDown(preview, { key: "z", ctrlKey: true });
    fireEvent.keyDown(preview, { key: "y", ctrlKey: true });
    fireEvent.keyDown(preview, { key: "z", ctrlKey: true, shiftKey: true });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(2);
  });
});

describe("PreviewPane · 链接点击", () => {
  it("页内锚点滚动到对应标题，不让页面导航", () => {
    render(<PreviewPane markdown={"## 用法\n\n[跳过去](#用法)"} debounceMs={0} />);

    const link = screen.getByRole("link", { name: "跳过去" });
    fireEvent.click(link);

    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("找不到的锚点只提示，不抛错", () => {
    const onNotice = vi.fn();
    render(<PreviewPane markdown={"[断链](#不存在)"} debounceMs={0} onNotice={onNotice} />);

    fireEvent.click(screen.getByRole("link", { name: "断链" }));
    expect(onNotice).toHaveBeenCalledWith("找不到锚点：#不存在");
  });

  it("外部链接交给系统浏览器打开", async () => {
    openUrlMock.mockResolvedValue(undefined);
    render(<PreviewPane markdown={"[外链](https://example.com)"} debounceMs={0} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: "外链" }));
    });
    expect(openUrlMock).toHaveBeenCalledWith("https://example.com");
  });

  it("相对链接交给上层在工作区内打开（R-19），不让页面导航", () => {
    const onOpenRelative = vi.fn();
    render(
      <PreviewPane
        markdown={"[另一个文件](docs/guide.md)"}
        debounceMs={0}
        onOpenRelative={onOpenRelative}
      />,
    );

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(screen.getByRole("link", { name: "另一个文件" }), event);

    expect(onOpenRelative).toHaveBeenCalledWith("docs/guide.md");
    expect(event.defaultPrevented).toBe(true);
  });

  it("没有传 onOpenRelative 时，相对链接安全地什么都不做", () => {
    render(<PreviewPane markdown={"[另一个文件](docs/guide.md)"} debounceMs={0} />);

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    fireEvent(screen.getByRole("link", { name: "另一个文件" }), event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("所有链接点击都被 preventDefault —— 不能让 webview 自己导航走", () => {
    render(<PreviewPane markdown={"[外链](https://example.com)"} debounceMs={0} />);
    const link = screen.getByRole("link", { name: "外链" });

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("PreviewPane · 防抖（R-21）", () => {
  it("首帧立刻显示内容，不空一帧", () => {
    render(<PreviewPane markdown={"# 立刻显示"} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("立刻显示");
  });

  it("连续输入期间不重算，停止后才更新", () => {
    vi.useFakeTimers();
    const { rerender } = render(<PreviewPane markdown={"# 旧"} debounceMs={120} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("旧");

    rerender(<PreviewPane markdown={"# 新"} debounceMs={120} />);
    expect(screen.getByRole("heading", { level: 1 }), "刚变化时不该重算").toHaveTextContent("旧");

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("新");
  });
});

describe("工作区图片（R-18）", () => {
  it("相对路径图片被替换成解析出的 URL，并用上 alt", () => {
    render(
      <PreviewPane
        markdown="![示意图](assets/a.png)"
        debounceMs={0}
        imageSrc={(src) => (src === "assets/a.png" ? "mdasset://localhost/assets/a.png" : null)}
      />,
    );

    const image = screen.getByAltText("示意图") as HTMLImageElement;
    expect(image.getAttribute("src")).toBe("mdasset://localhost/assets/a.png");
  });

  it("加载失败时换成可读占位，并说明是哪张图", () => {
    render(<PreviewPane markdown="![示意图](assets/missing.png)" debounceMs={0} />);

    const image = screen.getByAltText("示意图");
    // jsdom 不会真的加载图片，手动触发一次 error 事件（capture 阶段能收到）
    image.dispatchEvent(new Event("error"));

    const placeholder = document.querySelector(".md-image-missing");
    expect(placeholder).not.toBeNull();
    expect(placeholder?.textContent).toContain("图片无法加载");
    expect(placeholder?.textContent).toContain("assets/missing.png");
    expect(document.querySelector("img")).toBeNull();
  });

  it("点击图片打开放大层，点击任意处关闭（R-18）", () => {
    render(
      <PreviewPane
        markdown="![示意图](assets/a.png)"
        debounceMs={0}
        imageSrc={() => "data:image/png;base64,AAAA"}
      />,
    );

    fireEvent.click(screen.getByAltText("示意图"));
    const lightbox = screen.getByTestId("image-lightbox");
    expect(lightbox).toBeInTheDocument();

    fireEvent.click(lightbox);
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
  });

  it("按 Esc 关闭放大层（R-18）", () => {
    render(
      <PreviewPane
        markdown="![示意图](assets/a.png)"
        debounceMs={0}
        imageSrc={() => "data:image/png;base64,AAAA"}
      />,
    );

    fireEvent.click(screen.getByAltText("示意图"));
    expect(screen.getByTestId("image-lightbox")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
  });

  it("点击普通文本不会误开放大层", () => {
    render(<PreviewPane markdown="只有文字" debounceMs={0} />);

    fireEvent.click(screen.getByText("只有文字"));
    expect(screen.queryByTestId("image-lightbox")).toBeNull();
  });
});
