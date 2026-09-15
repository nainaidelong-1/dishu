/**
 * 「有未保存改动时是否丢弃并继续」的确认入口（R-11）。
 *
 * Tauri 形态用原生 `ask()` 对话框（带警告图标与自定义按钮文案）；
 * 浏览器预览形态退回 `window.confirm`。插件调用失败时也退回 `window.confirm`，
 * 保证"拦得住"这件事不依赖任何一次成功的 IPC。
 */

import type { WorkspaceEnvironment } from "../storage/environment";

export const DISCARD_MESSAGE = "当前文档有未保存的改动，要丢弃这些改动并继续吗？";

export type ConfirmDiscard = () => Promise<boolean>;

export function createConfirmDiscard(kind: WorkspaceEnvironment["kind"]): ConfirmDiscard {
  if (kind !== "tauri") {
    return async () => window.confirm(DISCARD_MESSAGE);
  }

  return async () => {
    try {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      return await ask(DISCARD_MESSAGE, {
        title: "未保存的改动",
        kind: "warning",
        okLabel: "丢弃并继续",
        cancelLabel: "留在当前文档",
      });
    } catch {
      // 权限缺失或 IPC 失败：退回 JS 对话框。拦不住改动丢失比体验差更糟。
      return window.confirm(DISCARD_MESSAGE);
    }
  };
}
