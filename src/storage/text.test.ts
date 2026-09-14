import { describe, expect, it } from "vitest";

import { applyEol, countLines, detectEol, toLf } from "./text";

describe("detectEol", () => {
  it("以第一个换行为准", () => {
    expect(detectEol("a\r\nb")).toBe("crlf");
    expect(detectEol("a\nb")).toBe("lf");
    expect(detectEol("a\r\nb\nc")).toBe("crlf");
    expect(detectEol("a\nb\r\nc")).toBe("lf");
  });

  it("没有任何换行时按 lf 处理", () => {
    expect(detectEol("单行文本")).toBe("lf");
    expect(detectEol("")).toBe("lf");
  });
});

describe("toLf / applyEol", () => {
  it("统一为 LF", () => {
    expect(toLf("a\r\nb\r\n")).toBe("a\nb\n");
    expect(toLf("a\nb")).toBe("a\nb");
  });

  it("按指定风格还原，且往返一致", () => {
    expect(applyEol("a\nb", "crlf")).toBe("a\r\nb");
    expect(applyEol("a\r\nb", "lf")).toBe("a\nb");

    const original = "a\r\nb\r\n";
    expect(applyEol(toLf(original), "crlf")).toBe(original);
  });
});

describe("countLines", () => {
  it("空文本算 0 行（与常见编辑器口径一致）", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("a")).toBe(1);
    expect(countLines("a\nb")).toBe(2);
    expect(countLines("a\r\nb")).toBe(2);
  });
});
