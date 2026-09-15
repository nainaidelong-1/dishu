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

import { loadSettings, saveSettings, type Settings } from "./settings";

export function resolveTheme(mode: Settings["theme"]): "light" | "dark" {
  if (mode !== "system") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(mode: Settings["theme"]): void {
  const root = document.documentElement;
  root.classList.remove("theme-light", "theme-dark");
  root.classList.add(`theme-${resolveTheme(mode)}`);
}

/** 把阅读排版写入根元素变量（R-27）：预览区与将来的编辑区字号都从这里取 */
export function applyReadingStyle(settings: Settings): void {
  const root = document.documentElement;
  root.style.setProperty("--reading-size", `${settings.readingSize}px`);
  root.style.setProperty("--reading-measure", `${settings.readingMeasure}ch`);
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
  }, [settings.readingSize, settings.readingMeasure]);

  return { settings, update };
}
