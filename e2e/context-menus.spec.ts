import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const artifacts = resolve(process.cwd(), "output/playwright/context-menus");
const menuAction = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true }).click();
async function capture(page: Page, name: string) {
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name), animations: "disabled" });
}
async function openWorkspace(page: Page) {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
}
async function setText(page: Page, markdown: string) {
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(markdown);
}
async function secondTab(page: Page) {
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
}

test("inactive tabs have targeted close actions and Escape restores keyboard focus", async ({ page }) => {
  await openWorkspace(page);
  await secondTab(page);
  const readme = page.getByRole("tab", { name: /README.md/ });
  await readme.click({ button: "right" });
  await expect(readme).toHaveAttribute("aria-selected", "false");
  await capture(page, "tab-menu.png");
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "复制文件路径" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(readme).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu", { name: "标签快捷菜单" })).toBeVisible();
  await menuAction(page, "关闭右侧标签");
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.getByRole("tab")).toContainText("README.md");
});

test("navigation titles and blank space offer directory, sort, filter and outline actions", async ({ page }) => {
  await openWorkspace(page);
  await page.getByText("文件库", { exact: true }).click({ button: "right" });
  await menuAction(page, "按修改时间排序");
  await expect(page.getByRole("combobox", { name: "文件排序" })).toHaveValue("modified");
  const sidebar = page.getByRole("complementary", { name: "工作区" });
  const box = (await sidebar.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 10, { button: "right" });
  await expect(page.getByRole("menu", { name: "导航快捷菜单" })).toBeVisible();
  await menuAction(page, "显示所有文件");
  await expect(page.getByTestId("tree-item-notes.txt")).toBeVisible();
  await page.getByText("文件库", { exact: true }).click({ button: "right" });
  await menuAction(page, "隐藏大纲");
  await expect(page.getByRole("region", { name: "大纲" })).toHaveCount(0);
  await page.locator(".app-title").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "添加文件夹", exact: true })).toBeEnabled();
  await capture(page, "navigation-menu.png");
  await menuAction(page, "快速打开文件");
  await expect(page.getByRole("dialog", { name: "快速打开文件" })).toBeVisible();
});

test("blank tab strip manages the panel and routes quick open to that panel", async ({ page }) => {
  await openWorkspace(page);
  const primary = page.getByTestId("document-panel-primary");
  const strip = (await primary.getByRole("tablist").boundingBox())!;
  await page.mouse.click(strip.x + strip.width - 20, strip.y + strip.height / 2, { button: "right" });
  await menuAction(page, "创建文档分屏");
  const secondary = page.getByTestId("document-panel-secondary");
  await secondary.getByRole("tablist").click({ button: "right" });
  await capture(page, "panel-menu.png");
  await menuAction(page, "在此面板快速打开");
  await page.getByRole("textbox", { name: "搜索文件名" }).fill("guide");
  await page.keyboard.press("Enter");
  await expect(secondary.getByRole("tab")).toContainText("guide.md");
  const secondStrip = (await secondary.getByRole("tablist").boundingBox())!;
  await page.mouse.click(secondStrip.x + secondStrip.width - 10, secondStrip.y + secondStrip.height / 2, { button: "right" });
  await menuAction(page, "改为上下排列");
  const layout = await page.evaluate(() => JSON.parse(localStorage.getItem("mdreader.documents.v1")!));
  expect(layout.direction).toBe("vertical");
  await secondary.getByRole("tab").click({ button: "right" });
  await expect(page.getByRole("menu", { name: "标签快捷菜单" })).toBeVisible();
});

test("bulk close checks all drafts together and cancel preserves every document", async ({ page }) => {
  await openWorkspace(page);
  await setText(page, "# README draft\n");
  await secondTab(page);
  await setText(page, "# guide draft\n");
  await page.getByRole("tab", { name: /README.md/ }).click({ button: "right" });
  await menuAction(page, "关闭本面板所有标签");
  const dialog = page.getByRole("alertdialog", { name: "有未保存的文档" });
  await expect(dialog).toContainText("README.md");
  await expect(dialog).toContainText("docs/guide.md");
  await expect(page.getByRole("tab")).toHaveCount(2);
  await page.getByTestId("cancel-unsaved-action").click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("guide draft");
  await page.getByRole("tab", { name: /README.md/ }).click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("README draft");
  await page.getByRole("tab", { name: /README.md/ }).click({ button: "right" });
  await menuAction(page, "关闭其他标签");
  await page.getByTestId("save-unsaved-documents").click();
  await expect(page.getByRole("tab")).toHaveCount(1);
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("guide draft");
});

test("moving a tab to a split retains its undo history and closes only that pane", async ({ page }) => {
  await openWorkspace(page);
  await setText(page, "# Moved draft\n");
  await secondTab(page);
  await page.getByRole("tab", { name: /README.md/ }).click({ button: "right" });
  await menuAction(page, "移到下方分屏");
  const secondary = page.getByTestId("document-panel-secondary");
  await expect(secondary.getByRole("tab")).toContainText("README.md");
  await expect(secondary.getByTestId("editor").locator(".cm-content")).toContainText("Moved draft");
  await secondary.getByTestId("editor").locator(".cm-content").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "撤销", exact: true })).toBeEnabled();
  await menuAction(page, "撤销");
  await expect(secondary.getByTestId("editor").locator(".cm-content")).toContainText("示例工作区");
  await secondary.getByRole("tab").click({ button: "right" });
  await menuAction(page, "关闭本面板所有标签");
  await expect(secondary).toBeHidden();
  await expect(page.getByRole("tab")).toContainText("guide.md");
});

test("tree open in another panel uses existing documents without duplicates", async ({ page }) => {
  await openWorkspace(page);
  await page.getByTestId("tree-item-docs").click();
  const guide = page.getByTestId("tree-item-docs/guide.md");
  await guide.click({ button: "right" });
  await menuAction(page, "在另一面板打开");
  await expect(page.getByTestId("document-panel-secondary").getByRole("tab")).toContainText("guide.md");
  await guide.click({ button: "right" });
  await menuAction(page, "在另一面板打开");
  await expect(page.getByRole("tab")).toHaveCount(2);
});

test("folder menu creates a child, inline rename works, and recycling is confirmed", async ({ page }) => {
  await openWorkspace(page);
  await page.getByTestId("tree-item-docs").click({ button: "right" });
  await menuAction(page, "新建文件");
  await page.getByTestId("tree-create-input").fill("context.md");
  await page.getByTestId("tree-create-input").press("Enter");
  const file = page.getByTestId("tree-item-docs/context.md");
  await expect(file).toBeVisible();
  await file.click({ button: "right" });
  await menuAction(page, "重命名");
  await page.getByTestId("tree-rename-input").fill("renamed.md");
  await page.getByTestId("tree-rename-input").press("Enter");
  await page.getByRole("button", { name: "重命名", exact: true }).click();
  const renamed = page.getByTestId("tree-item-docs/renamed.md");
  await renamed.click({ button: "right" });
  await menuAction(page, "移到回收站…");
  await expect(page.getByRole("alertdialog")).toContainText("回收站");
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(renamed).toBeVisible();
});

test("removing a workspace via its root menu retains files and guards drafts", async ({ page }) => {
  await openWorkspace(page);
  await setText(page, "# retained\n");
  await page.getByTestId("workspace-name").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "移到回收站…" })).toHaveCount(0);
  await menuAction(page, "从程序中移除此文件夹");
  await page.getByTestId("cancel-unsaved-action").click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("retained");
  await page.getByTestId("workspace-name").click({ button: "right" });
  await menuAction(page, "从程序中移除此文件夹");
  await page.getByTestId("save-unsaved-documents").click();
  await expect(page.getByTestId("workspace-name")).toHaveCount(0);
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("retained");
});

test("source selection can be copied and formatted without losing its range", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openWorkspace(page);
  await setText(page, "选中文字");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Shift+F10");
  await menuAction(page, "复制选中文字");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("选中文字");
  await expect(page.getByTestId("status-message")).toHaveText("选中文字已复制");
  await page.keyboard.press("Shift+F10");
  await menuAction(page, "加粗");
  await expect(page.getByTestId("editor").locator(".cm-content")).toHaveText("**选中文字**");
  await page.keyboard.press("Shift+F10");
  await menuAction(page, "撤销");
  await expect(page.getByTestId("editor").locator(".cm-content")).toHaveText("选中文字");
});

test("preview context edit uses the clicked paragraph and formula's exact source", async ({ page }) => {
  await openWorkspace(page);
  const markdown = "# 菜单编辑\n\n要修改的段落\n\n\\(P_{\\mathrm{flex}}(t)\\)\n";
  await setText(page, markdown);
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("preview").getByText("要修改的段落", { exact: true }).click({ button: "right" });
  await menuAction(page, "编辑此区块");
  const editor = page.getByTestId("preview-source-editor");
  await expect(editor).toHaveValue("要修改的段落");
  await editor.fill("已修改的段落");
  await editor.press("Control+Enter");
  await expect(page.getByTestId("preview")).toContainText("已修改的段落");
  await page.locator(".katex .katex-html .mord").first().click({ button: "right" });
  await menuAction(page, "编辑此区块");
  await expect(editor).toHaveValue("\\(P_{\\mathrm{flex}}(t)\\)");
  await editor.press("Escape");
  await page.getByTestId("preview").getByText("已修改的段落").click({ button: "right" });
  await menuAction(page, "撤销");
  await expect(page.getByTestId("preview")).toContainText("要修改的段落");
});

test("context copies real code and paths with confirmation and no extra labels", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openWorkspace(page);
  const code = "  保留缩进\n\nconst value = 1;\n";
  await setText(page, "```text\n" + code + "```\n");
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.locator("pre code").click({ button: "right" });
  await menuAction(page, "复制代码");
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe(code);
  await expect(page.getByTestId("status-message")).toHaveText("代码已复制");
  await page.getByTestId("tree-item-README.md").click({ button: "right" });
  await menuAction(page, "复制相对路径");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("README.md");
  await page.getByRole("tab").click({ button: "right" });
  await menuAction(page, "复制文件路径");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("memory://sample-workspace/README.md");
});

test("copy failure is visible and reopening the menu offers a retry", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true,
    value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) } }));
  await openWorkspace(page);
  await page.getByRole("tab").click({ button: "right" });
  await menuAction(page, "复制文件路径");
  await expect(page.getByTestId("status-message")).toContainText("剪贴板访问被拒绝");
  await page.getByRole("tab").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "复制文件路径" })).toBeEnabled();
});

for (const theme of ["white", "light", "dark"]) {
  test(`menu stays in the viewport with keyboard navigation and ${theme} theme`, async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 560 });
    await page.addInitScript(theme => localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme })), theme);
    await openWorkspace(page);
    await page.getByTestId("view-mode-select").selectOption("preview");
    const box = (await page.getByTestId("preview").boundingBox())!;
    await page.mouse.click(box.x + box.width - 15, box.y + box.height - 15, { button: "right" });
    const menu = page.getByRole("menu", { name: "预览快捷菜单" });
    await expect(menu).toBeVisible();
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(7);
    expect(bounds.y).toBeGreaterThanOrEqual(7);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(734);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(554);
    await page.keyboard.press("Home");
    await expect(page.getByRole("menuitem", { name: "为此处添加书签" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "全选正文" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "切换到源码" })).toBeFocused();
    await capture(page, `${theme}-menu.png`);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });
}
