import { expect, test, type Page } from "@playwright/test";
async function replaceEditorText(page: Page, text: string) {
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a"); await page.keyboard.insertText(text);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("split");
});

test("loads locally on demand and renders flowcharts and sequence diagrams", async ({ page }) => {
  await expect(page.locator("script[data-mdreader-mermaid]")).toHaveCount(0);
  const requests: string[] = []; page.on("request", request => requests.push(request.url()));
  await replaceEditorText(page, "```mermaid\nflowchart LR\n A[开始] --> B[完成]\n```\n\n```mermaid\nsequenceDiagram\n participant A as 读者\n participant B as 文档\n A->>B: 打开\n B-->>A: 完成\n```");
  const diagrams = page.locator(".mermaid-diagram svg");
  await expect(diagrams).toHaveCount(2);
  await expect(diagrams.first()).toBeVisible();
  await expect(diagrams.first()).toContainText("开始");
  await expect(diagrams.nth(1)).toContainText("读者");
  await expect(page.locator(".mermaid-error")).toHaveCount(0);
  await expect(page.locator("script[data-mdreader-mermaid]")).toHaveCount(1);
  expect(requests.filter(url => url.includes("mermaid.tiny")).length).toBe(1);
  expect(requests.every(url => new URL(url).hostname === "localhost")).toBe(true);
  const ids = await diagrams.locator("[id]").evaluateAll(nodes => nodes.map(node => node.id));
  expect(new Set(ids).size).toBe(ids.length);
});
test("rendered diagrams retain exact source copying and double-click editing", async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { (window as unknown as { copiedMermaid: string }).copiedMermaid = text; } } }));
  const source = "flowchart LR\n A[开始] --> B[完成]", markdown = `\`\`\`mermaid\n${source}\n\`\`\``;
  await replaceEditorText(page, markdown);
  await expect(page.locator(".mermaid-diagram svg")).toBeVisible();
  await page.locator(".code-copy-button").click();
  await expect(page.locator(".code-copy-button")).toHaveText("已复制");
  expect(await page.evaluate(() => (window as unknown as { copiedMermaid: string }).copiedMermaid)).toBe(source + "\n");
  await page.locator(".mermaid-diagram svg").dblclick();
  const editor = page.getByTestId("preview-source-editor");
  await expect(editor).toBeVisible();
  expect((await editor.inputValue()).trim()).toBe(markdown);
  await editor.fill(markdown.replace("完成", "修改后")); await editor.press("Control+Enter");
  await expect(page.locator(".mermaid-diagram svg")).toContainText("修改后");
  await expect(page.getByTestId("editor")).toContainText("修改后");
});
test("invalid syntax falls back to code without breaking ordinary code blocks", async ({ page }) => {
  await replaceEditorText(page, "```mermaid\nnot-a-diagram\n```\n\n```js\nconst intact = 1;\n```");
  await expect(page.locator(".mermaid-error")).toBeVisible();
  await expect(page.locator("code.language-mermaid")).toBeVisible();
  await expect(page.locator("code.language-js")).toContainText("const intact = 1;");
  await expect(page.locator(".code-copy-button")).toHaveCount(2);
});
test("document configuration and resource directives never trigger remote requests", async ({ page }) => {
  const external: string[] = []; page.on("request", request => { if (new URL(request.url()).hostname !== "localhost") external.push(request.url()); });
  await replaceEditorText(page, "```mermaid\n%%{init: {}}%%\nflowchart LR\n A-->B\n```\n\n```mermaid\nflowchart LR\n A-->B\n classDef bad fill:u\\72l(https://evil.test/x)\n```\n\n```mermaid\nflowchart LR\n A-->B\n classDef bad fill:u\\rl(//example.test/paint.svg#x)\n```");
  await expect(page.locator(".mermaid-error")).toHaveCount(3);
  await expect(page.locator("script[data-mdreader-mermaid]")).toHaveCount(0);
  expect(external).toEqual([]);
});
