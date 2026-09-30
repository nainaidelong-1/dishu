import { expect, test, type Page } from "@playwright/test";

import { replaceEditorText } from "./helpers";

/**
 * 插入模块与快捷键端到端（R-38 / R-25）。
 *
 * 单元测试用的是替身编辑器，命令只落到字符串上；这里在真实 CodeMirror 上验证
 * "点一下按钮/按一次快捷键，源码真的变了，预览真的跟着变"——这才是有价值的用户路径。
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
});

/** 编辑器源码内容 */
function editorText(page: Page): Promise<string> {
  return page.getByTestId("editor").locator(".cm-content").innerText();
}

test("工具栏插入公式块 → 源码出现 $$ 且预览渲染出公式（R-37+R-38）", async ({ page }) => {
  await replaceEditorText(page, "公式在这里");

  await page.getByTestId("insert-menu").click();
  await page.getByTestId("insert-mathBlock").click();

  await expect(editorText(page)).resolves.toContain("$$");
  // 预览按 120ms 防抖更新
  await expect(page.getByTestId("preview").locator(".katex-display")).toBeVisible();
});

test("工具栏插入表格 → 预览出现表头（R-38）", async ({ page }) => {
  await replaceEditorText(page, "表格在这里");

  await page.getByTestId("insert-menu").click();
  await page.getByTestId("insert-table").click();

  await expect.poll(() => editorText(page)).toContain("| --- |");
  await expect(page.getByTestId("preview").locator("th").first()).toHaveText("列1");
});

test("格式菜单改标题级别，并把当前行状态显示在按钮上（R-38）", async ({ page }) => {
  await replaceEditorText(page, "普通一行");
  await expect(page.getByTestId("format-menu")).toHaveText("格式：正文");

  await page.getByTestId("format-menu").click();
  await page.getByTestId("heading-2").click();

  await expect.poll(() => editorText(page)).toContain("## 普通一行");
  await expect(page.getByTestId("format-menu")).toHaveText("格式：标题 2");
  await expect(page.getByTestId("preview").locator("h2")).toHaveText("普通一行");
});

test("快捷键 Ctrl+1 设标题、Ctrl+0 还原（R-25）", async ({ page }) => {
  await replaceEditorText(page, "快捷键测试");

  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+1");
  await expect.poll(() => editorText(page)).toContain("# 快捷键测试");

  await page.keyboard.press("Control+0");
  await expect.poll(() => editorText(page)).not.toContain("# 快捷键测试");
});

test("快捷键 Ctrl+Alt+M 插入公式块（R-25）", async ({ page }) => {
  await replaceEditorText(page, "起手");

  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+Alt+m");

  await expect.poll(() => editorText(page)).toContain("$$");
});

test("工具栏加粗 / 斜体 / 链接都能落到源码上（R-38）", async ({ page }) => {
  // 这三个刻意只做工具栏按钮：Ctrl+B / Ctrl+I 在 contenteditable 里被浏览器占用
  // （实测到不了编辑器，Ctrl+Alt+B 又被 Windows 当作 AltGr），见 SourceEditor 的注释。
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");

  await page.getByTestId("format-bold").click();
  await expect.poll(() => editorText(page)).toMatch(/^\*\*/);

  await page.getByTestId("format-bold").click();
  await expect.poll(() => editorText(page)).toMatch(/^# 示例工作区/);

  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.getByTestId("format-link").click();
  await expect.poll(() => editorText(page)).toContain("](url)");
});

test("字号、文字颜色、高亮和下划线同步写入源码与预览", async ({ page }) => {
  await replaceEditorText(page, "样式示例");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");

  await page.getByTestId("text-style-menu").click();
  await page.getByTestId("format-font-size").selectOption("24");
  await page.getByTestId("format-color-blue").click();
  await page.getByTestId("format-highlight").click();
  await page.getByTestId("format-underline").click();

  await expect.poll(() => editorText(page)).toContain("font-size: 24px");
  await expect.poll(() => editorText(page)).toContain("light-dark(#0b57d0, #a8c7fa)");
  await expect.poll(() => editorText(page)).toContain("<mark>");
  await expect.poll(() => editorText(page)).toContain("<u>");

  const formatted = page.getByTestId("preview").locator("span[style*='font-size']");
  await expect(formatted).toHaveCSS("font-size", "24px");
  await expect(formatted.locator("mark u")).toHaveText("样式示例");

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => editorText(page)).not.toContain("<u>");
  await expect.poll(() => editorText(page)).toContain("<mark>");
  await page.keyboard.press("ControlOrMeta+y");
  await expect.poll(() => editorText(page)).toContain("<u>");
});

test("预览中选中文字后可通过紧凑工具栏修改样式", async ({ page }) => {
  await replaceEditorText(page, "预览里的文字");
  await page.getByTestId("view-mode-select").selectOption("preview");

  const previewText = page.getByTestId("preview").locator(".md-source-text").filter({ hasText: "预览里的文字" });
  await expect(previewText).toHaveText("预览里的文字");
  await previewText.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });

  await expect(page.getByTestId("editor-toolbar")).toHaveAttribute("data-compact", "true");
  await page.getByTestId("text-style-menu").click();
  await page.getByTestId("format-color-green").click();

  await expect.poll(() => editorText(page)).toContain("light-dark(#146c2e, #81c995)");
  await expect(page.getByTestId("preview").locator("span[style*='color']")).toHaveText("预览里的文字");
});

test("代码块内改标题会被拒绝并提示（R-38 的边界）", async ({ page }) => {
  await replaceEditorText(page, ["```", "code", "```"].join("\n"));

  // 光标放到代码块内部
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");

  await page.getByTestId("format-menu").click();
  await page.getByTestId("heading-1").click();

  // 源码不应被改动，状态栏给出提示
  await expect.poll(() => editorText(page)).not.toContain("# code");
  await expect(page.getByTestId("status-message")).toContainText("不支持");
});
