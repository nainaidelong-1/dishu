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
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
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
import { useEffect, useRef } from "react";

import type { CaretPosition } from "../workspace/caret";

export interface SourceEditorProps {
  /** 文档全文（唯一事实来源是工作区状态机，这里只跟随） */
  value: string;
  /** 文档路径：用于识别"换了文件"（整体替换、光标复位） */
  path: string;
  onChange(text: string): void;
  onCaretChange(position: CaretPosition): void;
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
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentUnit.of(" ".repeat(TAB_SIZE)),
  EditorState.tabSize.of(TAB_SIZE),
  EditorView.lineWrapping,
  // 刻意不接 @codemirror/language-data：实测它会把 311 KB（gzip ~100 KB）的语言元数据
  // 变成主包的急加载依赖（modulepreload），换来的是"源码视图里围栏代码的内嵌高亮"——
  // 预览区本来就有高亮，这笔冷启动开销不值。要做的话应改为按需注册少数常用语言。
  markdown({ base: markdownLanguage }),
  closeBrackets(),
  syntaxHighlighting(highlight),
  search(),
  keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
  theme,
];

export function SourceEditor({ value, path, onChange, onCaretChange }: SourceEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const pathRef = useRef<string | null>(null);
  // 挂载时生成"基础扩展 + 本实例的 updateListener"，重建状态时原样复用
  const extensionsRef = useRef<Extension[] | null>(null);

  // 回调通过 ref 取最新值：updateListener 在挂载时注册一次，
  // 直接闭包会永远捕获第一轮渲染的旧回调
  const handlersRef = useRef({ onChange, onCaretChange });
  handlersRef.current = { onChange, onCaretChange };

  // 挂载时创建编辑器；卸载时销毁
  useEffect(() => {
    if (hostRef.current === null) return;

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        handlersRef.current.onChange(update.state.doc.toString());
      }
      // 只在光标或文档变动时上报，避免纯样式更新刷状态栏
      if (update.selectionSet || update.docChanged) {
        const position = update.state.selection.main.head;
        const line = update.state.doc.lineAt(position);
        handlersRef.current.onCaretChange({
          line: line.number,
          column: position - line.from + 1,
        });
      }
    });

    const extensions: Extension[] = [...baseExtensions, updateListener];
    extensionsRef.current = extensions;

    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({ doc: value, extensions }),
    });

    viewRef.current = view;
    pathRef.current = path;

    return () => {
      viewRef.current = null;
      view.destroy();
    };
    // value/path 由下方同步 effect 负责，这里只需要跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    view.setState(
      EditorState.create({
        doc: value,
        extensions: extensionsRef.current ?? baseExtensions,
      }),
    );
    if (switchedFile) {
      view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
    }
  }, [value, path]);

  return <div className="source-editor" ref={hostRef} data-testid="editor" />;
}
