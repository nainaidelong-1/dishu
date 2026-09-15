import { expect, test } from "@playwright/test";

/**
 * 主链路端到端：打开工作区 → 文件树 → 打开文件 → 编辑 → 保存。
 *
 * 跑在真实浏览器（本机 Edge，无头）+ Vite 开发服务器上。浏览器里没有 Tauri，
 * 因此应用自动落到"浏览器预览模式"，用内存实现驱动同一套界面逻辑——
 * 这正是保留该形态的目的：主链路能在真实浏览器里被自动化验证。
 *
 * 注意覆盖边界：这里验证的是**前端逻辑与真实渲染**。原生文件系统那一层由 Rust 单元测试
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

test("展开嵌套目录并打开其中的文件", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-docs").click();

  await expect(page.getByTestId("tree-item-docs/guide.md")).toBeVisible();
  await page.getByTestId("tree-item-docs/advanced").click();
  await expect(page.getByTestId("tree-item-docs/advanced/tips.md")).toBeVisible();

  await page.getByTestId("tree-item-docs/advanced/tips.md").click();

  await expect(page.getByTestId("current-path")).toContainText("docs/advanced/tips.md");
  await expect(page.getByTestId("editor")).toHaveValue(/小技巧/);
});

test("编辑后保存，再次打开能看到改动确实写回", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();

  await expect(page.getByTestId("editor")).toHaveValue(/示例工作区/);
  await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

  const edited = "# 端到端改过的标题\n\n这一段是测试写入的。\n";
  await page.getByTestId("editor").fill(edited);

  // 出现脏标记，状态栏提示未保存
  await expect(page.getByTestId("dirty-dot")).toBeVisible();
  await expect(page.getByTestId("status-save-state")).toHaveText("未保存");

  await page.getByTestId("save").click();
  await expect(page.getByTestId("status-save-state")).toHaveText("已保存");
  await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

  // 换个文件再回来，内容应当是保存后的版本 —— 证明保存真的落到了存储层
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByTestId("current-path")).toContainText("guide.md");

  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toHaveValue(edited);
});

test("Ctrl+S 触发保存", async ({ page }) => {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();

  await page.getByTestId("editor").fill("用快捷键保存\n");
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
