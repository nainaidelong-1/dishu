import { describe, expect, it } from "vitest";

import { OutsideWorkspaceError } from "./types";
import {
  assertInsideWorkspace,
  basenameOf,
  dirnameOf,
  extensionOf,
  isAbsolutePath,
  isMarkdownPath,
  isUnderPath,
  joinRelPath,
  normalizeRelPath,
} from "./paths";

describe("isAbsolutePath", () => {
  it("识别盘符、UNC 与 POSIX 根路径", () => {
    expect(isAbsolutePath("C:\\Users\\me")).toBe(true);
    expect(isAbsolutePath("c:/x")).toBe(true);
    expect(isAbsolutePath("/etc/passwd")).toBe(true);
    expect(isAbsolutePath("\\\\server\\share")).toBe(true);
  });

  it("相对路径与空串不算绝对路径", () => {
    expect(isAbsolutePath("docs/a.md")).toBe(false);
    expect(isAbsolutePath("")).toBe(false);
  });
});

describe("normalizeRelPath", () => {
  it("统一分隔符，去掉空段与 .", () => {
    expect(normalizeRelPath("docs\\guide\\a.md")).toBe("docs/guide/a.md");
    expect(normalizeRelPath("./docs//a.md")).toBe("docs/a.md");
    expect(normalizeRelPath("")).toBe("");
    expect(normalizeRelPath("./")).toBe("");
  });

  it("解析 .. 回到上级", () => {
    expect(normalizeRelPath("docs/api/../intro.md")).toBe("docs/intro.md");
    expect(normalizeRelPath("a/..")).toBe("");
  });

  it("越过根部的 .. 一律拒绝", () => {
    expect(() => normalizeRelPath("..")).toThrow(OutsideWorkspaceError);
    expect(() => normalizeRelPath("../secret")).toThrow(OutsideWorkspaceError);
    expect(() => normalizeRelPath("docs/../../secret")).toThrow(OutsideWorkspaceError);
  });

  it("... 不是上级引用，按普通名字处理", () => {
    expect(normalizeRelPath(".../a.md")).toBe(".../a.md");
  });
});

describe("assertInsideWorkspace", () => {
  it("拒绝绝对路径（NFR-03 安全边界）", () => {
    expect(() => assertInsideWorkspace("C:\\Windows\\System32\\drivers")).toThrow(
      OutsideWorkspaceError,
    );
    expect(() => assertInsideWorkspace("/etc/passwd")).toThrow(OutsideWorkspaceError);
  });

  it("放行合法的相对路径并规范化", () => {
    expect(assertInsideWorkspace("./docs/a.md")).toBe("docs/a.md");
  });
});

describe("dirnameOf / basenameOf", () => {
  it("根目录的父目录仍是根目录", () => {
    expect(dirnameOf("a.md")).toBe("");
    expect(dirnameOf("")).toBe("");
    expect(dirnameOf("docs/a.md")).toBe("docs");
  });

  it("取路径最后一段名字", () => {
    expect(basenameOf("docs/a.md")).toBe("a.md");
    expect(basenameOf("a.md")).toBe("a.md");
    expect(basenameOf("docs")).toBe("docs");
    expect(basenameOf("")).toBe("");
  });
});

describe("isUnderPath", () => {
  it("包含自身与子项，但不把前缀相同的兄弟目录算进来", () => {
    expect(isUnderPath("docs/a.md", "")).toBe(true);
    expect(isUnderPath("docs/a.md", "docs")).toBe(true);
    expect(isUnderPath("docs", "docs")).toBe(true);
    // 关键边界：docs-archive 不是 docs 的子项
    expect(isUnderPath("docs-archive/a.md", "docs")).toBe(false);
    expect(isUnderPath("a.md", "docs")).toBe(false);
  });
});

describe("extensionOf / isMarkdownPath", () => {
  it("扩展名小写化", () => {
    expect(extensionOf("A.MD")).toBe(".md");
    expect(extensionOf("a.tar.gz")).toBe(".gz");
    expect(extensionOf("noext")).toBe("");
    // 隐藏文件不算扩展名
    expect(extensionOf(".gitignore")).toBe("");
  });

  it("P0 默认只认 .md（R-03）", () => {
    expect(isMarkdownPath("docs/a.md")).toBe(true);
    expect(isMarkdownPath("docs/a.MD")).toBe(true);
    expect(isMarkdownPath("docs/a.markdown")).toBe(false);
    expect(isMarkdownPath("docs/a.txt")).toBe(false);
  });

  it("扩展名清单可配置（开放问题 #2 的预留）", () => {
    expect(isMarkdownPath("a.markdown", [".md", ".markdown"])).toBe(true);
  });
});

describe("joinRelPath", () => {
  it("拼接并规范化", () => {
    expect(joinRelPath("docs", "guide", "a.md")).toBe("docs/guide/a.md");
    expect(joinRelPath("", "a.md")).toBe("a.md");
    expect(joinRelPath("docs/", "/a.md")).toBe("docs/a.md");
  });
});
