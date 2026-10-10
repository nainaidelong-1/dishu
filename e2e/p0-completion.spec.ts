import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
});

test("quick open, layout, settings and focus mode", async ({ page }) => {
  await page.keyboard.press("Control+p");
  await page.getByRole("textbox", { name: "搜索文件名" }).fill("rdm");
  await expect(page.getByRole("dialog", { name: "快速打开文件" })).toContainText("README.md");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "快速打开文件" })).toHaveCount(0);
  await page.getByRole("button", { name: "切换分屏方向" }).click();
  await expect(page.getByTestId("split-handle")).toHaveAttribute("aria-orientation", "horizontal");
  await page.getByTestId("split-handle").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("split-handle")).toHaveAttribute("aria-valuenow", "52");
  await page.getByTestId("open-settings").click();
  await page.getByLabel("Tab 缩进").selectOption("4");
  await page.getByLabel("正文行高").fill("2");
  await page.getByTestId("settings-save").click();
  await page.getByTestId("settings-done").click();
  await page.keyboard.press("F8");
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.keyboard.press("F8");
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.reload();
  await page.getByTestId("open-settings").click();
  await expect(page.getByLabel("Tab 缩进")).toHaveValue("4");
  await expect(page.getByLabel("正文行高")).toHaveValue("2");
});

test("search match count and code copy control", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("# 标题\n\nword word WORD\n\n```js\nconst x = 1;\n```\n");
  await expect(page.getByRole("button", { name: "复制代码" })).toBeVisible();
  await page.keyboard.press("Control+f");
  await page.locator('.cm-search input[name="search"]').fill("word");
  await expect(page.locator(".search-count")).toHaveText("3 处匹配");
});

test("long document renders in a worker and keeps typing responsive", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click();
  await page.keyboard.press("Control+a");
  const text = "# Long document\n\n" + Array.from({ length: 5000 }, (_, i) => `line ${i} 中文 text`).join("\n");
  const start = Date.now();
  await content.evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  await expect(page.getByTestId("preview").locator("h1")).toHaveText("Long document", { timeout: 15000 });
  console.log(`P0 5000-line preview: ${Date.now() - start} ms`);
  await page.keyboard.insertText("END");
  await expect(content).toContainText("END");
  await expect(page.getByTestId("preview")).toContainText("END", { timeout: 15000 });
});

test("outline follows scrolling and panels can be collapsed independently", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("# First\n\n" + "paragraph\n\n".repeat(45) + "# Last\n\nend");
  await expect(page.getByTestId("outline-item-1")).toHaveText("Last");
  await page.getByTestId("preview").evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(page.getByTestId("outline-item-1")).toHaveAttribute("aria-current", "location");
  const viewMenuTrigger = page.getByTestId("view-menu-trigger");
  const viewMenu = page.getByRole("menu", { name: "视图" });
  await viewMenuTrigger.click();
  await viewMenu.getByRole("menuitemcheckbox", { name: "文件树" }).click();
  await expect(page.getByRole("navigation", { name: "文件树" })).toBeHidden();
  await expect(page.getByTestId("outline-item-1")).toBeVisible();
  await page.keyboard.press("Escape");
  await viewMenuTrigger.click();
  await viewMenu.getByRole("menuitemcheckbox", { name: "大纲" }).click();
  await expect(page.locator(".sidebar")).toBeHidden();
});

test("format shortcuts and view shortcut work", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("word");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+b");
  await expect(content).toContainText("**word**");
  await page.keyboard.press("Control+\\");
  await expect(page.getByTestId("editor")).toBeHidden();
  await page.keyboard.press("Control+\\");
  await expect(page.getByTestId("preview")).toHaveCount(0);
  await expect(page.getByTestId("editor")).toBeVisible();
});

test("rename requires confirmation and can be cancelled", async ({ page }) => {
  await page.getByTestId("tree-rename-README.md").click();
  await page.getByTestId("tree-rename-input").fill("renamed.md");
  await page.getByTestId("tree-rename-input").press("Enter");
  await expect(page.getByRole("alertdialog")).toContainText("确认重命名");
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await expect(page.getByTestId("tree-item-renamed.md")).toHaveCount(0);
});

test("cross-file anchors and modified-time sorting", async ({ page }) => {
  await page.getByTestId("new-file").click();
  await page.getByTestId("tree-create-input").fill("target page.md");
  await page.getByTestId("tree-create-input").press("Enter");
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click();
  await page.keyboard.insertText("# Start\n\n" + "paragraph\n\n".repeat(35) + "# Destination\n\nend");
  await page.keyboard.press("Control+s");
  await page.getByTestId("tree-item-README.md").click();
  await content.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("[jump](target%20page.md#destination)");
  await page.keyboard.press("Control+s");
  await page.getByTestId("preview").getByRole("link", { name: "jump" }).click();
  await expect(page.getByRole("tab", { name: /target page\.md/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("outline-item-1")).toHaveAttribute("aria-current", "location");
  await page.getByLabel("文件排序").selectOption("modified");
  const names = await page.locator('[data-testid^="tree-item-"]').allTextContents();
  expect(names.findIndex(name => name.includes("README.md"))).toBeLessThan(names.findIndex(name => name.includes("target page.md")));
});
