import { expect, test } from "@playwright/test";

import { expectEditorContains, replaceEditorText } from "./helpers";

/**
 * 主链路端到端：打开工作区 → 文件树 → 打开文件 → 编辑 → 保存。
 *
 * 跑在真实浏览器（本机 Edge，无头）+ Vite 开发服务器上。浏览器里没有 Tauri，
 * 因此应用自动落到"浏览器预览模式"，用内存实现驱动同一套界面逻辑——
 * 这正是保留该形态的目的：主链路能在真实浏览器里被自动化验证。
 *
 * 编辑器现在是 CodeMirror 6（contenteditable），**不能用 `fill()` / `toHaveValue()`**
 * ——那是 textarea 的交互模型。统一改用真实键盘事件（见 helpers.ts），
 * 这也是更接近用户的验证方式。
 *
 * 覆盖边界：这里验证的是**前端逻辑与真实渲染**。原生文件系统那一层由 Rust 单元测试
 * 与 `src/storage/tauri.test.ts` 的契约测试覆盖；外壳级端到端（窗口、原生对话框）需要
 * tauri-driver，属 P1，见 docs/spec.md 第 7 节。
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("打开工作区后能看到文件树，且默认只显示 Markdown", async ({ page }) => {
  await expect(page.getByTestId("browser-badge")).toBeVisible();

  await page.getByTestId("open-workspace").click();

  await expect(page.getByTestId("workspace-name")).toHaveText("sample-workspace");
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await expect(page.getByTestId("tree-item-docs")).toBeVisible();
  // notes.txt 不是 Markdown，默认不出现
  await expect(page.getByTestId("tree-item-notes.txt")).toHaveCount(0);

  await page.getByTestId("only-markdown").uncheck();
  await expect(page.getByTestId("tree-item-notes.txt")).toBeVisible();
});

test("CodeMirror 编辑器就位：行号槽、可编辑内容区、Markdown 语法着色", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByRole("tab", { name: /README\.md/ })).toHaveAttribute("aria-selected", "true");

  const editor = page.getByTestId("editor");
  // CodeMirror 的结构：行号槽 + 可编辑内容区
  await expect(editor.locator(".cm-gutters")).toBeVisible();
  const content = editor.locator(".cm-content");
  await expect(content).toHaveAttribute("contenteditable", "true");
  await expect(content).toContainText("示例工作区");

  // Markdown 语法着色生效：标题行里的文字应当是加粗的（HighlightStyle 对 heading 的处理）
  const headingLine = editor.locator(".cm-line", { hasText: "示例工作区" });
  await expect(headingLine).toBeVisible();
  const weight = await headingLine.evaluate((element) => {
    const nodes = [element, ...Array.from(element.children)];
    return Math.max(...nodes.map((node) => Number(getComputedStyle(node).fontWeight) || 0));
  });
  expect(weight, "标题行应当被 Markdown 高亮加粗").toBeGreaterThanOrEqual(600);
});

test("展开嵌套目录并打开其中的文件", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-docs").click();

  await expect(page.getByTestId("tree-item-docs/guide.md")).toBeVisible();
  await page.getByTestId("tree-item-docs/advanced").click();
  await expect(page.getByTestId("tree-item-docs/advanced/tips.md")).toBeVisible();

  await page.getByTestId("tree-item-docs/advanced/tips.md").click();

  const selectedTab = page.getByRole("tab", { name: /tips\.md/ });
  await expect(selectedTab).toHaveAttribute("aria-selected", "true");
  await expect(selectedTab).toHaveAttribute("title", /docs\/advanced\/tips\.md$/);
  await expectEditorContains(page, "小技巧");
});

test("编辑后保存，再次打开能看到改动确实写回", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();

  await expectEditorContains(page, "示例工作区");
  await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

  // 换成更完整的文档：分屏模式下还能顺带验证预览跟着更新
  const edited = "# 端到端改过的标题\n\n这一段是**测试写入**的。\n";
  await replaceEditorText(page, edited);

  // 出现脏标记，状态栏提示未保存；预览同步渲染出 strong
  await expect(page.getByTestId("dirty-dot")).toBeVisible();
  await expect(page.getByTestId("status-save-state")).toHaveText("未保存");
  await expect(page.getByTestId("preview").locator("strong")).toHaveText("测试写入");

  await page.getByTestId("save").click();
  await expect(page.getByTestId("status-save-state")).toHaveText("已保存");
  await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

  // 换个文件再回来，内容应当是保存后的版本 —— 证明保存真的落到了存储层
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByRole("tab", { name: /guide\.md/ })).toHaveAttribute("aria-selected", "true");

  await page.getByTestId("tree-item-README.md").click();
  await expectEditorContains(page, "端到端改过的标题");
  // 切回文档后恢复保存前的光标位置（R-42）
  await expect(page.getByTestId("status-caret")).toContainText("行 4");
});

test("Ctrl+S 触发保存", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();

  await replaceEditorText(page, "用快捷键保存");
  await expect(page.getByTestId("dirty-dot")).toBeVisible();

  await page.keyboard.press("Control+s");

  await expect(page.getByTestId("status-save-state")).toHaveText("已保存");
});

test("状态栏显示光标位置与字数", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();

  await expect(page.getByTestId("status-caret")).toContainText("行 1");
  // 光标移到第二行开头
  await page.getByTestId("editor").click();
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("status-caret")).toContainText("行 2");

  await expect(page.getByTestId("status-words")).not.toHaveText("0 字");
});

test("Ctrl+F 打开文档内查找面板（R-24 的功能基座）", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();

  // 焦点必须先落在编辑器里，CodeMirror 的快捷键才收得到
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+f");

  // CodeMirror 的搜索面板是 .cm-panels 里的输入框（输入框没有 type 属性，按 class 找）
  const panel = page.getByTestId("editor").locator(".cm-panel.cm-search");
  await expect(panel).toBeVisible();
  await expect(panel.locator("input.cm-textfield[name=search]")).toBeVisible();

  // 关掉，别影响后面的用例
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});
