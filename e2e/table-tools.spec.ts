import { expect, test, type Page } from "@playwright/test";

const initial = "前文\n\n| 名称 | 数量 |\n| --- | --- |\n| **苹果** | 2 |\n| 香蕉 | 3 |\n\n后文";

async function openTable(page: Page, markdown = initial) {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(markdown);
  await page.getByTestId("view-mode-select").selectOption("split");
  await expect(page.getByTestId("preview").locator("table")).toBeVisible();
}

async function expectSource(page: Page, markdown: string) {
  // Chromium innerText can add a second newline for an empty CodeMirror line.
  await expect.poll(async () => (await page.getByTestId("editor").locator(".cm-line").allTextContents()).join("\n")).toBe(markdown);
}

test("table row and column commands update source and each undo/redo is one operation", async ({ page }) => {
  await openTable(page);
  const cases = [
    { command: "在上方插入行", expected: initial.replace("| **苹果** | 2 |", "|  |  |\n| **苹果** | 2 |") },
    { command: "在下方插入行", expected: initial.replace("| **苹果** | 2 |", "| **苹果** | 2 |\n|  |  |") },
    { command: "删除当前行", expected: initial.replace("| **苹果** | 2 |\n", "") },
    { command: "在左侧插入列", expected: "前文\n\n|  | 名称 | 数量 |\n| --- | --- | --- |\n|  | **苹果** | 2 |\n|  | 香蕉 | 3 |\n\n后文" },
    { command: "在右侧插入列", expected: "前文\n\n| 名称 |  | 数量 |\n| --- | --- | --- |\n| **苹果** |  | 2 |\n| 香蕉 |  | 3 |\n\n后文" },
    { command: "删除当前列", expected: "前文\n\n| 数量 |\n| --- |\n| 2 |\n| 3 |\n\n后文" },
    { command: "当前列左对齐", expected: initial.replace("| --- | --- |", "| :--- | --- |") },
    { command: "当前列居中", expected: initial.replace("| --- | --- |", "| :---: | --- |") },
    { command: "当前列右对齐", expected: initial.replace("| --- | --- |", "| ---: | --- |") },
  ];
  for (const { command, expected } of cases) {
    const preview = page.getByTestId("preview");
    await expect(preview.locator("td").first()).toHaveText("苹果");
    await preview.locator("td").first().click({ button: "right" });
    await page.getByRole("menuitem", { name: command, exact: true }).click();
    await expectSource(page, expected);
    await preview.focus();
    await page.keyboard.press("Control+z");
    await expectSource(page, initial);
    await page.keyboard.press("Control+y");
    await expectSource(page, expected);
    await page.keyboard.press("Control+z");
    await expectSource(page, initial);
  }
  await expect(page.getByTestId("dirty-dot")).toBeVisible();
});

test("header/final-column guards remain usable beside inline cell editing", async ({ page }) => {
  await openTable(page, "| 名称 |\n| --- |\n| 原始内容 |");
  const preview = page.getByTestId("preview");
  await preview.locator("th").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "删除当前行（表头不能删除）" })).toBeDisabled();
  await expect(page.getByRole("menuitem", { name: "在上方插入行（表头上方不能插入数据行）" })).toBeDisabled();
  await expect(page.getByRole("menuitem", { name: "删除当前列（至少保留一列）" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await preview.locator("td").dblclick();
  const editor = page.getByTestId("preview-source-editor");
  await expect(editor).toHaveValue("原始内容");
  await editor.fill("改后的内容");
  await editor.press("Control+Enter");
  await expectSource(page, "| 名称 |\n| --- |\n| 改后的内容 |");
  await preview.press("Control+z");
  await expectSource(page, "| 名称 |\n| --- |\n| 原始内容 |");
});

test("column editing preserves escaped code pipes and short rows in the actual preview", async ({ page }) => {
  const markdown = "| 名称 | 备注 |\n| --- | --- |\n| `a\\|b` | **中文** \\| 内容 |\n| 短行 |";
  await openTable(page, markdown);
  const preview = page.getByTestId("preview");
  await expect(preview.locator("td code")).toHaveText("a|b");
  await preview.locator("tbody tr").last().locator("td").last().click({ button: "right" });
  await page.getByRole("menuitem", { name: "在左侧插入列" }).click();
  await expectSource(page, "| 名称 |  | 备注 |\n| --- | --- | --- |\n| `a\\|b` |  | **中文** \\| 内容 |\n| 短行 |  |  |");
  await expect(preview.locator("td code")).toHaveText("a|b");
  await preview.press("Control+z");
  await expectSource(page, markdown);
});
