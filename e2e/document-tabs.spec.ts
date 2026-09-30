import { expect, test } from "@playwright/test";

async function dragPointerTo(
  page: import("@playwright/test").Page,
  source: import("@playwright/test").Locator,
  target: { x: number; y: number },
): Promise<void> {
  const box = await source.boundingBox();
  if (!box) throw new Error("Document tab is missing");
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
});

test("selected tab pill keeps the full button target and wrapper drop markers", async ({ page }) => {
  const tab = page.getByRole("tab", { name: /README\.md/ });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).not.toHaveAttribute("draggable", "true");

  const tabBox = await tab.boundingBox();
  const pill = tab.locator(".document-tab-visual");
  const pillBox = await pill.boundingBox();
  expect(tabBox).not.toBeNull();
  expect(pillBox).not.toBeNull();
  expect(tabBox!.height).toBeGreaterThan(pillBox!.height);
  await expect(pill).toContainText("README.md");

  const editor = page.getByTestId("editor").locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("# README draft\n");
  await expect(pill.getByLabel("未保存")).toBeVisible();

  const wrapper = tab.locator("xpath=..");
  const cue = await wrapper.evaluate((element) => {
    element.classList.add("document-tab-wrap--drop-before");
    const style = getComputedStyle(element, "::before");
    return {
      content: style.content,
      width: style.width,
      background: style.backgroundColor,
      zIndex: style.zIndex,
      pointerEvents: style.pointerEvents,
    };
  });
  expect(cue.content).not.toBe("none");
  expect(cue.width).toBe("2px");
  expect(cue.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(cue.zIndex).toBe("3");
  expect(cue.pointerEvents).toBe("none");
  await wrapper.evaluate((element) => element.classList.remove("document-tab-wrap--drop-before"));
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

test("dragging tabs reorders them and preserves the order after restart", async ({ page }) => {
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  const primary = page.getByTestId("document-panel-primary");
  const guide = primary.getByRole("tab", { name: /guide\.md/ });
  const readme = primary.getByRole("tab", { name: /README\.md/ });
  await expect(guide).not.toHaveAttribute("draggable", "true");

  await expect(primary.getByRole("tab")).toHaveText(["README.md", "guide.md"]);
  const guideBox = await guide.boundingBox();
  const readmeBox = await readme.boundingBox();
  if (!guideBox || !readmeBox) throw new Error("Document tabs are missing");
  const start = { x: guideBox.x + guideBox.width / 2, y: guideBox.y + guideBox.height / 2 };
  const target = { x: readmeBox.x + 4, y: readmeBox.y + readmeBox.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await expect(primary.getByRole("tab")).toHaveText(["guide.md", "README.md"]);
  await page.mouse.up();
  await expect(primary.getByRole("tab")).toHaveText(["guide.md", "README.md"]);

  await page.reload();
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("document-panel-primary").getByRole("tab")).toHaveText(["guide.md", "README.md"]);
});

test("the dragged tab follows the pointer and previews its new order before release", async ({ page }) => {
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  const primary = page.getByTestId("document-panel-primary");
  const readme = primary.getByRole("tab", { name: /README\.md/ });
  const guide = primary.getByRole("tab", { name: /guide\.md/ });
  const readmeBox = await readme.boundingBox();
  const guideBox = await guide.boundingBox();
  if (!readmeBox || !guideBox) throw new Error("Document tabs are missing");

  const start = { x: readmeBox.x + readmeBox.width / 2, y: readmeBox.y + readmeBox.height / 2 };
  const target = { x: guideBox.x + guideBox.width - 4, y: guideBox.y + guideBox.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 8 });

  const ghost = page.getByTestId("document-tab-drag-ghost");
  await expect(ghost).toBeVisible();
  await expect(primary.getByRole("tab")).toHaveText(["guide.md", "README.md"]);
  const before = await ghost.boundingBox();
  if (!before) throw new Error("Floating tab preview is missing");

  await page.mouse.move(target.x + 70, target.y + 8, { steps: 5 });
  await expect.poll(async () => (await ghost.boundingBox())?.x ?? -1).toBeGreaterThan(before.x + 40);
  await page.mouse.up();
  await expect(ghost).toBeHidden();
  await expect(primary.getByRole("tab")).toHaveText(["guide.md", "README.md"]);
});

test("dragging a tab to another panel moves the document without duplicating it", async ({ page }) => {
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await page.getByTestId("split-documents").click();

  const primary = page.getByTestId("document-panel-primary");
  const secondary = page.getByTestId("document-panel-secondary");
  const targetStrip = await secondary.getByRole("tablist").boundingBox();
  if (!targetStrip) throw new Error("Secondary tab strip is missing");
  await dragPointerTo(page, primary.getByRole("tab", { name: /guide\.md/ }), { x: targetStrip.x + 90, y: targetStrip.y + targetStrip.height / 2 });

  await expect(primary.getByRole("tab")).toHaveText(["README.md"]);
  await expect(secondary.getByRole("tab")).toHaveText(["guide.md"]);
});

test("dragging a tab to a panel edge creates a split and opens it there", async ({ page }) => {
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  const primary = page.getByTestId("document-panel-primary");
  const box = await primary.boundingBox();
  if (!box) throw new Error("Primary document pane is missing");

  await dragPointerTo(page, primary.getByRole("tab", { name: /guide\.md/ }), { x: box.x + box.width - 4, y: box.y + box.height / 2 });

  await expect(page.getByTestId("documents-layout")).toHaveClass(/documents-layout--horizontal/);
  await expect(page.getByTestId("document-panel-primary").getByRole("tab")).toHaveText(["README.md"]);
  await expect(page.getByTestId("document-panel-secondary").getByRole("tab")).toHaveText(["guide.md"]);
});

test("the empty split panel receives the next file and restores its layout after restart", async ({ page }) => {
  await page.getByTestId("split-documents").click();
  await expect(page.getByTestId("document-panel-secondary")).toBeVisible();
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();

  const secondary = page.getByTestId("document-panel-secondary");
  await expect(secondary.getByRole("tab", { name: /guide\.md/ })).toBeVisible();
  await secondary.getByTestId("view-mode-select").selectOption("source");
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
