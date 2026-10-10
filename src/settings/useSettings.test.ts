/**
 * 主题应用测试（R-26）。
 *
 * 关键要求是「跟随系统时需响应系统主题实时切换」——
 * 只在启动时读一次 matchMedia 是不满足的，这里用 mock 的 MediaQueryList 验证监听确实挂上了。
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { READING_AUTO_MAX_CH } from "./settings";
import { applyTheme, resolveTheme, useSettings } from "./useSettings";

type ThemeChangeListener = (event: { matches: boolean }) => void;

const mediaListeners = new Set<ThemeChangeListener>();
let systemPrefersDark = false;

/**
 * 把可受控的 matchMedia 装到 window 上。
 * 不用 vi.stubGlobal：vitest 的 jsdom 环境里 globalThis 与 window 可能不是同一个对象，
 * 而 useSettings 读的是 window.matchMedia——直接改 window 才是确定生效的。
 */
function mockMatchMedia(): void {
  const impl = (query: string): MediaQueryList =>
    ({
      matches: query.includes("dark") ? systemPrefersDark : !systemPrefersDark,
      media: query,
      onchange: null,
      addListener: (): void => {},
      removeListener: (): void => {},
      addEventListener: (_type: string, listener: ThemeChangeListener): void => {
        mediaListeners.add(listener);
      },
      removeEventListener: (_type: string, listener: ThemeChangeListener): void => {
        mediaListeners.delete(listener);
      },
      dispatchEvent: (): boolean => false,
    }) as unknown as MediaQueryList;

  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn(impl),
  });
}

function setSystemTheme(prefersDark: boolean): void {
  systemPrefersDark = prefersDark;
  for (const listener of mediaListeners) listener({ matches: prefersDark });
}

afterEach(() => {
  mediaListeners.clear();
  systemPrefersDark = false;
  document.documentElement.className = "";
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.readingStyle;
  document.documentElement.style.cssText = "";
  // 主题在用例之间会写 localStorage，不清掉会污染下一个用例的初始值
  window.localStorage.clear();
});

describe("resolveTheme", () => {
  it("手动模式直接返回", () => {
    mockMatchMedia();
    expect(resolveTheme("light")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("white")).toBe("light");
    expect(resolveTheme("warm")).toBe("light");
    expect(resolveTheme("sage")).toBe("light");
    expect(resolveTheme("midnight")).toBe("dark");
  });

  it("跟随系统读 matchMedia", () => {
    mockMatchMedia();
    systemPrefersDark = true;
    expect(resolveTheme("system")).toBe("dark");
    systemPrefersDark = false;
    expect(resolveTheme("system")).toBe("light");
  });
});

describe("applyTheme", () => {
  it("浅色预设锁定亮色，切换时替换调色板并保留其它 html 类", () => {
    systemPrefersDark = true;
    document.documentElement.className = "app-test";
    applyTheme("white");
    expect(document.documentElement).toHaveClass("theme-light", "app-test");
    expect(document.documentElement.dataset.theme).toBe("white");
    applyTheme("warm");
    expect(document.documentElement.dataset.theme).toBe("warm");
    applyTheme("dark");
    expect(document.documentElement).toHaveClass("theme-dark");
    expect(document.documentElement).not.toHaveClass("theme-light");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
  it("在 html 上挂对应的主题类", () => {
    document.documentElement.className = "";
    applyTheme("dark");
    expect(document.documentElement).toHaveClass("theme-dark");

    applyTheme("light");
    expect(document.documentElement).toHaveClass("theme-light");
    expect(document.documentElement).not.toHaveClass("theme-dark");
  });
});

describe("useSettings", () => {
  it("旧的铺满设置自动使用自适应，下一次保存写回兼容值", () => {
    mockMatchMedia();
    localStorage.setItem("mdreader.settings.v1", JSON.stringify({ readingWidthMode: "full", readingZoom: 125, theme: "warm" }));
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toMatchObject({ readingWidthMode: "auto", readingZoom: 125, theme: "warm" });
    expect(document.documentElement.style.getPropertyValue("--reading-measure")).toBe(`min(100%, ${READING_AUTO_MAX_CH}ch)`);
    act(() => { result.current.update({ readingSize: 18 }); });
    expect(JSON.parse(localStorage.getItem("mdreader.settings.v1")!)).toMatchObject({ readingWidthMode: "auto", readingZoom: 125, theme: "warm", readingSize: 18 });
  });
  it("页面缩放与自定义宽度即时应用、持久化，并与界面尺寸分离", () => {
    mockMatchMedia();
    const { result } = renderHook(() => useSettings());
    act(() => { result.current.update({ readingZoom: 125, readingWidthMode: "fixed", readingMeasure: 100, theme: "white" }); });
    expect(document.documentElement.style.getPropertyValue("--reading-zoom")).toBe("1.25");
    expect(document.documentElement.style.getPropertyValue("--reading-measure")).toBe("100ch");
    expect(document.documentElement.style.getPropertyValue("--reading-size")).toBe("16px");
    expect(JSON.parse(localStorage.getItem("mdreader.settings.v1")!)).toMatchObject({ readingZoom: 125, readingWidthMode: "fixed", readingMeasure: 100, theme: "white" });
    expect(mediaListeners.size).toBe(0);
  });
  it("update 合并字段并写回存储", () => {
    mockMatchMedia();
    const { result } = renderHook(() => useSettings());

    act(() => {
      result.current.update({ theme: "dark" });
    });

    expect(result.current.settings.theme).toBe("dark");
    expect(result.current.settings.readingSize).toBe(16); // 其余字段不动
  });

  it("跟随系统时挂上系统主题监听，切换实时生效（R-26）", () => {
    mockMatchMedia();
    systemPrefersDark = false;
    renderHook(() => useSettings());

    expect(document.documentElement).toHaveClass("theme-light");

    // 用户在系统设置里切到深色 → 应用立刻跟着变，不需要重启
    act(() => {
      setSystemTheme(true);
    });
    expect(document.documentElement).toHaveClass("theme-dark");
  });

  it("手动指定主题后不再跟随系统变化", () => {
    mockMatchMedia();
    systemPrefersDark = false;
    const { result } = renderHook(() => useSettings());
    expect(document.documentElement).toHaveClass("theme-light");

    // system 模式下确实挂上了系统主题监听
    expect(mediaListeners.size).toBe(1);

    act(() => {
      result.current.update({ theme: "light" });
    });
    expect(document.documentElement).toHaveClass("theme-light");

    // 切到手动模式后监听被移除：系统再怎么变，界面也不跟着变
    expect(mediaListeners.size).toBe(0);
    act(() => {
      setSystemTheme(true);
    });
    expect(document.documentElement).toHaveClass("theme-light");
  });

  it("新增配色把亮色和深色预设映射到正确的浏览器色彩方案", () => {
    applyTheme("sage");
    expect(document.documentElement).toHaveAttribute("data-theme", "sage");
    expect(document.documentElement).toHaveClass("theme-light");
    applyTheme("lavender");
    expect(document.documentElement).toHaveAttribute("data-theme", "lavender");
    expect(document.documentElement).toHaveClass("theme-light");
    applyTheme("ocean");
    expect(document.documentElement).toHaveAttribute("data-theme", "ocean");
    expect(document.documentElement).toHaveClass("theme-light");
    applyTheme("midnight");
    expect(document.documentElement).toHaveAttribute("data-theme", "midnight");
    expect(document.documentElement).toHaveClass("theme-dark");
    applyTheme("graphite");
    expect(document.documentElement).toHaveAttribute("data-theme", "graphite");
    expect(document.documentElement).toHaveClass("theme-dark");
  });

  it("文字风格应用到根元素并随设置变化", () => {
    mockMatchMedia();
    const { result } = renderHook(() => useSettings());
    act(() => { result.current.update({ readingStyle: "editorial" }); });
    expect(document.documentElement.dataset.readingStyle).toBe("editorial");
    expect(JSON.parse(localStorage.getItem("mdreader.settings.v1")!).readingStyle).toBe("editorial");
    act(() => { result.current.update({ readingStyle: "literary" }); });
    expect(document.documentElement.dataset.readingStyle).toBe("literary");
    expect(JSON.parse(localStorage.getItem("mdreader.settings.v1")!).readingStyle).toBe("literary");
  });

  it("自适应模式下宽度是「跟随容器 + 软上限」（R-27）", () => {
    mockMatchMedia();
    renderHook(() => useSettings());

    expect(document.documentElement.style.getPropertyValue("--reading-measure")).toBe(
      `min(100%, ${READING_AUTO_MAX_CH}ch)`,
    );
  });

  it("固定模式下宽度用滑杆的值（R-27）", () => {
    mockMatchMedia();
    const { result } = renderHook(() => useSettings());

    act(() => {
      result.current.update({
        readingWidthMode: "fixed",
        readingSize: 19,
        readingMeasure: 82,
      });
    });

    expect(document.documentElement.style.getPropertyValue("--reading-size")).toBe("19px");
    expect(document.documentElement.style.getPropertyValue("--reading-measure")).toBe("82ch");
  });

  it("两种模式来回切换时变量跟着变", () => {
    mockMatchMedia();
    const { result } = renderHook(() => useSettings());

    act(() => {
      result.current.update({ readingWidthMode: "fixed", readingMeasure: 60 });
    });
    expect(document.documentElement.style.getPropertyValue("--reading-measure")).toBe("60ch");

    act(() => {
      result.current.update({ readingWidthMode: "auto" });
    });
    expect(document.documentElement.style.getPropertyValue("--reading-measure")).toBe(
      `min(100%, ${READING_AUTO_MAX_CH}ch)`,
    );
  });
});
