import { expect, test, type Page } from "@playwright/test";

import { replaceEditorText } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
});

function editorText(page: Page): Promise<string> {
  return page.getByTestId("editor").locator(".cm-content").innerText();
}

async function selectPreviewText(page: Page, text: string): Promise<void> {
  const previewText = page.getByTestId("preview").locator(".md-source-text").filter({ hasText: text }).first();
  await expect(previewText).toBeVisible();
  await previewText.evaluate((element, selectedText) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let node = walker.nextNode();
    while (node) { nodes.push(node as Text); node = walker.nextNode(); }
    const visibleText = nodes.map(textNode => textNode.data).join("");
    const from = visibleText.indexOf(selectedText);
    if (from < 0) throw new Error(`Cannot find preview text: ${selectedText} in ${visibleText}`);
    const pointAt = (offset: number): { node: Text; offset: number } => {
      let remaining = offset;
      for (const textNode of nodes) {
        if (remaining <= textNode.length) return { node: textNode, offset: remaining };
        remaining -= textNode.length;
      }
      const last = nodes.at(-1);
      if (!last) throw new Error("Preview text contains no text nodes");
      return { node: last, offset: last.length };
    };
    const start = pointAt(from);
    const end = pointAt(from + selectedText.length);
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, text);
}

test("preview text selection opens a floating toolbar beside the selection and applies inline formatting", async ({ page }) => {
  await replaceEditorText(page, "前文 selected phrase 后文");
  await page.getByTestId("view-mode-select").selectOption("preview");
  await selectPreviewText(page, "selected phrase");

  const toolbar = page.getByTestId("selection-toolbar");
  await expect(toolbar).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "删除线" })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "行内代码" })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "清除行内格式" })).toBeVisible();

  const toolbarBox = await toolbar.boundingBox();
  const selectionBox = await page.getByTestId("preview").evaluate(() => {
    const range = window.getSelection()!.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    return { x: rect.x, y: rect.y, bottom: rect.bottom };
  });
  expect(toolbarBox).not.toBeNull();
  expect(toolbarBox!.x).toBeGreaterThanOrEqual(0);
  expect(toolbarBox!.x + toolbarBox!.width).toBeLessThanOrEqual(1440);
  expect(toolbarBox!.y + toolbarBox!.height <= selectionBox.y || toolbarBox!.y >= selectionBox.bottom).toBe(true);

  await toolbar.getByRole("button", { name: "加粗" }).click();
  await expect.poll(() => editorText(page)).toContain("**selected phrase**");
  await expect(page.getByTestId("preview").locator("strong")).toHaveText("selected phrase");
  await expect(page.getByTestId("selection-toolbar")).toHaveCount(0);
});

test("floating toolbar inserts strike, inline code, links, images and formulas into the Markdown source", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");

  const cases = [
    { selected: "需要删除线", action: "删除线", expected: "~~需要删除线~~" },
    { selected: "行内代码", action: "行内代码", expected: "`行内代码`" },
    { selected: "链接文字", action: "链接", expected: "[链接文字](url)" },
    { selected: "图片说明", action: "图片", expected: "![图片说明](path)" },
    { selected: "公式片段", action: "行内公式", expected: "$公式片段$" },
  ];

  for (const item of cases) {
    await page.getByTestId("view-mode-select").selectOption("source");
    await replaceEditorText(page, item.selected);
    await page.getByTestId("view-mode-select").selectOption("preview");
    await selectPreviewText(page, item.selected);
    await page.getByTestId("selection-toolbar").getByRole("button", { name: item.action }).click();
    await expect.poll(() => editorText(page)).toContain(item.expected);
  }
});

test("clear formatting removes nested emphasis, highlight, text style and link wrappers", async ({ page }) => {
  const samples = [
    { source: "**需要清除**", selected: "需要清除", expected: "需要清除" },
    { source: "<mark><u>高亮下划线</u></mark>", selected: "高亮下划线", expected: "高亮下划线" },
    { source: '<span style="font-size: 20px; color: #0b57d0">彩色文字</span>', selected: "彩色文字", expected: "彩色文字" },
    { source: "[普通链接](https://example.com)", selected: "普通链接", expected: "普通链接" },
  ];
  await page.getByTestId("view-mode-select").selectOption("preview");

  for (const item of samples) {
    await page.getByTestId("view-mode-select").selectOption("source");
    await replaceEditorText(page, item.source);
    await page.getByTestId("view-mode-select").selectOption("preview");
    await selectPreviewText(page, item.selected);
    await page.getByTestId("selection-format-clear").click();
    await expect.poll(() => editorText(page)).toContain(item.expected);
    await expect.poll(() => editorText(page)).not.toContain("<mark>");
    await expect.poll(() => editorText(page)).not.toContain("<span style");
    await expect.poll(() => editorText(page)).not.toContain("**");
  }
});
