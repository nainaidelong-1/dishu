import { expect, test } from "@playwright/test";
import { replaceEditorText } from "./helpers";

test.beforeEach(async ({ page }) => { await page.goto("/"); await page.getByTestId("open-workspace").click(); });
test("全文搜索草稿，连续跳转同文件不同结果，保留真实撤销历史", async ({ page }) => {
  await page.getByTestId("tree-item-README.md").click();
  await replaceEditorText(page, "甲😀needle first\nneedle second");
  // CodeMirror groups typing for 500 ms; give this last edit its own undo event.
  await page.waitForTimeout(600);
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End"); await page.keyboard.type("TAIL");
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await page.getByRole("textbox", { name: "搜索正文" }).fill("needle");
  const first = page.getByRole("button", { name: "sample-workspace/README.md 第 1 行 第 4 列" });
  await expect(first).toContainText("编辑中"); await first.click();
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("needle");
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await page.getByRole("textbox", { name: "搜索正文" }).fill("needle");
  await page.getByRole("button", { name: "sample-workspace/README.md 第 2 行 第 1 列" }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("needle");
  await expect(page.getByTestId("status-caret")).toHaveText("行 2，列 7");
  await expect(page.getByRole("tab", { name: /README\.md/ })).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("editor").locator(".cm-content")).not.toContainText("TAIL");
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("needle second");
});
test("搜索未展开目录中的正文并定位源码，不受只看Markdown的文件树过滤影响", async ({ page }) => {
  await page.getByRole("button", { name: "全文搜索", exact: true }).click();
  await page.getByRole("textbox", { name: "搜索正文" }).fill("不是 Markdown");
  await page.getByRole("button", { name: /sample-workspace\/notes.txt 第 1 行/ }).click();
  await expect(page.getByTestId("editor")).toContainText("不是 Markdown");
  await expect(page.getByRole("tab", { name: /notes.txt/ })).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await page.getByRole("textbox", { name: "搜索正文" }).fill("工具栏可切换");
  await page.getByRole("button", { name: /sample-workspace\/docs\/advanced\/tips.md/ }).click();
  await expect(page.getByTestId("editor")).toContainText("工具栏可切换");
});
test("从另一文档面板找到已有标签时重用该面板并保留其草稿", async ({ page }) => {
  await page.getByTestId("tree-item-README.md").click();
  await replaceEditorText(page, "unique-draft-token");
  await page.getByTestId("split-documents").click();
  await page.keyboard.press("ControlOrMeta+Shift+f");
  await page.getByRole("textbox", { name: "搜索正文" }).fill("unique-draft-token");
  await page.getByRole("button", { name: /sample-workspace\/README.md 第 1 行/ }).click();
  await expect(page.getByRole("tab", { name: /README\.md/ })).toHaveCount(1);
  await expect(page.getByTestId("editor")).toContainText("unique-draft-token");
  await expect(page.getByTestId("document-panel-primary")).toHaveClass(/document-panel--focused/);
});
