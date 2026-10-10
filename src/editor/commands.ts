/**
 * 编辑命令（R-38 的工具层，R-25 的快捷键也走这里）。
 *
 * 设计：**纯函数**——输入 `EditorState` + 参数，输出"事务规格"（改动 + 新选区），
 * 不碰 DOM、不持有视图，因此可以只用 `EditorState.create({ doc })` 在无 DOM 环境下单测。
 * 组件层（SourceEditor / EditorToolbar）只负责把规格 dispatch 出去。
 *
 * 之所以不直接写字符串拼接：改动必须走"偏移量"才能保住未选中的部分与撤销历史；
 * 而且命令要处理边界情况（空选区、多行选区、代码块内该不该生效）。
 */

import type { EditorState } from "@codemirror/state";

/** 单条改动 */
export interface EditChange {
  from: number;
  to: number;
  insert: string;
}

/** 一条命令产生的事务规格（改动可以是多段，撤销时算一步） */
export interface EditSpec {
  changes: EditChange | EditChange[];
  selection?: { anchor: number; head?: number };
}

export type HeadingLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type InlineFormatTag = "mark" | "u";
export type InlineStyleProperty = "font-size" | "color";

export type EditorCommand =
  | { type: "heading"; level: HeadingLevel }
  | { type: "mathBlock" }
  | { type: "inlineMath" }
  | { type: "codeBlock" }
  | { type: "table" }
  | { type: "quote" }
  | { type: "taskList" }
  | { type: "link" }
  | { type: "image" }
  | { type: "horizontalRule" }
  | { type: "wrap"; marker: string }
  | { type: "wrapTag"; tag: InlineFormatTag }
  | { type: "clearInlineFormatting" }
  | { type: "textStyle"; property: InlineStyleProperty; value: string | null };

/** 解析某一行是几级标题（0 表示不是标题）；供工具栏显示当前状态 */
export function headingLevelOfLine(line: string): HeadingLevel {
  const match = /^(#{1,6})\s/.exec(line);
  if (match === null) return 0;
  const level = match[1].length;
  return (level >= 1 && level <= 6 ? level : 0) as HeadingLevel;
}

/** 选区覆盖的整行范围（含行首到尾） */
function selectedLineRange(state: EditorState): { from: number; to: number; lines: string[] } {
  const selection = state.selection.main;
  const startLine = state.doc.lineAt(selection.from);
  const endLine = state.doc.lineAt(selection.to);
  const lines: string[] = [];
  for (let number = startLine.number; number <= endLine.number; number += 1) {
    lines.push(state.doc.line(number).text);
  }
  return { from: startLine.from, to: endLine.to, lines };
}

/**
 * 光标/选区是否落在围栏代码块内部。
 *
 * 标题格式在代码块里改是没有意义的（`# ` 会变成代码内容），所以这类命令要拒绝。
 * 用一个很朴素的扫描：数光标之前的 ``` 出现次数，奇数即在代码块内。
 */
export function isInsideFencedCode(state: EditorState, position: number): boolean {
  const before = state.doc.sliceString(0, position);
  const fences = before.match(/^\s*```/gm);
  return fences !== null && fences.length % 2 === 1;
}

/**
 * 设置标题级别（R-38 的"标题格式设置"）。
 * - 作用范围是**选区覆盖的所有行**（未选中时即当前行）
 * - 已经是指定的级别则去掉（再点一次取消），级别不同则替换
 * - 代码块内拒绝，返回 null 让调用方给提示
 */
export function setHeadingSpec(state: EditorState, level: HeadingLevel): EditSpec | null {
  if (isInsideFencedCode(state, state.selection.main.head)) return null;

  const { from, to, lines } = selectedLineRange(state);
  const next = lines
    .map((line) => {
      const body = line.replace(/^#{1,6}\s+/, "");
      if (level === 0) return body;
      // 逐行判断：多行选区里"已是该级别"的行应取消，而不是统一套用
      const current = headingLevelOfLine(line);
      return current === level ? body : `${"#".repeat(level)} ${body}`;
    })
    .join("\n");

  return { changes: { from, to, insert: next }, selection: { anchor: from } };
}

/** 行首缩进（保留列表/引用里的缩进习惯） */
function indentOf(line: string): string {
  const match = /^(\s*)/.exec(line);
  return match === null ? "" : match[1];
}

/** 插入块级内容：必要时补空行，保证块语法成立 */
function insertBlockSpec(state: EditorState, body: string, caretOffsetFromStart: number): EditSpec {
  const selection = state.selection.main;
  const line = state.doc.lineAt(selection.from);
  const indent = indentOf(line.text);
  const atLineStart = selection.from === line.from;
  // 行中间插入块级内容会破坏语法，统一挪到行尾之后另起
  const insertFrom = selection.from === line.to ? selection.from : line.to;
  const prefix = atLineStart || line.text.trim() === "" ? "" : "\n";
  const text = `${prefix}${indent}${body.split("\n").join(`\n${indent}`)}`;

  return {
    changes: { from: insertFrom, to: selection.to >= line.to ? selection.to : insertFrom, insert: text },
    selection: { anchor: insertFrom + prefix.length + indent.length + caretOffsetFromStart },
  };
}

/** 公式块 `$$ … $$`，光标落在中间那一行（R-38） */
export function insertMathBlockSpec(state: EditorState): EditSpec {
  return insertBlockSpec(state, "$$\n\n$$", 3);
}

/** 行内公式：选中就包起来，没选就插入空的一对并把光标放中间 */
export function wrapInlineMathSpec(state: EditorState): EditSpec {
  const selection = state.selection.main;
  const text = state.doc.sliceString(selection.from, selection.to);
  const insert = `$${text}$`;
  return {
    changes: { from: selection.from, to: selection.to, insert },
    // 选中内容时把光标放到公式之后（接着写正文）；空选区时落在两个 $ 之间（直接开始输入）
    selection: {
      anchor: text === "" ? selection.from + 1 : selection.from + insert.length,
    },
  };
}

/** 代码块 */
export function insertCodeBlockSpec(state: EditorState, language = ""): EditSpec {
  return insertBlockSpec(state, `\`\`\`${language}\n\n\`\`\``, 4 + language.length);
}

/** 表格骨架 */
export function insertTableSpec(state: EditorState, columns = 3, rows = 2): EditSpec {
  const header = `| ${Array.from({ length: columns }, (_, index) => `列${index + 1}`).join(" | ")} |`;
  const divider = `| ${Array.from({ length: columns }, () => "---").join(" | ")} |`;
  const body = Array.from({ length: rows }, () => `| ${Array.from({ length: columns }, () => "  ").join(" | ")} |`);
  return insertBlockSpec(state, [header, divider, ...body].join("\n"), 2);
}

/** 引用块 */
export function insertQuoteSpec(state: EditorState): EditSpec {
  return insertBlockSpec(state, "> ", 2);
}

/** 任务列表（GFM） */
export function insertTaskListSpec(state: EditorState): EditSpec {
  return insertBlockSpec(state, "- [ ] \n- [ ] ", 6);
}

/** 链接：选中文本作为链接文字，否则给占位文字 */
export function insertLinkSpec(state: EditorState): EditSpec {
  const selection = state.selection.main;
  const text = state.doc.sliceString(selection.from, selection.to) || "链接文字";
  const insert = `[${text}](url)`;
  return {
    changes: { from: selection.from, to: selection.to, insert },
    // 光标落在 url 上，直接可替换
    selection: { anchor: selection.from + text.length + 3, head: selection.from + text.length + 6 },
  };
}

/** 图片 */
export function insertImageSpec(state: EditorState): EditSpec {
  const selection = state.selection.main;
  const text = state.doc.sliceString(selection.from, selection.to) || "图片说明";
  const insert = `![${text}](path)`;
  return {
    changes: { from: selection.from, to: selection.to, insert },
    selection: { anchor: selection.from + text.length + 4, head: selection.from + text.length + 8 },
  };
}

/** 分隔线 */
export function insertHorizontalRuleSpec(state: EditorState): EditSpec {
  return insertBlockSpec(state, "---", 3);
}

/**
 * 用标记包裹选区（粗体 `**` / 斜体 `*` / 行内代码 `` ` ``）。
 * 已经有相同标记时**去掉**（再点一次取消），这是所见即所得编辑器里最习惯的行为。
 */
export function toggleWrapSpec(state: EditorState, marker: string): EditSpec {
  const selection = state.selection.main;
  const text = state.doc.sliceString(selection.from, selection.to);
  const length = marker.length;

  const before = state.doc.sliceString(Math.max(0, selection.from - length), selection.from);
  const after = state.doc.sliceString(selection.to, Math.min(state.doc.length, selection.to + length));

  // 选中内容自带标记
  if (text.startsWith(marker) && text.endsWith(marker) && text.length >= length * 2) {
    const inner = text.slice(length, text.length - length);
    return {
      changes: { from: selection.from, to: selection.to, insert: inner },
      selection: { anchor: selection.from, head: selection.from + inner.length },
    };
  }

  // 标记在选区外侧
  if (before === marker && after === marker) {
    return {
      changes: [
        { from: selection.from - length, to: selection.from, insert: "" },
        { from: selection.to, to: selection.to + length, insert: "" },
      ],
      selection: { anchor: selection.from - length, head: selection.to - length },
    };
  }

  const insert = `${marker}${text}${marker}`;
  return {
    changes: { from: selection.from, to: selection.to, insert },
    selection: {
      anchor: selection.from + length,
      head: selection.from + length + text.length,
    },
  };
}

/** 仅允许工具栏提供的字号范围和安全颜色值，避免命令生成可执行 CSS。 */
function isAllowedInlineStyle(property: InlineStyleProperty, value: string): boolean {
  if (property === "font-size") {
    const match = /^(\d{1,2})px$/.exec(value);
    if (match === null) return false;
    const pixels = Number(match[1]);
    return pixels >= 10 && pixels <= 48;
  }
  return (
    /^#[\da-f]{6}$/i.test(value) ||
    /^light-dark\(\s*#[\da-f]{6}\s*,\s*#[\da-f]{6}\s*\)$/i.test(value)
  );
}

/** Inline HTML wrapper used for semantic formatting that Markdown has no core syntax for. */
export function toggleTagSpec(state: EditorState, tag: "mark" | "u"): EditSpec | null {
  const selection = state.selection.main;
  if (isInsideFencedCode(state, selection.head)) return null;

  const open = `<${tag}>`;
  const close = `</${tag}>`;
  const text = state.doc.sliceString(selection.from, selection.to);
  const before = state.doc.sliceString(Math.max(0, selection.from - open.length), selection.from);
  const after = state.doc.sliceString(selection.to, Math.min(state.doc.length, selection.to + close.length));

  if (text.toLowerCase().startsWith(open) && text.toLowerCase().endsWith(close) && text.length >= open.length + close.length) {
    const inner = text.slice(open.length, text.length - close.length);
    return {
      changes: { from: selection.from, to: selection.to, insert: inner },
      selection: { anchor: selection.from, head: selection.from + inner.length },
    };
  }

  if (before.toLowerCase() === open && after.toLowerCase() === close) {
    return {
      changes: [
        { from: selection.from - open.length, to: selection.from, insert: "" },
        { from: selection.to, to: selection.to + close.length, insert: "" },
      ],
      selection: { anchor: selection.from - open.length, head: selection.to - open.length },
    };
  }

  const wrapped = `${open}${text}${close}`;
  return {
    changes: { from: selection.from, to: selection.to, insert: wrapped },
    selection: { anchor: selection.from + open.length, head: selection.from + open.length + text.length },
  };
}

type InlineStyleValues = Partial<Record<InlineStyleProperty, string>>;

function parseSafeInlineStyles(value: string): InlineStyleValues {
  const styles: InlineStyleValues = {};
  for (const declaration of value.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator === -1) continue;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const styleValue = declaration.slice(separator + 1).trim();
    if ((property === "font-size" || property === "color") && isAllowedInlineStyle(property, styleValue)) {
      styles[property] = styleValue;
    }
  }
  return styles;
}

function styleAttribute(styles: InlineStyleValues): string {
  return (["font-size", "color"] as const)
    .filter((property) => styles[property] !== undefined)
    .map((property) => `${property}: ${styles[property]}`)
    .join("; ");
}

/** Set or clear a safe text style, updating an adjacent mdreader span instead of nesting it. */
export function setTextStyleSpec(
  state: EditorState,
  property: InlineStyleProperty,
  value: string | null,
): EditSpec | null {
  const selection = state.selection.main;
  if (isInsideFencedCode(state, selection.head)) return null;
  if (value !== null && !isAllowedInlineStyle(property, value)) return null;

  const selectedText = state.doc.sliceString(selection.from, selection.to);
  const before = state.doc.sliceString(0, selection.from);
  const after = state.doc.sliceString(selection.to, Math.min(state.doc.length, selection.to + 7));
  const openMatch = /<span\b[^<>]*>$/i.exec(before);
  const closeMatch = /^<\/span>/i.exec(after);
  let currentStyles: InlineStyleValues = {};
  let openFrom = selection.from;

  if (openMatch !== null && closeMatch !== null) {
    const currentOpen = openMatch[0];
    const styleMatch = /\bstyle\s*=\s*(["'])(.*?)\1/i.exec(currentOpen);
    if (styleMatch !== null) {
      currentStyles = parseSafeInlineStyles(styleMatch[2]);
      openFrom = selection.from - currentOpen.length;
    }
  }

  // Resetting a style where none exists is a harmless no-op.
  if (value === null && currentStyles[property] === undefined) {
    return { changes: { from: selection.from, to: selection.to, insert: selectedText } };
  }

  const nextStyles = { ...currentStyles };
  if (value === null) delete nextStyles[property];
  else nextStyles[property] = value;

  const css = styleAttribute(nextStyles);
  if (currentStyles[property] !== undefined || (openFrom !== selection.from && Object.keys(currentStyles).length > 0)) {
    if (css === "") {
      const closeTo = selection.to + (closeMatch?.[0].length ?? 0);
      return {
        changes: [
          { from: openFrom, to: selection.from, insert: "" },
          { from: selection.to, to: closeTo, insert: "" },
        ],
        selection: { anchor: openFrom, head: openFrom + selectedText.length },
      };
    }

    const nextOpen = `<span style="${css}">`;
    return {
      changes: { from: openFrom, to: selection.from, insert: nextOpen },
      selection: { anchor: openFrom + nextOpen.length, head: openFrom + nextOpen.length + selectedText.length },
    };
  }

  if (value === null) return { changes: { from: selection.from, to: selection.to, insert: selectedText } };

  const open = `<span style="${property}: ${value}">`;
  const wrapped = `${open}${selectedText}</span>`;
  return {
    changes: { from: selection.from, to: selection.to, insert: wrapped },
    selection: { anchor: selection.from + open.length, head: selection.from + open.length + selectedText.length },
  };
}

type InlineWrapper = { open: string; close: string };

const INLINE_WRAPPERS: InlineWrapper[] = [
  { open: "**", close: "**" },
  { open: "__", close: "__" },
  { open: "~~", close: "~~" },
  { open: "`", close: "`" },
  { open: "*", close: "*" },
  { open: "_", close: "_" },
  { open: "<u>", close: "</u>" },
  { open: "<mark>", close: "</mark>" },
];

function linkCloseAt(source: string, from: number): string | null {
  if (!source.startsWith("](", from)) return null;
  let depth = 1;
  let escaped = false;
  for (let index = from + 2; index < source.length; index += 1) {
    const char = source[index];
    if (escaped) { escaped = false; continue; }
    if (char === "\\") { escaped = true; continue; }
    if (char === "(") depth += 1;
    else if (char === ")" && --depth === 0) return source.slice(from, index + 1);
  }
  return null;
}

function wrapperAround(source: string, from: number, to: number): InlineWrapper | null {
  const wrapper = INLINE_WRAPPERS.find(({ open, close }) =>
    from >= open.length && source.slice(from - open.length, from).toLowerCase() === open
      && source.slice(to, to + close.length).toLowerCase() === close,
  );
  if (wrapper) return wrapper;

  // Text styles are represented as safe inline HTML spans by the text-style controls.
  const opening = /<span\b[^<>]*>$/i.exec(source.slice(0, from));
  if (opening && source.slice(to, to + 7).toLowerCase() === "</span>") {
    return { open: opening[0], close: "</span>" };
  }

  // Links wrap their label in `[label](url)` rather than symmetric markers.
  if (from > 0 && source[from - 1] === "[") {
    const close = linkCloseAt(source, to);
    if (close) return { open: "[", close };
  }
  return null;
}

/** Remove adjacent Markdown / inline HTML wrappers around a selected text range. */
export function clearInlineFormattingSpec(state: EditorState): EditSpec | null {
  const selection = state.selection.main;
  if (selection.empty) return null;

  let source = state.doc.toString();
  let from = selection.from;
  let to = selection.to;
  let removedLeft = 0;
  let removedRight = 0;
  const changes: EditChange[] = [];

  // Peel nested wrappers from the inside out. Each deletion is mapped back to the
  // original document so the whole clear-format action remains one undo step.
  for (let depth = 0; depth < 16; depth += 1) {
    const wrapper = wrapperAround(source, from, to);
    if (!wrapper) break;
    const openFrom = from - wrapper.open.length;
    const closeTo = to + wrapper.close.length;
    // Previously peeled opening tags sit after this outer opening tag, so the
    // outer tag's original offsets are unchanged by those deletions.
    changes.push({ from: openFrom, to: from, insert: "" });
    changes.push({
      from: to + removedLeft + removedRight,
      to: closeTo + removedLeft + removedRight,
      insert: "",
    });
    source = source.slice(0, openFrom) + source.slice(from, to) + source.slice(closeTo);
    from = openFrom;
    to = from + selection.to - selection.from;
    removedLeft += wrapper.open.length;
    removedRight += wrapper.close.length;
  }

  if (changes.length === 0) return null;
  changes.sort((left, right) => left.from - right.from);
  return {
    changes,
    selection: { anchor: selection.from - removedLeft, head: selection.to - removedLeft },
  };
}

/** 命令 → 事务规格。返回 null 表示该位置不适合执行（例如代码块里改标题） */
export function specForCommand(state: EditorState, command: EditorCommand): EditSpec | null {
  switch (command.type) {
    case "heading":
      return setHeadingSpec(state, command.level);
    case "mathBlock":
      return insertMathBlockSpec(state);
    case "inlineMath":
      return wrapInlineMathSpec(state);
    case "codeBlock":
      return insertCodeBlockSpec(state);
    case "table":
      return insertTableSpec(state);
    case "quote":
      return insertQuoteSpec(state);
    case "taskList":
      return insertTaskListSpec(state);
    case "link":
      return insertLinkSpec(state);
    case "image":
      return insertImageSpec(state);
    case "horizontalRule":
      return insertHorizontalRuleSpec(state);
    case "wrap":
      return toggleWrapSpec(state, command.marker);
    case "wrapTag":
      return toggleTagSpec(state, command.tag);
    case "clearInlineFormatting":
      return clearInlineFormattingSpec(state);
    case "textStyle":
      return setTextStyleSpec(state, command.property, command.value);
    default:
      return null;
  }
}

/** 行首加/去前缀（用于引用、任务列表这类"按行"的格式） */
export function toggleLinePrefixSpec(state: EditorState, prefix: string): EditSpec {
  const { from, to, lines } = selectedLineRange(state);
  const allPrefixed = lines.every((line) => line.startsWith(prefix));
  const next = lines
    .map((line) => (allPrefixed ? line.slice(prefix.length) : `${prefix}${line}`))
    .join("\n");
  return { changes: { from, to, insert: next }, selection: { anchor: from } };
}
