/**
 * 「把文件/目录移到回收站」的确认入口（R-06）。
 *
 * 与 `confirmDiscard`（R-11）同一套做法：Tauri 用原生对话框、浏览器退回
 * `window.confirm`、插件失败也退回——**破坏性操作不能因为一次 IPC 失败就失去确认**。
 *
 * 注意文案要说清"去哪了"：本项目删除走系统回收站（NFR-03），
 * 说"移到回收站"而不是"永久删除"，用户才敢点。
 */

import type { WorkspaceEnvironment } from "../storage/environment";

export function deleteMessage(what: string): string {
  return `把「${what}」移到系统回收站？目录会连同其中的内容一起移走。`;
}

export type ConfirmDelete = (message: string) => Promise<boolean>;

export function createConfirmDelete(kind: WorkspaceEnvironment["kind"]): ConfirmDelete {
  if (kind !== "tauri") {
    return async (message) => window.confirm(message);
  }

  return async (message) => {
    try {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      return await ask(message, {
        title: "确认删除",
        kind: "warning",
        okLabel: "移到回收站",
        cancelLabel: "取消",
      });
    } catch {
      return window.confirm(message);
    }
  };
}
