/**
 * 设置的 React 绑定 + 主题应用（R-26）。
 *
 * 主题的落地方式：在 `<html>` 上挂 `theme-light` / `theme-dark` 类，
 * CSS 里 `light-dark()` 依据 `color-scheme` 取值——所以"手动暗色"只需要把
 * color-scheme 锁成 dark，整份样式跟着变，不需要维护两套颜色。
 *
 * 跟随系统（默认）时两个类都不挂，并监听系统主题变化**实时**重挂（R-26 的明确要求，
 * 不是只在启动时读一次）。
 */

import { useCallback, useEffect, useState } from "react";

import { loadSettings, saveSettings, READING_AUTO_MAX_CH, type Settings } from "./settings";

export function resolveTheme(mode: Settings["theme"]): "light" | "dark" {
  if (mode !== "system") return mode === "dark" || mode === "midnight" || mode === "graphite" ? "dark" : "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(mode: Settings["theme"]): void {
  const root = document.documentElement;
  root.classList.remove("theme-light", "theme-dark");
  root.classList.add(`theme-${resolveTheme(mode)}`);
  root.dataset.theme = mode;
}

/**
 * 面板尺寸也写进根元素变量（R-39）：拖拽手柄直接改这几个变量，
 * 好处是拖动过程完全不走 React（每帧 setState 会重渲染整棵树）。
 */
export function applyLayoutStyle(settings: Settings): void {
  const root = document.documentElement;
  root.style.setProperty("--sidebar-w", `${settings.sidebarWidth}px`);
  root.style.setProperty("--outline-h", `${settings.outlineHeight}px`);
}

/**
 * 把阅读排版写入根元素变量（R-27）：预览区与将来的编辑区字号都从这里取。
 *
 * 自适应模式下将页面宽度写为有上限的容器宽度，自定义时使用指定字符宽度——
 * 这样 CSS 侧完全不用改（仍是 `max-width: var(--reading-measure)`），
 * 而"跟着预览区宽度变"与"不失控的软上限"两件事都由这一条 CSS 表达式承担。
 */
export function applyReadingStyle(settings: Settings): void {
  const root = document.documentElement;
  const measure =
    settings.readingWidthMode === "auto"
      ? `min(100%, ${READING_AUTO_MAX_CH}ch)`
      : `${settings.readingMeasure}ch`;
  root.style.setProperty("--reading-measure", measure);
  root.style.setProperty("--leading-read", String(settings.lineHeight));
  root.style.setProperty("--reading-size", `${settings.readingSize}px`);
  root.style.setProperty("--reading-zoom", String(settings.readingZoom / 100));
  root.dataset.readingStyle = settings.readingStyle;
}

export function useSettings(): {
  settings: Settings;
  update(patch: Partial<Settings>): void;
} {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  const update = useCallback((patch: Partial<Settings>): void => {
    setSettings((previous) => {
      const next = { ...previous, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // 主题：应用 + system 模式下实时跟随（R-26）
  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== "system") return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (): void => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [settings.theme]);

  // 阅读排版：写入根元素变量
  useEffect(() => {
    applyReadingStyle(settings);
  }, [settings.readingStyle, settings.readingSize, settings.readingZoom, settings.readingMeasure, settings.readingWidthMode, settings.lineHeight]);

  // 面板尺寸（R-39）：同样写变量，拖拽手柄在拖动时直接改这几个变量
  useEffect(() => {
    applyLayoutStyle(settings);
  }, [settings.sidebarWidth, settings.outlineHeight]);

  return { settings, update };
}
