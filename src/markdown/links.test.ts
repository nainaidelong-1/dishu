/**
 * 预览区链接处理测试（R-19）。
 *
 * 这里最重要的一条不变量是「**不让 webview 自己导航**」：分类逻辑把相对链接判为
 * unsupported，正是为了让上层拦住它——若某天有人"顺手"放宽成 external，
 * 打开工作区内的相对链接就会把整个应用界面顶掉。所以这条要测到。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { openUrlMock } = vi.hoisted(() => ({ openUrlMock: vi.fn() }));

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: openUrlMock }));

const { classifyLink, isExternalUrl, openExternalUrl } = await import("./links");

describe("classifyLink", () => {
  it("页内锚点", () => {
    expect(classifyLink("#用法")).toBe("anchor");
    expect(classifyLink("#section-1")).toBe("anchor");
  });

  it("http / https / mailto 交给系统浏览器", () => {
    expect(classifyLink("https://example.com")).toBe("external");
    expect(classifyLink("http://example.com/a?b=1#c")).toBe("external");
    expect(classifyLink("HTTPS://EXAMPLE.COM")).toBe("external");
    expect(classifyLink("mailto:a@example.com")).toBe("external");
  });

  it("前后空白不影响判断", () => {
    expect(classifyLink("  https://example.com  ")).toBe("external");
    expect(classifyLink("  #锚点  ")).toBe("anchor");
  });

  it("工作区内的相对路径判为 relative —— 交给上层在工作区里打开（R-19）", () => {
    // 曾经的实现用 `new URL(href, base)` 判断，相对路径会借用基准地址的协议变成 http，
    // 于是被判成 external。那样点击工作区内的链接会把整个应用界面导航走。
    // 这条用例就是那次修正的回归测试。
    expect(classifyLink("docs/guide.md")).toBe("relative");
    expect(classifyLink("./assets/a.png")).toBe("relative");
    expect(classifyLink("../readme.md")).toBe("relative");
    expect(classifyLink("/absolute/path.md")).toBe("relative");
    expect(classifyLink("img.png")).toBe("relative");
  });

  it("协议相对地址（//host）也不放行 —— 罕见写法，宁可拒绝", () => {
    expect(classifyLink("//example.com/a")).toBe("unsupported");
  });

  it("危险协议判为不支持", () => {
    expect(classifyLink("javascript:alert(1)")).toBe("unsupported");
    expect(classifyLink("JaVaScRiPt:alert(1)")).toBe("unsupported");
    expect(classifyLink("data:text/html,<script>x</script>")).toBe("unsupported");
    expect(classifyLink("file:///C:/Windows/System32/calc.exe")).toBe("unsupported");
    expect(classifyLink("vbscript:msgbox")).toBe("unsupported");
  });

  it("空链接判为不支持", () => {
    expect(classifyLink("")).toBe("unsupported");
    expect(classifyLink("   ")).toBe("unsupported");
  });
});

describe("isExternalUrl", () => {
  it("只放行 http / https / mailto", () => {
    expect(isExternalUrl("https://example.com")).toBe(true);
    expect(isExternalUrl("http://example.com")).toBe(true);
    expect(isExternalUrl("  https://example.com  ")).toBe(true);
    expect(isExternalUrl("mailto:a@example.com")).toBe(true);
  });

  it("相对路径与危险协议一律不放行", () => {
    expect(isExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isExternalUrl("relative/path")).toBe(false);
    expect(isExternalUrl("不是地址")).toBe(false);
    expect(isExternalUrl("")).toBe(false);
  });

  it("与 classifyLink 的判断保持一致（只有一个概念：能不能交给系统打开）", () => {
    for (const href of [
      "https://example.com",
      "mailto:a@example.com",
      "docs/a.md",
      "javascript:alert(1)",
      "#锚点",
    ]) {
      expect(isExternalUrl(href), href).toBe(classifyLink(href) === "external");
    }
  });
});

describe("openExternalUrl", () => {
  const originalOpen = window.open;

  beforeEach(() => {
    openUrlMock.mockReset();
  });

  afterEach(() => {
    window.open = originalOpen;
  });

  it("非 web 地址不调用任何外部程序", async () => {
    expect(await openExternalUrl("javascript:alert(1)")).toBe(false);
    expect(await openExternalUrl("docs/a.md")).toBe(false);
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it("优先用 opener 插件（真正的交给系统浏览器）", async () => {
    openUrlMock.mockResolvedValue(undefined);
    expect(await openExternalUrl("https://example.com")).toBe(true);
    expect(openUrlMock).toHaveBeenCalledWith("https://example.com");
  });

  it("插件不可用时退回 window.open（浏览器预览模式）", async () => {
    openUrlMock.mockRejectedValue(new Error("没有 Tauri 环境"));
    const openStub = vi.fn(() => ({}) as Window);
    window.open = openStub as unknown as typeof window.open;

    expect(await openExternalUrl("https://example.com")).toBe(true);
    expect(openStub).toHaveBeenCalledWith("https://example.com", "_blank", "noopener,noreferrer");
  });

  it("两条路都不通时返回 false，而不是抛错", async () => {
    openUrlMock.mockRejectedValue(new Error("没有 Tauri 环境"));
    window.open = vi.fn(() => null) as unknown as typeof window.open;

    expect(await openExternalUrl("https://example.com")).toBe(false);
  });
});
