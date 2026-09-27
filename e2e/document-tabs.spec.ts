import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
});

test("switching tabs retains each unsaved buffer and duplicate opens reuse the tab", async ({ page }) => {
  const editor = page.getByTestId("editor").locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("# README draft\n");

  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByRole("tab")).toHaveCount(2);
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("使用说明");

  await page.getByRole("tab", { name: /README\.md/ }).click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("README draft");
  await page.getByRole("tab", { name: /guide\.md/ }).click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("使用说明");

  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByRole("tab")).toHaveCount(2);
});

test("the empty split panel receives the next file and restores its layout after restart", async ({ page }) => {
  await page.getByTestId("split-documents").click();
  await expect(page.getByTestId("document-panel-secondary")).toBeVisible();
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();

  const secondary = page.getByTestId("document-panel-secondary");
  await expect(secondary.getByRole("tab", { name: /guide\.md/ })).toBeVisible();
  await secondary.getByTestId("view-source").click();
  await page.getByTestId("toggle-document-layout").click();
  await expect(page.getByTestId("documents-layout")).toHaveClass(/documents-layout--vertical/);

  await page.reload();
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("document-panel-secondary").getByTestId("editor")).toBeVisible();
  await expect(page.getByTestId("documents-layout")).toHaveClass(/documents-layout--vertical/);
  await expect(page.getByTestId("document-panel-secondary").getByTestId("doc-body")).toHaveAttribute("data-mode", "source");
  await expect(page.getByTestId("document-panel-primary").getByRole("tab", { name: /README\.md/ })).toBeVisible();
});

test("clicking a document pane makes it the target for the next file-tree open", async ({ page }) => {
  await page.getByTestId("split-documents").click();
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();

  const primary = page.getByTestId("document-panel-primary");
  await expect(page.getByTestId("document-panel-secondary").getByRole("tab", { name: /guide\.md/ })).toBeVisible();
  await primary.getByTestId("preview").click();
  await page.getByTestId("only-markdown").click();
  await page.getByTestId("tree-item-notes.txt").click();

  await expect(primary.getByRole("tab", { name: /notes\.txt/ })).toBeVisible();
  await expect(page.getByTestId("document-panel-secondary").getByRole("tab", { name: /guide\.md/ })).toBeVisible();
});

test("closing a dirty tab lists affected files and cancel keeps the draft", async ({ page }) => {
  const editor = page.getByTestId("editor").locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("# Keep this draft\n");

  await page.getByRole("button", { name: "关闭 README.md" }).click();
  const dialog = page.getByTestId("unsaved-documents-dialog");
  await expect(dialog).toContainText("README.md");
  await dialog.getByTestId("cancel-unsaved-action").click();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("Keep this draft");
});
