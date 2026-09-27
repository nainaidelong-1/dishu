/**
 * 两处"要不要继续"的确认文案与类型（R-06 删除 / R-11 离开保护）。
 *
 * 这里只放**文案与契约**：具体怎么问由界面决定（见 `components/ConfirmDialog.tsx`）。
 * 之所以从原生对话框换成应用内模态，理由写在那个文件顶部——
 * 实测原生 `ask()` 会在无人点击时返回 true，破坏性操作的确认不能被静默放行。
 */

export const DISCARD_MESSAGE = "当前文档有未保存的改动，要丢弃这些改动并继续吗？";

export function deleteMessage(what: string): string {
  return `「${what}」会被移到系统回收站，可以再找回来。`;
}

/** 有未保存改动时的离开确认；返回 true 表示改动已保存或用户选择丢弃。 */
export interface DirtyDocumentReference {
  workspaceRoot: string;
  path: string;
}

export type ConfirmDiscard = (documents: DirtyDocumentReference[]) => Promise<boolean>;

/** 破坏性操作的确认；message 已由调用方拼好 */
export type ConfirmDelete = (message: string) => Promise<boolean>;
