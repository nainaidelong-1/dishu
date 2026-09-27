import { expect, test } from "@playwright/test";

import { replaceEditorText } from "./helpers";

/**
 * 数学公式端到端（R-37）。
 *
 * 单元测试能证明渲染出的 HTML 正确，但证明不了**浏览器里公式真的排成了数学**——
 * KaTeX 依赖自带的样式与字体文件；样式没加载时 HTML 看起来没问题，公式却是散架的。
 * 这里显式断言 KaTeX 的字体族生效 + display 公式有非零尺寸。
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
});

test("行内与块级公式都渲染成 KaTeX 排版产物（R-37）", async ({ page }) => {
  await replaceEditorText(
    page,
    ["质能关系 $E = mc^2$ 是行内公式。", "", "$$", "\\int_0^1 x^2 \\, dx = \\frac{1}{3}", "$$"].join(
      "\n",
    ),
  );

  const preview = page.getByTestId("preview");
  // 行内 + 块级各一处
  await expect(preview.locator(".katex")).toHaveCount(2);
  await expect(preview.locator(".katex-display")).toBeVisible();

  // MathML 语义层（读屏软件读的是它）
  await expect(preview.locator("math").first()).toBeAttached();

  // 原始 $ 记号不应作为正文露出
  await expect(preview).not.toContainText("$E = mc^2$");
});

test("识别 TeX 定界符与保守推断的变量/多行公式，源码仍保持原样", async ({ page }) => {
  const source = String.raw`行内公式 \(P_{\mathrm{flex}}(t)\)。

\[
P_{\mathrm{flex}}(t)
= P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
= P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t) + P_{\mathrm{TSTI}}(t)
\]

无定界符变量 x_i，链接 [目标](https://example.com/x_k)。

P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
= P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t)
+ P_{\mathrm{TSTI}}(t)`;
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click();
  await page.keyboard.press("ControlOrMeta+a");
  await content.evaluate((element, text) => {
    const clipboard = new DataTransfer();
    clipboard.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, source);

  const preview = page.getByTestId("preview");
  await expect(preview).toContainText("TSTI");
  await expect(preview.locator(".katex-display")).toHaveCount(2);
  await expect(preview.locator(".katex")).toHaveCount(4);
  await expect(preview.locator('[data-source-kind="token"]')).toHaveCount(4);
  await expect(preview.getByRole("link", { name: "目标" })).toHaveAttribute("href", "https://example.com/x_k");
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText(String.raw`\(P_{\mathrm{flex}}(t)\)`);
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText(String.raw`\[`);
});

test("KaTeX 的样式与字体确实生效（不是散架的 HTML）", async ({ page }) => {
  await replaceEditorText(page, "行内公式 $a^2 + b^2 = c^2$ 在这里");

  const katex = page.getByTestId("preview").locator(".katex").first();
  await expect(katex).toBeVisible();

  const fontFamily = await katex.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(fontFamily, "KaTeX 自带字体族应生效（说明它的 CSS 已加载）").toContain("KaTeX");

  const box = await katex.boundingBox();
  expect(box, "公式应当有实际尺寸").not.toBeNull();
  expect(box!.width).toBeGreaterThan(20);
});

test("错误公式降级成红色片段，不打掉整篇预览（R-37）", async ({ page }) => {
  await replaceEditorText(page, "前文\n\n$\\frac{1}{$\n\n后文");

  const preview = page.getByTestId("preview");
  await expect(preview.locator(".katex-error")).toBeVisible();
  // 前后文照常渲染
  await expect(preview).toContainText("前文");
  await expect(preview).toContainText("后文");
});
