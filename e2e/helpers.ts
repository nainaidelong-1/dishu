import { expect, type Page } from "@playwright/test";

/**
 * 端到端共用的编辑器交互辅助。
 *
 * 编辑器是 CodeMirror 6（contenteditable），没有 `fill()` / `toHaveValue()` 可用——
 * 那是 textarea 的交互模型。这里统一用**真实键盘事件**驱动：
 * 点击进入 → 全选 → 删除 → 逐行键入。真实键盘事件也更接近用户的实际操作路径。
 */

/** 用真实键盘事件替换编辑器全文 */
export async function replaceEditorText(page: Page, text: string): Promise<void> {
  await page.getByTestId("editor").locator(".cm-content").click();
  // Ctrl+A 在 CodeMirror 里选中全文；Delete 清空后逐行键入
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    if (index > 0) await page.keyboard.press("Enter");
    if (lines[index] !== "") await page.keyboard.type(lines[index], { delay: 3 });
  }
}

/** 断言编辑器内容包含某段文本（contenteditable 没有 value 概念） */
export async function expectEditorContains(page: Page, text: string): Promise<void> {
  const content = page.getByTestId("editor").locator(".cm-content");
  await expect(content).toContainText(text);
}
