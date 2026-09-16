import { describe, expect, it } from "vitest";

import { validateEntryName } from "./paths";

/**
 * 新建 / 重命名时的名字校验（R-06）。
 *
 * 这一层刻意比系统更严：能在提交前说清楚的，就不要等文件系统报错——
 * 尤其是 Windows 上"结尾是点或空格"这类**会被系统静默去掉**的情况，
 * 用户会觉得"明明建了却没建"。
 */
describe("validateEntryName", () => {
  it("正常名字放行（含中文、空格、点开头的隐藏文件）", () => {
    expect(validateEntryName("notes.md")).toBeNull();
    expect(validateEntryName("第 1 章 概述.md")).toBeNull();
    expect(validateEntryName(".gitignore")).toBeNull();
    expect(validateEntryName("assets")).toBeNull();
    expect(validateEntryName("a.b.c.md")).toBeNull();
  });

  it("空名与只有空白的名字被拒", () => {
    expect(validateEntryName("")).toContain("不能为空");
    expect(validateEntryName("   ")).toContain("不能为空");
  });

  it("首尾空格被拒（用户多半是误粘贴）", () => {
    expect(validateEntryName(" name.md")).toContain("首尾");
    expect(validateEntryName("name.md ")).toContain("首尾");
  });

  it("路径分隔符被拒：改名不是搬家", () => {
    expect(validateEntryName("a/b.md")).toContain("路径分隔符");
    expect(validateEntryName("a\\b.md")).toContain("路径分隔符");
  });

  it("Windows 非法字符被拒", () => {
    for (const char of ["<", ">", ":", '"', "|", "?", "*"]) {
      expect(validateEntryName(`a${char}b.md`), char).toContain("不能包含");
    }
  });

  it("保留设备名被拒（含带扩展名的写法）", () => {
    expect(validateEntryName("CON")).toContain("保留名");
    expect(validateEntryName("con.md")).toContain("保留名");
    expect(validateEntryName("COM1.txt")).toContain("保留名");
    expect(validateEntryName("lpt9")).toContain("保留名");
    // 只有完整匹配才算保留名
    expect(validateEntryName("console.md")).toBeNull();
    expect(validateEntryName("COM10.txt")).toBeNull();
  });

  it("结尾是点或空格被拒（Windows 会静默去掉，最坑的一类）", () => {
    expect(validateEntryName("name.")).toContain("结尾不能是点");
    // 尾随空格会先被"首尾不能有空格"这条更早的检查拦下——提示一样准确
    expect(validateEntryName("name ")).toContain("不能有空格");
    expect(validateEntryName("name . ")).not.toBeNull();
  });

  it("`.` 与 `..` 被拒", () => {
    expect(validateEntryName(".")).toContain("不可用");
    expect(validateEntryName("..")).toContain("不可用");
  });

  it("控制字符被拒", () => {
    expect(validateEntryName("a\u0000b")).toContain("控制字符");
    expect(validateEntryName("a\nb")).toContain("控制字符");
  });
});
