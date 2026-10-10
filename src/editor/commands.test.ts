/**
 * 编辑命令测试（R-38 / R-25 的底层）。
 *
 * 这一层是**纯函数**：输入 `EditorState`、输出事务规格。因为 CodeMirror 的 state 不依赖 DOM，
 * 这些用例不需要 jsdom、不需要渲染，跑得飞快——边界情况（空选区、多行选区、代码块内部）
 * 因此可以被密集覆盖。
 */

import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import {
  clearInlineFormattingSpec,
  headingLevelOfLine,
  insertCodeBlockSpec,
  insertImageSpec,
  insertLinkSpec,
  insertMathBlockSpec,
  insertTableSpec,
  isInsideFencedCode,
  setHeadingSpec,
  setTextStyleSpec,
  specForCommand,
  toggleLinePrefixSpec,
  toggleTagSpec,
  toggleWrapSpec,
  wrapInlineMathSpec,
  type EditSpec,
} from "./commands";

/** 应用一个规格，返回新文档、光标位置与选区 */
function apply(
  doc: string,
  spec: EditSpec | null,
  selection?: { anchor: number; head: number },
): { text: string; caret: number; from: number; to: number } | null {
  if (spec === null) return null;
  const state = EditorState.create({ doc, selection });
  const transaction = state.update({ changes: spec.changes, selection: spec.selection });
  const main = transaction.state.selection.main;
  return {
    text: transaction.state.doc.toString(),
    caret: main.head,
    from: main.from,
    to: main.to,
  };
}

describe("headingLevelOfLine", () => {
  it("识别 1–6 级标题；# 后必须有空格", () => {
    expect(headingLevelOfLine("# 一级")).toBe(1);
    expect(headingLevelOfLine("###### 六级")).toBe(6);
    expect(headingLevelOfLine("#没有空格")).toBe(0);
    expect(headingLevelOfLine("正文")).toBe(0);
    expect(headingLevelOfLine("####### 七级")).toBe(0);
    expect(headingLevelOfLine("  # 缩进的")).toBe(0);
  });
});

describe("setHeadingSpec（标题格式设置）", () => {
  it("正文行变为指定级别", () => {
    expect(apply("正文", setHeadingSpec(stateOf("正文"), 2))?.text).toBe("## 正文");
  });

  it("已有级别会被替换而不是叠加", () => {
    const state = stateOf("## 二级");
    expect(apply("## 二级", setHeadingSpec(state, 4))?.text).toBe("#### 二级");
    void state;
  });

  it("再按同一级别则取消（回到正文）——工具栏里点两次是常见操作", () => {
    const state = stateOf("## 二级");
    expect(apply("## 二级", setHeadingSpec(state, 2))?.text).toBe("二级");
  });

  it("多行选区逐行处理，且每行按自身情况判断", () => {
    const doc = "## 已二级\n普通行";
    const state = EditorState.create({ doc, selection: { anchor: 0, head: doc.length } });
    const spec = setHeadingSpec(state, 2);
    expect(apply(doc, spec)?.text).toBe("已二级\n## 普通行");
  });

  it("围栏代码块内拒绝执行（返回 null，由调用方提示）", () => {
    const doc = "```\ncode\n```";
    const state = EditorState.create({ doc, selection: { anchor: 5 } });
    expect(setHeadingSpec(state, 1)).toBeNull();
  });
});

describe("isInsideFencedCode", () => {
  it("奇数个围栏视为在代码块内", () => {
    expect(isInsideFencedCode(stateOf("```\nabc"), 6)).toBe(true);
    expect(isInsideFencedCode(stateOf("```\nabc\n```\n正文"), 13)).toBe(false);
  });
});

describe("公式插入（R-37 / R-38）", () => {
  it("插入公式块并把光标放在中间那行", () => {
    const result = apply("前文", insertMathBlockSpec(stateOfEmptySelection("前文")));
    expect(result?.text).toBe("前文\n$$\n\n$$");
    // 光标应在两个 $ 之间（即第三行行首）
    expect(result?.caret).toBe("前文\n$$\n".length);
  });

  it("行内公式：有选中文本时包起来，光标落在公式之后", () => {
    const doc = "能量 E=mc^2 守恒";
    const state = EditorState.create({ doc, selection: { anchor: 3, head: 9 } });
    const result = apply(doc, wrapInlineMathSpec(state));
    expect(result?.text).toBe("能量 $E=mc^2$ 守恒");
    expect(result?.caret).toBe("能量 $E=mc^2$".length);
  });

  it("行内公式：没有选中文本时插入空的一对，光标在中间", () => {
    const result = apply("abc", wrapInlineMathSpec(stateOfEmptySelection("abc", 3)));
    expect(result?.text).toBe("abc$$");
    expect(result?.caret).toBe(4);
  });
});

describe("其它插入命令", () => {
  it("表格骨架含表头、分隔行与数据行", () => {
    const result = apply("x", insertTableSpec(stateOfEmptySelection("x"), 3, 2));
    expect(result?.text).toContain("| 列1 | 列2 | 列3 |");
    expect(result?.text).toContain("| --- | --- | --- |");
    expect((result?.text.match(/^\|  +\|/gm) ?? []).length).toBe(2);
  });

  it("代码块带语言标记", () => {
    expect(apply("x", insertCodeBlockSpec(stateOfEmptySelection("x"), "ts"))?.text).toContain(
      "```ts",
    );
  });

  it("引用 / 任务列表 / 分隔线", () => {
    expect(apply("x", insertQuoteResult())?.text).toContain("> ");
    expect(apply("x", insertTaskListResult())?.text).toContain("- [ ] ");
    expect(apply("x", insertHrResult())?.text).toContain("---");
  });

  it("链接：选中文本成为链接文字，光标落在 url 上", () => {
    const doc = "看这里";
    const state = EditorState.create({ doc, selection: { anchor: 1, head: 3 } });
    const result = apply(doc, insertLinkSpec(state));
    expect(result?.text).toBe("看[这里](url)");
    // url 应当被选中，方便直接输入替换
    expect(result?.text.slice(result.from, result.to)).toBe("url");
  });

  it("图片：没有选中文本时用占位说明", () => {
    expect(apply("x", insertImageSpec(stateOfEmptySelection("x")))?.text).toContain(
      "![图片说明](path)",
    );
  });
});

describe("toggleWrapSpec（粗体 / 斜体 / 行内代码）", () => {
  it("包裹选中文本，并保持选中", () => {
    const doc = "加粗这段";
    const state = EditorState.create({ doc, selection: { anchor: 2, head: 4 } });
    const result = apply(doc, toggleWrapSpec(state, "**"));
    expect(result?.text).toBe("加粗**这段**");
  });

  it("选中内容已含标记时取消标记", () => {
    const doc = "**已加粗**";
    const state = EditorState.create({ doc, selection: { anchor: 0, head: doc.length } });
    expect(apply(doc, toggleWrapSpec(state, "**"))?.text).toBe("已加粗");
  });

  it("标记在选区外侧时也能取消（光标选中文字内部的情形）", () => {
    const doc = "**加粗**";
    const state = EditorState.create({ doc, selection: { anchor: 2, head: 4 } });
    expect(apply(doc, toggleWrapSpec(state, "**"))?.text).toBe("加粗");
  });

  it("斜体不会被粗体标记误伤", () => {
    const doc = "abc";
    const state = EditorState.create({ doc, selection: { anchor: 0, head: 3 } });
    expect(apply(doc, toggleWrapSpec(state, "*"))?.text).toBe("*abc*");
  });
});

describe("文字样式命令", () => {
  it("添加与移除高亮和下划线标签，并保留文本选区", () => {
    const doc = "选中这段文字";
    const state = EditorState.create({ doc, selection: { anchor: 2, head: 6 } });
    const highlighted = apply(doc, toggleTagSpec(state, "mark"));
    expect(highlighted?.text).toBe("选中<mark>这段文字</mark>");
    expect(highlighted?.text.slice(highlighted.from, highlighted.to)).toBe("这段文字");

    const underlined = apply("<u>文字</u>", toggleTagSpec(EditorState.create({
      doc: "<u>文字</u>", selection: { anchor: 3, head: 5 },
    }), "u"));
    expect(underlined?.text).toBe("文字");
  });

  it("代码围栏内部不接受 HTML 样式命令", () => {
    const doc = "```\ncode\n```";
    const state = EditorState.create({ doc, selection: { anchor: 7, head: 11 } });
    expect(toggleTagSpec(state, "mark")).toBeNull();
    expect(setTextStyleSpec(state, "font-size", "20px")).toBeNull();
  });

  it("字号和颜色合并在同一个 span，清除一种样式时保留另一种", () => {
    const selected = "文字";
    const doc = `<span style="font-size: 20px">${selected}</span>`;
    const start = doc.indexOf(selected);
    const state = EditorState.create({ doc, selection: { anchor: start, head: start + selected.length } });
    const colored = apply(doc, setTextStyleSpec(state, "color", "#0b57d0"));
    expect(colored?.text).toBe('<span style="font-size: 20px; color: #0b57d0">文字</span>');

    const coloredStart = colored!.text.indexOf(selected);
    const clearSizeState = EditorState.create({
      doc: colored!.text,
      selection: { anchor: coloredStart, head: coloredStart + selected.length },
    });
    const sizeCleared = apply(colored!.text, setTextStyleSpec(clearSizeState, "font-size", null));
    expect(sizeCleared?.text).toBe('<span style="color: #0b57d0">文字</span>');
  });

  it("只接受安全的字号和颜色值", () => {
    const state = EditorState.create({ doc: "文字", selection: { anchor: 0, head: 2 } });
    expect(setTextStyleSpec(state, "font-size", "72px")).toBeNull();
    expect(setTextStyleSpec(state, "color", "red")).toBeNull();
    expect(setTextStyleSpec(state, "color", "url(javascript:alert(1))")).toBeNull();
  });
});

describe("toggleLinePrefixSpec", () => {
  it("逐行加前缀；全都已有前缀时整体去掉", () => {
    const doc = "a\nb";
    const state = EditorState.create({ doc, selection: { anchor: 0, head: doc.length } });
    const prefixed = apply(doc, toggleLinePrefixSpec(state, "> "));
    expect(prefixed?.text).toBe("> a\n> b");

    // 全选两行后整体去前缀
    const full = EditorState.create({
      doc: "> a\n> b",
      selection: { anchor: 0, head: "> a\n> b".length },
    });
    expect(apply("> a\n> b", toggleLinePrefixSpec(full, "> "))?.text).toBe("a\nb");
  });
});

describe("clearInlineFormattingSpec", () => {
  it("removes nested Markdown and inline HTML wrappers while retaining the selection", () => {
    const selected = "重要内容";
    const doc = `前文 <u><mark><span style=\"font-size: 20px; color: #0b57d0\">${selected}</span></mark></u> 后文`;
    const from = doc.indexOf(selected);
    const state = EditorState.create({ doc, selection: { anchor: from, head: from + selected.length } });
    const result = apply(doc, clearInlineFormattingSpec(state));
    expect(result?.text).toBe(`前文 ${selected} 后文`);
    expect(result?.text.slice(result.from, result.to)).toBe(selected);
  });

  it("removes a Markdown link wrapper around the selected label", () => {
    const doc = "前文 [链接](https://example.com/path_(part)) 后文";
    const selected = "链接";
    const from = doc.indexOf(selected);
    const state = EditorState.create({ doc, selection: { anchor: from, head: from + selected.length } });
    expect(apply(doc, clearInlineFormattingSpec(state))?.text).toBe("前文 链接 后文");
  });

  it("returns no edit when the selection has no adjacent inline format", () => {
    const doc = "plain text";
    const state = EditorState.create({ doc, selection: { anchor: 0, head: doc.length } });
    expect(clearInlineFormattingSpec(state)).toBeNull();
  });
});

describe("specForCommand", () => {
  it("把命令分派到对应的规格函数", () => {
    const state = stateOf("x");
    expect(specForCommand(state, { type: "mathBlock" })).not.toBeNull();
    expect(specForCommand(state, { type: "heading", level: 1 })).not.toBeNull();
    expect(specForCommand(state, { type: "wrap", marker: "**" })).not.toBeNull();
    expect(specForCommand(state, { type: "horizontalRule" })).not.toBeNull();
  });
});

// —— 小工具：让用例读起来更像在描述行为，而不是在拼 boolean ——

function stateOf(doc: string): EditorState {
  return EditorState.create({ doc, selection: { anchor: doc.length } });
}

function stateOfEmptySelection(doc: string, anchor = doc.length): EditorState {
  return EditorState.create({ doc, selection: { anchor } });
}

function insertQuoteResult(): EditSpec | null {
  return specForCommand(stateOf("x"), { type: "quote" });
}
function insertTaskListResult(): EditSpec | null {
  return specForCommand(stateOf("x"), { type: "taskList" });
}
function insertHrResult(): EditSpec | null {
  return specForCommand(stateOf("x"), { type: "horizontalRule" });
}
