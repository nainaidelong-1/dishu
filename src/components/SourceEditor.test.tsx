/**
 * 真编辑器（CodeMirror 6）的行为测试。
 *
 * EditorPane / App 层的测试用的是替身（`src/test/FakeSourceEditor.tsx`），
 * 因为它们关心的是上层逻辑；这里补上**替身测不到的那两条粘合规则**：
 *
 *   1. 文档变化 → `onChange` 往上抛（否则界面永远不知道你改了什么）；
 *   2. 外部 `value` 变化 → 编辑器文档被替换（否则"打开另一个文件/加载磁盘版本"会失效），
 *      且**换文件时光标复位到开头**。
 *
 * 这两条正是"受控状态机 + 非受控编辑器"之间最容易出错的接缝。
 */

import { EditorView } from "@codemirror/view";
import { EditorState, Transaction } from "@codemirror/state";
import { historyField } from "@codemirror/commands";
import { openSearchPanel, setSearchQuery, SearchQuery } from "@codemirror/search";
import { createRef } from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SourceEditor } from "./SourceEditor";

/** jsdom 没有 ResizeObserver，CodeMirror 的测量逻辑依赖它 */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverStub);

function currentView(container: HTMLElement): EditorView {
  const dom = container.querySelector<HTMLElement>(".cm-editor");
  expect(dom, "编辑器未挂载").not.toBeNull();
  const view = dom ? EditorView.findFromDOM(dom) : null;
  expect(view, "拿不到 EditorView 实例").not.toBeNull();
  return view as EditorView;
}

describe("SourceEditor（真 CodeMirror）", () => {
  it("exposes context menu selection and history status without replacing the document", () => {
    const ref = createRef<import("./SourceEditor").SourceEditorHandle>();
    const { container } = render(<SourceEditor ref={ref} value="原文内容" path="a.md" onChange={vi.fn()} onCaretChange={vi.fn()} />);
    const view = currentView(container);
    expect(ref.current?.getHistoryStatus()).toEqual({ canUndo: false, canRedo: false });
    act(() => ref.current?.selectAll());
    expect(ref.current?.getSelectionText()).toBe("原文内容");
    act(() => ref.current?.replaceRange({ from: 0, to: 4 }, "修改内容"));
    expect(ref.current?.getHistoryStatus()).toEqual({ canUndo: true, canRedo: false });
    act(() => ref.current?.undo());
    expect(view.state.doc.toString()).toBe("原文内容");
    expect(ref.current?.getHistoryStatus()).toEqual({ canUndo: false, canRedo: true });
    expect(currentView(container)).toBe(view);
  });
  it("changes indentation without destroying the editor and shows live search counts", () => {
    const props = { value: "word word WORD", path: "a.md", onChange: vi.fn(), onCaretChange: vi.fn() };
    const { container, rerender } = render(<SourceEditor {...props} tabSize={2} />);
    const view = currentView(container);
    rerender(<SourceEditor {...props} tabSize={4} />);
    expect(currentView(container)).toBe(view);
    expect(view.state.facet(EditorState.tabSize)).toBe(4);
    act(() => { openSearchPanel(view); view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "word" })) }); });
    expect(container.querySelector(".search-count")).toHaveTextContent("3 处匹配");
    expect(currentView(container)).toBe(view);
    act(() => { view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "word", caseSensitive: true })) }); });
    expect(container.querySelector(".search-count")).toHaveTextContent("2 处匹配");
  });
  it("挂载后渲染出文档内容与行号槽", () => {
    const { container } = render(
      <SourceEditor value={"第一行\n第二行"} path="a.md" onChange={vi.fn()} onCaretChange={vi.fn()} />,
    );

    expect(container.querySelector(".cm-editor")).not.toBeNull();
    // 行号槽存在（R-08）
    expect(container.querySelector(".cm-gutters")).not.toBeNull();
    expect(container.querySelector(".cm-content")?.textContent).toContain("第一行");
  });

  it("文档变化时通过 onChange 上抛新文本", () => {
    const onChange = vi.fn();
    const { container } = render(
      <SourceEditor value={"hello"} path="a.md" onChange={onChange} onCaretChange={vi.fn()} />,
    );

    const view = currentView(container);
    view.dispatch({ changes: { from: 5, insert: " world" } });

    expect(onChange).toHaveBeenCalledWith("hello world");
  });

  it("光标移动时上报 1 起始的行列，与状态栏语义一致", () => {
    const onCaretChange = vi.fn();
    const { container } = render(
      <SourceEditor
        value={"first\nsecond"}
        path="a.md"
        onChange={vi.fn()}
        onCaretChange={onCaretChange}
      />,
    );

    const view = currentView(container);
    // 第二行第 4 个字符之后：offset = 6 + 3 = 9 → 行 2、列 4
    view.dispatch({ selection: { anchor: 9 } });

    expect(onCaretChange).toHaveBeenCalledWith({ line: 2, column: 4 });
  });

  it("上报源码选区，且允许预览将精确区间设回编辑器（R-40）", () => {
    const onSelectionChange = vi.fn();
    const editorRef = createRef<import("./SourceEditor").SourceEditorHandle>();
    const { container } = render(
      <SourceEditor
        ref={editorRef}
        value="前半句话后半"
        path="a.md"
        onChange={vi.fn()}
        onCaretChange={vi.fn()}
        onSelectionChange={onSelectionChange}
      />,
    );
    const view = currentView(container);
    view.dispatch({ selection: { anchor: 3, head: 6 } });
    expect(onSelectionChange).toHaveBeenLastCalledWith({ from: 3, to: 6 });

    editorRef.current?.selectRange({ from: 1, to: 4 });
    expect(view.state.selection.main.from).toBe(1);
    expect(view.state.selection.main.to).toBe(4);
  });

  it("预览区块替换是一条独立的撤销记录", () => {
    const editorRef = createRef<import("./SourceEditor").SourceEditorHandle>();
    const onChange = vi.fn();
    const { container } = render(
      <SourceEditor ref={editorRef} value={"旧标题\n正文"} path="a.md" onChange={onChange} onCaretChange={vi.fn()} />,
    );
    const view = currentView(container);
    view.dispatch({
      changes: { from: view.state.doc.length, insert: "!" },
      annotations: Transaction.userEvent.of("input.type"),
    });

    expect(editorRef.current?.replaceRange({ from: 0, to: 3 }, "新标题")).toBe(true);
    expect(view.state.doc.toString()).toBe("新标题\n正文!");
    expect(editorRef.current?.undo()).toBe(true);
    expect(view.state.doc.toString()).toBe("旧标题\n正文!");
    expect(editorRef.current?.undo()).toBe(true);
    expect(view.state.doc.toString()).toBe("旧标题\n正文");
    expect(editorRef.current?.redo()).toBe(true);
    expect(view.state.doc.toString()).toBe("旧标题\n正文!");
    expect(editorRef.current?.redo()).toBe(true);
    expect(view.state.doc.toString()).toBe("新标题\n正文!");
  });

  it("在编辑器卸载和重挂载后保留该文档的撤销历史", () => {
    let retained: EditorState | undefined;
    const firstChange = vi.fn();
    const firstRender = render(
      <SourceEditor
        value="原文"
        path="a.md"
        onChange={firstChange}
        onCaretChange={vi.fn()}
        onEditorStateChange={(state) => { retained = state; }}
      />,
    );
    currentView(firstRender.container).dispatch({
      changes: { from: 2, insert: " 修改" },
      annotations: Transaction.userEvent.of("input.type"),
    });
    expect(retained?.doc.toString()).toBe("原文 修改");
    expect(firstChange).toHaveBeenCalledTimes(1);
    firstRender.unmount();

    const editorRef = createRef<import("./SourceEditor").SourceEditorHandle>();
    const secondChange = vi.fn();
    const secondRender = render(
      <SourceEditor
        ref={editorRef}
        value="原文 修改"
        path="a.md"
        editorState={retained}
        onChange={secondChange}
        onCaretChange={vi.fn()}
      />,
    );
    expect(editorRef.current?.undo()).toBe(true);
    expect(currentView(secondRender.container).state.doc.toString()).toBe("原文");
    expect(secondChange).toHaveBeenCalledWith("原文");
    expect(firstChange).toHaveBeenCalledTimes(1);
  });

  it("序列化后跨窗口恢复撤销历史、光标和未保存文本", () => {
    let retained: EditorState | undefined;
    const firstRender = render(
      <SourceEditor
        value="原文"
        path="a.md"
        onChange={vi.fn()}
        onCaretChange={vi.fn()}
        onEditorStateChange={(state) => { retained = state; }}
      />,
    );
    currentView(firstRender.container).dispatch({
      changes: { from: 2, insert: " 修改" },
      selection: { anchor: 5 },
      annotations: Transaction.userEvent.of("input.type"),
    });
    expect(retained?.doc.toString()).toBe("原文 修改");
    const serialized = retained?.toJSON({ history: historyField });
    firstRender.unmount();

    const editorRef = createRef<import("./SourceEditor").SourceEditorHandle>();
    const secondRender = render(
      <SourceEditor
        ref={editorRef}
        value="原文 修改"
        path="a.md"
        editorStateJSON={serialized}
        onChange={vi.fn()}
        onCaretChange={vi.fn()}
      />,
    );
    const restored = currentView(secondRender.container);
    expect(restored.state.selection.main.head).toBe(5);
    expect(restored.state.doc.toString()).toBe("原文 修改");
    expect(editorRef.current?.undo()).toBe(true);
    expect(restored.state.doc.toString()).toBe("原文");
  });

  it("外部 value 变化时整体替换文档（打开另一个文件 / 加载磁盘版本）", () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <SourceEditor value={"旧内容"} path="a.md" onChange={onChange} onCaretChange={vi.fn()} />,
    );

    rerender(
      <SourceEditor value={"磁盘上的新内容"} path="a.md" onChange={onChange} onCaretChange={vi.fn()} />,
    );

    const view = currentView(container);
    expect(view.state.doc.toString()).toBe("磁盘上的新内容");
    // 替换不是用户编辑，不应反过来触发 onChange（否则会被当成新的本地改动）
    expect(onChange).not.toHaveBeenCalled();
  });

  it("换了文件时文档替换且光标复位到开头", () => {
    const onCaretChange = vi.fn();
    const { container, rerender } = render(
      <SourceEditor
        value={"第一个文件"}
        path="a.md"
        onChange={vi.fn()}
        onCaretChange={onCaretChange}
      />,
    );

    // 先把光标挪到末尾，模拟"刚在旧文件里编辑过"
    currentView(container).dispatch({ selection: { anchor: 5 } });

    rerender(
      <SourceEditor
        value={"第二个文件的内容"}
        path="b.md"
        onChange={vi.fn()}
        onCaretChange={onCaretChange}
      />,
    );

    const view = currentView(container);
    expect(view.state.doc.toString()).toBe("第二个文件的内容");
    expect(view.state.selection.main.anchor).toBe(0);
  });

  it("输入过程中外部 value 与编辑器一致时不打断光标（不整体替换）", () => {
    const onChange = vi.fn();
    const { container, rerender } = render(
      <SourceEditor value={"abc"} path="a.md" onChange={onChange} onCaretChange={vi.fn()} />,
    );

    const view = currentView(container);
    // 在文档末尾输入一个字符，并把光标留在 4
    view.dispatch({ changes: { from: 3, insert: "d" }, selection: { anchor: 4 } });
    expect(onChange).toHaveBeenCalledWith("abcd");

    // 父组件状态更新后 value 变为 "abcd"，与编辑器一致 → 不应重建状态
    const selectionBefore = view.state.selection.main.anchor;
    rerender(
      <SourceEditor value={"abcd"} path="a.md" onChange={onChange} onCaretChange={vi.fn()} />,
    );
    expect(view.state.doc.toString()).toBe("abcd");
    expect(view.state.selection.main.anchor, "光标不应被打断").toBe(selectionBefore);
  });

  it("卸载时销毁编辑器，不残留 DOM", () => {
    const { container, unmount } = render(
      <SourceEditor value={"x"} path="a.md" onChange={vi.fn()} onCaretChange={vi.fn()} />,
    );
    const view = currentView(container);
    const destroySpy = vi.spyOn(view, "destroy");

    unmount();

    expect(destroySpy, "卸载时必须调用 destroy，否则观察器与监听会泄漏").toHaveBeenCalled();
    expect(container.querySelector(".cm-editor")).toBeNull();
  });
});

describe("SourceEditor · 与 textarea 行为的等价性", () => {
  it("仍可聚焦，且 Ctrl+A / 复制等由 CodeMirror 内建处理", () => {
    const { container } = render(
      <SourceEditor value={"内容"} path="a.md" onChange={vi.fn()} onCaretChange={vi.fn()} />,
    );
    const content = container.querySelector(".cm-content");
    expect(content).not.toBeNull();
    // CodeMirror 的内容区是可编辑的，这是它替代 textarea 的根本
    expect(content?.getAttribute("contenteditable")).toBe("true");
    // 冒烟：点击内容区不抛错（会话与光标逻辑在真实浏览器里由端到端覆盖）
    if (content) fireEvent.click(content);
  });
});
