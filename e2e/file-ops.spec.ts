import { expect, test, type Page } from "@playwright/test";

/**
 * 文件操作端到端（R-06）。
 *
 * 浏览器预览模式下走内存存储，删除确认是 `window.confirm`——
 * 所以这里显式接管对话框：Playwright 默认会**自动取消**，不接管的话
 * "删除成功"这条路径根本测不到。
 */

async function openWorkspace(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
}

/** 行内输入名字并回车 */
async function typeName(page: Page, testId: string, name: string): Promise<void> {
  const input = page.getByTestId(testId);
  await expect(input).toBeVisible();
  await input.fill(name);
  await input.press("Enter");
}

test("新建文件：出现在文件树里并被自动打开（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await expect(page.getByTestId("new-file")).toHaveAccessibleName(/新建 Markdown 文件$/);
  await page.getByTestId("new-file").click();
  await typeName(page, "tree-create-input", "notes");

  await expect(page.getByTestId("tree-item-notes.md")).toBeVisible();
  // 新建后顺手打开：状态栏路径切到新文件，编辑器可写
  await expect(page.getByTestId("status-path")).toHaveText("notes.md");
});

test("新建文件夹：出现在文件树里（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("new-directory").click();
  await typeName(page, "tree-create-input", "assets");

  await expect(page.getByTestId("tree-item-assets")).toBeVisible();
});

test("新建位置跟随当前文件所在目录（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();

  await page.getByTestId("new-file").click();
  await typeName(page, "tree-create-input", "chapter.md");

  // 落在 docs/ 下面，而不是工作区根
  await expect(page.getByTestId("tree-item-docs/chapter.md")).toBeVisible();
  await expect(page.getByTestId("tree-item-chapter.md")).toHaveCount(0);
});

test("文件夹行内操作与右键菜单均可新建 Markdown 并自动补全扩展名", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("tree-new-markdown-docs").click();
  await typeName(page, "tree-create-input", "会议记录");
  await expect(page.getByTestId("tree-item-docs/会议记录.md")).toBeVisible();
  await expect(page.getByTestId("status-path")).toHaveText("docs/会议记录.md");

  await page.getByTestId("tree-item-docs").click({ button: "right" });
  await page.getByRole("menuitem", { name: "新建 Markdown 文件", exact: true }).click();
  await typeName(page, "tree-create-input", "周报.MD");
  await expect(page.getByTestId("tree-item-docs/周报.MD")).toBeVisible();
  await expect(page.getByTestId("status-path")).toHaveText("docs/周报.MD");
});

test("名字非法时被本地拦下并说明原因（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("new-file").click();
  const input = page.getByTestId("tree-create-input");
  await input.fill("a/b.md");
  await input.press("Enter");

  await expect(page.getByTestId("tree-create-input-error")).toContainText("路径分隔符");
  await expect(page.getByTestId("tree-item-a/b.md")).toHaveCount(0);
});

test("重命名：文件树上跟着变，打开的文件路径也变（R-06）", async ({ page }) => {
  await openWorkspace(page);
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("status-path")).toHaveText("README.md");

  await page.getByTestId("tree-rename-README.md").click();
  await typeName(page, "tree-rename-input", "GUIDE.md");
  await page.getByRole("button", { name: "重命名", exact: true }).click();

  await expect(page.getByTestId("tree-item-GUIDE.md")).toBeVisible();
  await expect(page.getByTestId("tree-item-README.md")).toHaveCount(0);
  // 打开中的文件跟着改名（内容不动）
  await expect(page.getByTestId("status-path")).toHaveText("GUIDE.md");
});

test("删除：确认框点「移到回收站」后才真的删（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("tree-remove-README.md").click();

  // 确认框是应用内的（不是原生/JS 对话框）：先出现，文件这时还在
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("回收站");
  await expect(page.getByTestId("tree-item-README.md")).toHaveCount(1);

  await page.getByTestId("confirm-ok").click();

  await expect(page.getByTestId("tree-item-README.md")).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("status-message")).toContainText("已移到回收站");
});

test("删除时点取消：文件保持不动（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("tree-remove-README.md").click();
  await page.getByTestId("confirm-cancel").click();

  await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await expect(page.getByTestId("status-message")).toContainText("已取消删除");
});

test("确认框没点之前，什么都不会发生（防静默放行）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("tree-remove-README.md").click();
  await expect(page.getByTestId("confirm-dialog")).toBeVisible();

  // 干等一段时间：文件必须还在（原生 ask() 曾在这种情况下自行返回 true）
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("tree-item-README.md")).toHaveCount(1);
  await expect(page.getByTestId("confirm-dialog")).toBeVisible();
});

test("Esc 取消新建：不留下输入框、也不建文件（R-06）", async ({ page }) => {
  await openWorkspace(page);

  await page.getByTestId("new-file").click();
  const input = page.getByTestId("tree-create-input");
  await input.fill("temp.md");
  await input.press("Escape");

  await expect(page.getByTestId("tree-create-input")).toHaveCount(0);
  await expect(page.getByTestId("tree-item-temp.md")).toHaveCount(0);
});
