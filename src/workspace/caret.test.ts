import { describe, expect, it } from "vitest";

import { caretPosition, countWords } from "./caret";

describe("caretPosition", () => {
  it("起点是 1 行 1 列", () => {
    expect(caretPosition("abc", 0)).toEqual({ line: 1, column: 1 });
  });

  it("同一行内按偏移量推进列号", () => {
    expect(caretPosition("abc", 2)).toEqual({ line: 1, column: 3 });
    expect(caretPosition("abc", 3)).toEqual({ line: 1, column: 4 });
  });

  it("换行后行号递增、列号复位", () => {
    const text = "line1\nline2\nline3";
    expect(caretPosition(text, 6)).toEqual({ line: 2, column: 1 });
    expect(caretPosition(text, 8)).toEqual({ line: 2, column: 3 });
    expect(caretPosition(text, 12)).toEqual({ line: 3, column: 1 });
  });

  it("CRLF 文本按 LF 归一后的口径计算（编辑器里已统一为 LF）", () => {
    expect(caretPosition("a\nb", 2)).toEqual({ line: 2, column: 1 });
  });

  it("偏移量越界时夹到合法范围", () => {
    expect(caretPosition("abc", -5)).toEqual({ line: 1, column: 1 });
    expect(caretPosition("abc", 99)).toEqual({ line: 1, column: 4 });
    expect(caretPosition("", 5)).toEqual({ line: 1, column: 1 });
  });
});

describe("countWords", () => {
  it("空白文本算 0", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   \n  ")).toBe(0);
  });

  it("英文按空白分词", () => {
    expect(countWords("hello world")).toBe(2);
    expect(countWords("a  b\tc")).toBe(3);
  });

  it("中日韩字符逐字计数", () => {
    expect(countWords("你好世界")).toBe(4);
  });

  it("中英混排分别计数", () => {
    expect(countWords("你好 world")).toBe(3);
    expect(countWords("标题 title 正文")).toBe(5);
  });
});
