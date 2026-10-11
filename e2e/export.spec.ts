import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
const source = '# 最新未保存中文\n\n$x_1^2 = 3$\n\n![本地图](assets/demo.png)\n\n```mermaid\nflowchart LR\n A[读者] --> B[导出]\n```\n\n| 标题 | 内容 |\n| --- | --- |\n| 中文 | 表格 |';
async function open(page: Page, text = source) {
  await page.goto("/"); await page.getByTestId("open-workspace").click(); await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source"); await page.getByTestId("editor").locator(".cm-content").click(); await page.keyboard.press("Control+a"); await page.keyboard.insertText(text);
}
test("exports latest draft as standalone HTML with local image, fonts, math and Mermaid", async ({ page, context }) => {
  await open(page); const before = await page.getByTestId("editor").textContent();
  await page.getByTestId("export-document").click();
  const downloadPromise = page.waitForEvent("download"); await page.getByRole("menuitem", { name: "独立 HTML" }).click();
  const download = await downloadPromise; const html = await readFile((await download.path())!, "utf8");
  expect(download.suggestedFilename()).toBe("README.html"); expect(html).toContain("最新未保存中文"); expect(html).toContain("data:image/png;base64,"); expect(html).toContain("data:font/woff2;base64,");
  expect(/<script|src="(?:https?:|assets\/)|url\((?!data:|#|&quot;#|"#|'#)/.test(html)).toBe(false);
  await expect(page.getByTestId("status-message")).toContainText("已导出"); await expect(page.getByTestId("dirty-dot")).toBeVisible(); expect(await page.getByTestId("editor").textContent()).toBe(before);
  await expect(page.locator(".mdreader-export-host")).toHaveCount(0);
  const standalone = await context.newPage(); const external: string[] = []; standalone.on("request", request => external.push(request.url()));
  await standalone.route("**/*", route => route.abort()); await standalone.setContent(html);
  await expect(standalone.locator("h1")).toHaveText("最新未保存中文"); await expect(standalone.locator(".katex")).toBeVisible(); await expect(standalone.locator(".mermaid-diagram svg")).toContainText("读者");
  expect(await standalone.locator("img").evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
  await standalone.evaluate(() => document.fonts.ready); expect(external).toEqual([]);
  const pdf = await standalone.pdf({ format: "A4", printBackground: true }); expect(pdf.subarray(0, 5).toString()).toBe("%PDF-"); expect(pdf.length).toBeGreaterThan(5000);
  await standalone.close();
});
test("exports editable native Word equations and follows the current draft", async ({ page }) => {
  await open(page, "# 可编辑公式\n\n未保存的公式草稿。\n\n\\[\nP_{\\mathrm{flex}}(t)\n= P_{\\mathrm{IDC}}(t) - P_{\\mathrm{ST}}(t)\n= P_{\\mathrm{GLB}}(t) + P_{\\mathrm{BWS}}(t) + P_{\\mathrm{TSTI}}(t)\n\\]\n\n```mermaid\ngraph LR\n A[本地] --> B[Word]\n```");
  await page.getByTestId("export-document").click();
  const downloadPromise = page.waitForEvent("download"); await page.getByRole("menuitem", { name: "Word 文档（可编辑公式）" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("README.docx");
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const documentXml = await zip.file("word/document.xml")!.async("string");
  expect(documentXml).toContain("可编辑公式"); expect(documentXml).toContain("未保存的公式草稿");
  expect(documentXml).toMatch(/<m:oMath(?:\s|>)/);
  expect(Object.keys(zip.files).some(name => name.startsWith("word/media/"))).toBe(true);
  await expect(page.getByTestId("status-message")).toContainText("已导出");
  await expect(page.locator(".mdreader-export-host")).toHaveCount(0);
});
test("academic Word download preserves tall native equations and paper layout", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mdreader.settings.v1", JSON.stringify({ readingStyle: "academic" })));
  await open(page, String.raw`# 学术论文

## 1 模型

正文包含行内公式 $\sum_{i=1}^{n}\frac{x_i^2}{1+x_i}$。

\[
P_{\mathrm{IDC}}(t)=P_{\mathrm{ST}}(t)+\sum_{x=1}^{N}\frac{P_x(t)}{1+x}
\]

| 参数 | 数值 |
| --- | --- |
| x | 1 |`);
  await page.getByTestId("export-document").click();
  const pending = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Word 文档（可编辑公式）" }).click();
  const download = await pending;
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const documentXml = await zip.file("word/document.xml")!.async("string");
  const stylesXml = await zip.file("word/styles.xml")!.async("string");
  expect(documentXml.match(/<m:oMath(?:\s|>)/g)).toHaveLength(2);
  expect(documentXml).toContain("<m:nary>"); expect(documentXml).toContain("<m:f>");
  expect(documentXml).toContain('<w:pStyle w:val="Title"/>');
  expect(documentXml).toContain('w:top="1417"');
  expect(stylesXml).toContain('w:eastAsia="SimSun"');
  expect(stylesXml).toContain('w:line="360" w:lineRule="auto"');
  expect(documentXml + stylesXml).not.toContain('w:lineRule="exact"');
  expect(await zip.file("word/footer1.xml")!.async("string")).toContain("PAGE");
  await expect(page.getByTestId("status-message")).toContainText("已导出");
});
test("missing image refuses export with a clear error and no abandoned snapshot", async ({ page }) => {
  await open(page, '# 错误导出\n\n![不存在](assets/missing.png)'); await page.getByTestId("export-document").click(); await page.getByRole("menuitem", { name: "独立 HTML" }).click();
  await expect(page.getByTestId("status-message")).toContainText("图片无法读取"); await expect(page.getByTestId("export-document")).toBeEnabled(); await expect(page.locator(".mdreader-export-host")).toHaveCount(0); await expect(page.getByTestId("dirty-dot")).toBeVisible();
});
test("print CSS displays only the current snapshot and native PDF is explicit in browser mode", async ({ page }) => {
  await open(page, '# 当前草稿\n\n打印正文');
  await page.getByTestId("export-document").click(); const downloadPromise = page.waitForEvent("download"); await page.getByRole("menuitem", { name: "独立 HTML" }).click();
  const download = await downloadPromise; const html = await readFile((await download.path())!, "utf8");
  await page.evaluate(html => {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const host = parsed.getElementById("mdreader-export-print")!; host.className = "mdreader-export-host";
    host.prepend(parsed.querySelector("style")!); document.body.append(host);
  }, html);
  await page.emulateMedia({ media: "print" }); await expect(page.locator("#root")).toBeHidden(); await expect(page.locator("#mdreader-export-print h1")).toBeVisible();
  await page.emulateMedia({ media: "screen" }); await page.evaluate(() => document.getElementById("mdreader-export-print")!.remove()); await expect(page.locator("#root")).toBeVisible();
  await page.getByTestId("export-document").click(); await page.getByRole("menuitem", { name: "PDF 文档" }).click(); await expect(page.getByTestId("status-message")).toContainText("Windows 桌面版"); await expect(page.locator(".mdreader-export-host")).toHaveCount(0);
});
