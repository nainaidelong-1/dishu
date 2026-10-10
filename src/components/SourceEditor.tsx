/**
 * 源码编辑器：CodeMirror 6 封装（R-08 / R-09 的一部分）。
 *
 * 这是接替 `<textarea>` 的那块"内核"。之所以单独成组件，是因为它要把两套
 * 世界粘起来：CodeMirror 是**非受控**的（自己管文档），而工作区状态机是**受控**的
 * （`file.text` 是唯一事实来源）。粘合规则只有两条：
 *
 *   1. 用户输入 → `updateListener` → `onChange` 往上抛；
 *   2. 外部改文档（打开另一个文件 / 加载磁盘版本 / 以我为准覆盖）→ `value` 与编辑器当前
 *      文档不一致 → 整体替换。
 *
 * 第 2 条用 `setState` 重建状态而不是 `dispatch`，是一个刻意选择：
 * `dispatch` 的替换会进撤销历史，用户随后按 Ctrl+Z 会退回**上一个文件的内容**，
 * 而界面标题还停在新文件上——这种错位比"不能撤销"更糟。
 * 重建后历史从零开始，"放弃本地改动"的语义也更干净（见 spec D24）。
 *
 * 主题全部走 CSS 变量（`var(--cm-*)`）：CodeMirror 的样式是 JS 注入的，
 * 没法在 `EditorView.theme` 里写 `@media (prefers-color-scheme)`，
 * 但 CSS 变量会随变量定义处自动切换——这样暗色主题就"免费"了，且与预览区共用同一套色板。
 */

import {
  closeBrackets,
  closeBracketsKeymap,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory, redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { getSearchQuery, searchPanelOpen, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, StateEffect, Transaction, type Extension } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

import { specForCommand, type EditorCommand } from "../editor/commands";
import { documentFormatEffect, documentFormatHistory, restoreDocumentEditorState, type DocumentFormat, type DocumentFormatChange } from "../editor/documentFormatHistory";
import type { CaretPosition } from "../workspace/caret";
import type { SourceRange } from "../markdown/sourceRanges";

/** R-25 的插入/格式快捷键。放在编辑器 keymap 上：只有编辑器聚焦时才拦截，
    不会和窗口级的 Ctrl+S 之类抢事件 */
export const commandBindings: Array<[string, EditorCommand]> = [
  ["Mod-b", { type: "wrap", marker: "**" }],
  ["Mod-i", { type: "wrap", marker: "*" }],
  ["Mod-k", { type: "link" }],
  // 标题用 Ctrl+1…6（与 Typora 一致），正文 Ctrl+0
  ["Mod-1", { type: "heading", level: 1 }],
  ["Mod-2", { type: "heading", level: 2 }],
  ["Mod-3", { type: "heading", level: 3 }],
  ["Mod-4", { type: "heading", level: 4 }],
  ["Mod-5", { type: "heading", level: 5 }],
  ["Mod-6", { type: "heading", level: 6 }],
  ["Mod-0", { type: "heading", level: 0 }],
  // 插入类快捷键一律用 Ctrl+Alt+字母，而不是 Ctrl+Shift+字母——这是实测逼出来的结论：
  //   · CodeMirror 对单字符按键会**先尝试"丢掉 Shift"的候选名**，
  //     于是 Ctrl+Shift+I / Ctrl+Shift+K 会被 Mod-i（斜体）/ Mod-k（链接）抢走；
  //   · 另外部分 Ctrl+Shift+字母组合（实测 M、D）在真实 Chromium 里根本到不了编辑器。
  // 下面这些组合都在真实浏览器里逐个验证过（e2e/insert-commands.spec.ts 也在盯着）。
  ["Mod-Alt-m", { type: "mathBlock" }],
  ["Mod-Alt-i", { type: "inlineMath" }],
  ["Mod-Alt-k", { type: "codeBlock" }],
  ["Mod-Alt-t", { type: "table" }],
  ["Mod-Alt-q", { type: "quote" }],
  ["Mod-Alt-l", { type: "taskList" }],
  ["Mod-Alt-h", { type: "horizontalRule" }],
];

/**
 * 供工具栏与快捷键调用的命令入口。
 * `runCommand` 返回 false 表示"这个位置不适合执行"，由调用方决定怎么提示。
 */
export interface SourceEditorHandle {
  getSelectionText(): string;
  getHistoryStatus(): { canUndo: boolean; canRedo: boolean };
  selectAll(): void;
  runCommand(command: EditorCommand, range?: SourceRange): boolean;
  selectRange(range: SourceRange): void;
  replaceRange(range: SourceRange, insert: string, formatChange?: DocumentFormatChange): boolean;
  undo(): boolean;
  redo(): boolean;
  focus(): void;
}

export interface SourceEditorProps {
  /** 文档全文（唯一事实来源是工作区状态机，这里只跟随） */
  tabSize?: number;
  value: string;
  /** 文档路径：用于识别"换了文件"（整体替换、光标复位） */
  path: string;
  onChange(text: string): void;
  onFormatChange?(format: DocumentFormat): void;
  onCaretChange(position: CaretPosition): void;
  onSelectionChange?(range: SourceRange): void;
  /** A preview selection to apply when the source editor is mounted or synchronized. */
  selection?: SourceRange;
  /** Retained per-document CodeMirror state, including history, across tab switches. */
  editorState?: EditorState;
  /** Serialized CodeMirror state used when a document arrives from another window. */
  editorStateJSON?: unknown;
  onEditorStateChange?(state: EditorState): void;
  scrollTop?: number;
  onScrollTopChange?(scrollTop: number): void;
}

/** Tab / 缩进宽度。R-08 要求可控，先收敛成常量，接设置持久化时改为读配置 */
export const TAB_SIZE = 2;

/**
 * 语法高亮配色。颜色全部是 CSS 变量，**与预览区的高亮共用同一套色板**——
 * 同一份文档在两个视图里颜色不一致会让人怀疑是不是同一份。
 * 变量在 `App.css` 里定义（亮/暗各一套）。
 */
const highlight = HighlightStyle.define([
  { tag: t.heading1, color: "var(--cm-heading1)", fontWeight: "700", fontSize: "1.24em" },
  { tag: t.heading2, color: "var(--cm-heading2)", fontWeight: "700", fontSize: "1.14em" },
  { tag: t.heading3, color: "var(--cm-heading3)", fontWeight: "600", fontSize: "1.07em" },
  { tag: [t.heading4, t.heading5, t.heading6], color: "var(--cm-heading4)", fontWeight: "600" },
  { tag: t.strong, color: "var(--fg)", fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through", color: "var(--fg-tertiary)" },
  { tag: [t.link, t.url], color: "var(--accent)" },
  { tag: t.monospace, color: "var(--cm-code)" },
  { tag: t.quote, color: "var(--fg-secondary)", fontStyle: "italic" },
  { tag: t.contentSeparator, color: "var(--fg-tertiary)" },
  // 围栏代码块里的语言（未接 @codemirror/language-data 前，只有内嵌解析器可用的语言会着色）
  { tag: t.keyword, color: "var(--cm-keyword)" },
  { tag: [t.string, t.special(t.string)], color: "var(--cm-string)" },
  {
    tag: [t.comment, t.lineComment, t.blockComment],
    color: "var(--cm-comment)",
    fontStyle: "italic",
  },
  { tag: [t.number, t.integer, t.float], color: "var(--cm-number)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--cm-function)" },
  { tag: [t.typeName, t.className, t.namespace], color: "var(--cm-type)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--cm-property)" },
  { tag: [t.meta, t.processingInstruction], color: "var(--fg-tertiary)" },
]);

/** 布局与控件样式。颜色一律走变量，见上 */
const theme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "13.5px",
    color: "var(--fg)",
    backgroundColor: "var(--bg-solid)",
  },
  ".cm-scroller": {
    fontFamily: "var(--font-mono)",
    lineHeight: "1.7",
    overflow: "auto",
  },
  ".cm-content": {
    caretColor: "var(--accent)",
    paddingTop: "var(--space-5)",
    paddingBottom: "var(--space-7)",
  },
  ".cm-line": {
    padding: "0 var(--space-6)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-gutters": {
    backgroundColor: "var(--bg-solid)",
    color: "var(--fg-tertiary)",
    border: "none",
    borderRight: "1px solid var(--separator)",
  },
  ".cm-activeLine": { backgroundColor: "var(--cm-active-line)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--cm-active-line)", color: "var(--fg-secondary)" },
  ".cm-selectionBackground": { backgroundColor: "var(--cm-selection) !important" },
  "&.cm-focused .cm-selectionBackground": { backgroundColor: "var(--cm-selection) !important" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
  ".cm-searchMatch": { backgroundColor: "var(--cm-search-match)" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--cm-search-match-selected)" },
  ".cm-panels": {
    backgroundColor: "var(--bg-subtle)",
    color: "var(--fg)",
    borderBottom: "1px solid var(--separator)",
  },
  ".cm-panels input, .cm-panels button, .cm-panels select, .cm-panels label": {
    font: "inherit",
    fontSize: "var(--text-sm)",
    color: "var(--fg)",
  },
  ".cm-textfield": {
    border: "1px solid var(--separator-strong)",
    borderRadius: "var(--radius-xs)",
    background: "var(--bg-solid)",
  },
  ".cm-button": {
    background: "var(--bg-solid)",
    border: "1px solid var(--separator-strong)",
    borderRadius: "var(--radius-xs)",
  },
});

/**
 * 扩展清单。放在模块级是因为同一份配置可以被多个 `EditorState` 复用——
 * 扩展只是配置，每个 state 会创建自己的字段实例；
 * 这样"重建状态"时不需要从旧状态里把配置再抠出来一遍。
 * （与文档交互相关的 `updateListener` 是按实例的，在挂载时单独追加。）
 */
const baseExtensions: Extension[] = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightActiveLine(),
  history(),
  documentFormatHistory,
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  EditorView.lineWrapping,
  // 刻意不接 @codemirror/language-data：实测它会把 311 KB（gzip ~100 KB）的语言元数据
  // 变成主包的急加载依赖（modulepreload），换来的是"源码视图里围栏代码的内嵌高亮"——
  // 预览区本来就有高亮，这笔冷启动开销不值。要做的话应改为按需注册少数常用语言。
  markdown({ base: markdownLanguage }),
  closeBrackets(),
  syntaxHighlighting(highlight),
  search(),
  theme,
];

export const SourceEditor = forwardRef<SourceEditorHandle, SourceEditorProps>(function SourceEditor(
  { value, path, onChange, onFormatChange, onCaretChange, onSelectionChange, selection, editorState, editorStateJSON, onEditorStateChange, scrollTop = 0, onScrollTopChange, tabSize = TAB_SIZE }: SourceEditorProps,
  ref,
) {
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const indentConfig = useRef(new Compartment());
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const pathRef = useRef<string | null>(null);
  // 挂载时生成"基础扩展 + 本实例的 updateListener"，重建状态时原样复用
  const extensionsRef = useRef<Extension[] | null>(null);
  const appliedEditorStateJSONRef = useRef<unknown>(null);

  // 回调通过 ref 取最新值：updateListener 在挂载时注册一次，
  // 直接闭包会永远捕获第一轮渲染的旧回调
  const handlersRef = useRef({ onChange, onFormatChange, onCaretChange, onSelectionChange, onScrollTopChange, onEditorStateChange });
  handlersRef.current = { onChange, onFormatChange, onCaretChange, onSelectionChange, onScrollTopChange, onEditorStateChange };

  // 把"执行命令"的逻辑放在 ref 上：keymap 在挂载时绑定一次，不能闭包捕获每轮渲染的新函数
  const runCommandRef = useRef<(command: EditorCommand, range?: SourceRange) => boolean>(() => false);
  runCommandRef.current = (command: EditorCommand, range?: SourceRange): boolean => {
    const view = viewRef.current;
    if (view === null) return false;
    const state = range
      ? view.state.update({
        selection: {
          anchor: Math.max(0, Math.min(view.state.doc.length, range.from)),
          head: Math.max(0, Math.min(view.state.doc.length, range.to)),
        },
      }).state
      : view.state;
    const spec = specForCommand(state, command);
    if (spec === null) return false;
    view.dispatch({
      changes: spec.changes,
      selection: spec.selection,
      annotations: [Transaction.userEvent.of("input.command"), isolateHistory.of("full")],
      scrollIntoView: true,
    });
    view.focus();
    return true;
  };

  useImperativeHandle(
    ref,
    () => ({
      getSelectionText: () => {
        const view = viewRef.current;
        return view ? view.state.selection.ranges.map(range => view.state.sliceDoc(range.from, range.to)).join("\n") : "";
      },
      getHistoryStatus: () => ({ canUndo: viewRef.current ? undoDepth(viewRef.current.state) > 0 : false,
        canRedo: viewRef.current ? redoDepth(viewRef.current.state) > 0 : false }),
      selectAll: () => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
        view.focus();
      },
      runCommand: (command: EditorCommand) => runCommandRef.current(command),
      selectRange: (range: SourceRange) => {
        const view = viewRef.current;
        if (view === null) return;
        const length = view.state.doc.length;
        const from = Math.max(0, Math.min(length, range.from));
        const to = Math.max(from, Math.min(length, range.to));
        if (view.state.selection.main.from === from && view.state.selection.main.to === to) return;
        view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
        view.focus();
      },
      replaceRange: (range: SourceRange, insert: string, formatChange?: DocumentFormatChange) => {
        const view = viewRef.current;
        if (view === null) return false;
        const length = view.state.doc.length;
        const from = Math.max(0, Math.min(length, range.from));
        const to = Math.max(from, Math.min(length, range.to));
        view.dispatch({
          changes: { from, to, insert },
          effects: formatChange ? documentFormatEffect.of(formatChange) : [],
          selection: { anchor: from + insert.length },
          annotations: [Transaction.userEvent.of("input.preview"), isolateHistory.of("full")],
        });
        return true;
      },
      undo: () => {
        const view = viewRef.current;
        return view === null ? false : undo(view);
      },
      redo: () => {
        const view = viewRef.current;
        return view === null ? false : redo(view);
      },
      focus: () => viewRef.current?.focus(),
    }),
    [],
  );

  // 挂载时创建编辑器；卸载时销毁
  useEffect(() => {
    if (hostRef.current === null) return;

    const updateListener = EditorView.updateListener.of((update) => {
      if (searchPanelOpen(update.state)) {
        const query = getSearchQuery(update.state);
        let count = 0;
        if (query.valid) {
          const cursor = query.getCursor(update.state);
          while (!cursor.next().done) count++;
        }
        setMatchCount(count);
      } else setMatchCount(null);
      if (update.docChanged) handlersRef.current.onChange(update.state.doc.toString());
      for (const transaction of update.transactions) for (const effect of transaction.effects) {
        if (effect.is(documentFormatEffect)) handlersRef.current.onFormatChange?.(effect.value.after);
      }
      if (update.transactions.length > 0) handlersRef.current.onEditorStateChange?.(update.state);
      // 只在光标或文档变动时上报，避免纯样式更新刷状态栏
      if (update.selectionSet || update.docChanged) {
        const selection = update.state.selection.main;
        handlersRef.current.onSelectionChange?.({ from: selection.from, to: selection.to });
        const position = update.state.selection.main.head;
        const line = update.state.doc.lineAt(position);
        handlersRef.current.onCaretChange({
          line: line.number,
          column: position - line.from + 1,
        });
      }
    });

    // 快捷键（R-25）：只在编辑器获得焦点时生效，因此挂在编辑器 keymap 上而不是 window。
    // 键位表见下方 commandBindings（插入类一律 Ctrl+Alt+字母，理由写在那里）。
    const commandKeymap = keymap.of([
      ...commandBindings.map(([key, command]) => ({
        key,
        run: () => {
          runCommandRef.current(command);
          return true;
        },
      })),
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      ...searchKeymap,
      indentWithTab,
    ]);

    const extensions: Extension[] = [...baseExtensions, indentConfig.current.of([indentUnit.of(" ".repeat(tabSize)), EditorState.tabSize.of(tabSize)]), updateListener, commandKeymap];
    extensionsRef.current = extensions;

    let restoredState: EditorState | null = null;
    if (editorStateJSON !== undefined && editorStateJSON !== null) {
      try {
        const candidate = restoreDocumentEditorState(editorStateJSON, { doc: value, extensions });
        if (candidate.doc.toString() === value) restoredState = candidate;
      } catch {
        // A stale or incompatible transfer should fall back to a fresh editor state.
      }
      appliedEditorStateJSONRef.current = editorStateJSON;
    }
    const state = restoredState ?? (editorState?.doc.toString() === value
      ? editorState.update({ effects: StateEffect.reconfigure.of(extensions) }).state
      : EditorState.create({ doc: value, extensions }));
    const view = new EditorView({ parent: hostRef.current, state });

    viewRef.current = view;
    pathRef.current = path;
    handlersRef.current.onEditorStateChange?.(view.state);

    const scroller = view.scrollDOM;
    let scrollTimer: number | null = null;
    const reportScroll = (): void => {
      if (scrollTimer !== null) return;
      scrollTimer = window.setTimeout(() => {
        scrollTimer = null;
        handlersRef.current.onScrollTopChange?.(scroller.scrollTop);
      }, 100);
    };
    scroller.addEventListener("scroll", reportScroll, { passive: true });

    return () => {
      scroller.removeEventListener("scroll", reportScroll);
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      viewRef.current = null;
      view.destroy();
    };
    // value/path 由下方同步 effect 负责，这里只需要跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (editorStateJSON === undefined || editorStateJSON === null || appliedEditorStateJSONRef.current === editorStateJSON) return;
    const view = viewRef.current;
    const extensions = extensionsRef.current;
    if (!view || !extensions) return;
    try {
      const nextState = restoreDocumentEditorState(editorStateJSON, { doc: value, extensions });
      if (nextState.doc.toString() !== value) return;
      appliedEditorStateJSONRef.current = editorStateJSON;
      view.setState(nextState);
      handlersRef.current.onEditorStateChange?.(nextState);
      const selection = nextState.selection.main;
      handlersRef.current.onSelectionChange?.({ from: selection.from, to: selection.to });
      const line = nextState.doc.lineAt(selection.head);
      handlersRef.current.onCaretChange({ line: line.number, column: selection.head - line.from + 1 });
    } catch {
      // Keep the editor live with its current state if transfer history cannot be restored.
    }
  }, [editorStateJSON, value]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: indentConfig.current.reconfigure([indentUnit.of(" ".repeat(tabSize)), EditorState.tabSize.of(tabSize)]) });
  }, [tabSize, value]);

  // 外部改文档：打开另一个文件 / 加载磁盘版本 / 以我为准覆盖。
  // 正常打字时 value 与编辑器内容一致，这里什么都不做，也就不会打断光标。
  useEffect(() => {
    const view = viewRef.current;
    if (view === null) return;

    const current = view.state.doc.toString();
    if (current === value) {
      pathRef.current = path;
      return;
    }

    const switchedFile = pathRef.current !== path;
    pathRef.current = path;

    // 用 setState 重建而不是 dispatch：dispatch 的替换会进撤销历史，
    // 用户随后按 Ctrl+Z 会退回上一个文件的内容，而界面还停在新文件上
    const nextState = EditorState.create({
      doc: value,
      extensions: extensionsRef.current ?? baseExtensions,
    });
    view.setState(nextState);
    handlersRef.current.onEditorStateChange?.(nextState);
    if (switchedFile) {
      view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
    }
  }, [value, path]);

  // Restore selection after document synchronization so bounds use the new length.
  useEffect(() => {
    if (!selection) return;
    const view = viewRef.current;
    if (view && (view.state.selection.main.from !== selection.from || view.state.selection.main.to !== selection.to)) {
      const length = view.state.doc.length;
      const from = Math.max(0, Math.min(length, selection.from));
      const to = Math.max(from, Math.min(length, selection.to));
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
    }
  }, [selection?.from, selection?.to, path, value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (view.scrollDOM.scrollTop !== scrollTop) view.scrollDOM.scrollTop = scrollTop;
    // CodeMirror must finish measuring its initial document before a saved
    // scroll offset can be applied; a pre-layout assignment otherwise clamps to 0.
    view.requestMeasure({ read: () => null, write: () => { if (viewRef.current === view) view.scrollDOM.scrollTop = scrollTop; } });
  }, [scrollTop, path]);

  return <div className="source-editor" data-testid="editor">
    <div className="source-editor-host" ref={hostRef} onInputCapture={event => {
      // CodeMirror commits search on keyup/change; also handle paste/IME input immediately.
      const target = event.target;
      if (target instanceof HTMLInputElement && target.name === "search") target.dispatchEvent(new Event("change", { bubbles: true }));
    }} />
    {matchCount !== null ? <div className="search-count" role="status">{matchCount} 处匹配</div> : null}
  </div>;
});
