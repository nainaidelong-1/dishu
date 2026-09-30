import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const artifacts = resolve(process.cwd(), "output/playwright/code-block-surfaces");
const markdown = "# 代码块圆角衔接\n\n```text\n你是一名 PyTorch 开发者。\n  代码块标题栏与正文共用一个连续轮廓。\n" + "long_line_".repeat(50) + "\n```\n\n> 嵌套代码块\n>\n> ```python\n> print('hello')\n> ```\n";

async function openCode(page: Page, theme: string, zoom: number, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(({ theme, zoom }) => {
    localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme, readingZoom: zoom }));
  }, { theme, zoom });
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(markdown);
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.locator(".code-controls")).toHaveCount(2);
}

async function joinedSurfaces(page: Page) {
  const cards = await page.locator(".code-controls").evaluateAll(bars => bars.map(bar => {
    const pre = bar.nextElementSibling as HTMLElement;
    const head = getComputedStyle(bar);
    const body = getComputedStyle(pre);
    const headRect = bar.getBoundingClientRect();
    const bodyRect = pre.getBoundingClientRect();
    return {
      tag: pre.tagName,
      leftDelta: headRect.left - bodyRect.left,
      rightDelta: headRect.right - bodyRect.right,
      gap: bodyRect.top - headRect.bottom,
      headTopLeft: head.borderTopLeftRadius,
      headTopRight: head.borderTopRightRadius,
      headBottomLeft: head.borderBottomLeftRadius,
      headBottomRight: head.borderBottomRightRadius,
      bodyTopLeft: body.borderTopLeftRadius,
      bodyTopRight: body.borderTopRightRadius,
      bodyBottomLeft: body.borderBottomLeftRadius,
      bodyBottomRight: body.borderBottomRightRadius,
      headBottomBorder: head.borderBottomWidth,
      bodyTopBorder: body.borderTopWidth,
      headBackground: head.backgroundColor,
      bodyBackground: body.backgroundColor,
      headLeftBorder: `${head.borderLeftWidth} ${head.borderLeftStyle} ${head.borderLeftColor}`,
      bodyLeftBorder: `${body.borderLeftWidth} ${body.borderLeftStyle} ${body.borderLeftColor}`,
    };
  }));
  expect(cards).toHaveLength(2);
  for (const card of cards) {
    expect(card.tag).toBe("PRE");
    expect(Math.abs(card.leftDelta)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(card.rightDelta)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(card.gap)).toBeLessThanOrEqual(0.5);
    expect(card.headBottomLeft).toBe("0px");
    expect(card.headBottomRight).toBe("0px");
    expect(card.bodyTopLeft).toBe("0px");
    expect(card.bodyTopRight).toBe("0px");
    expect(parseFloat(card.headTopLeft)).toBeGreaterThan(0);
    expect(card.headTopLeft).toBe(card.bodyBottomLeft);
    expect(card.headTopRight).toBe(card.bodyBottomRight);
    expect(card.headBottomBorder).toBe("0px");
    expect(parseFloat(card.bodyTopBorder)).toBeGreaterThan(0);
    expect(card.headLeftBorder).toBe(card.bodyLeftBorder);
    expect(card.headBackground).toBe(card.bodyBackground);
  }
}

async function captureCard(page: Page, name: string) {
  const bar = (await page.locator(".code-controls").first().boundingBox())!;
  const pre = (await page.locator("pre").first().boundingBox())!;
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name), animations: "disabled", clip: {
    x: bar.x - 4, y: bar.y - 4, width: bar.width + 8, height: pre.y + pre.height - bar.y + 8,
  } });
}

for (const variant of [
  { theme: "white", zoom: 100, width: 1200 },
  { theme: "light", zoom: 100, width: 1200 },
  { theme: "dark", zoom: 100, width: 1200 },
  { theme: "warm", zoom: 100, width: 1200 },
  { theme: "light", zoom: 125, width: 900 },
  { theme: "white", zoom: 200, width: 800 },
  { theme: "dark", zoom: 200, width: 600 },
]) {
  test(`${variant.theme} ${variant.zoom}% code blocks have continuous corners at ${variant.width}px`, async ({ page }) => {
    await openCode(page, variant.theme, variant.zoom, variant.width);
    await joinedSurfaces(page);
    const pre = page.locator("pre").first();
    expect(await pre.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    expect(await page.getByTestId("preview").evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await captureCard(page, `${variant.theme}-${variant.zoom}-${variant.width}.png`);
    // A code block's source selection must not reintroduce its old top corners.
    await pre.locator("code").dblclick({ position: { x: 30, y: 8 } });
    await expect(page.getByTestId("preview-source-editor")).toHaveValue(/```text/);
    await page.getByTestId("preview-source-editor").press("Escape");
    await joinedSurfaces(page);
  });
}

test("wrapped copy failure feedback keeps the header and body joined in a narrow window", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")),
    } });
  });
  await openCode(page, "warm", 125, 480);
  await page.locator(".code-copy-button").first().click();
  await expect(page.locator(".code-copy-feedback.is-error")).toBeVisible();
  await joinedSurfaces(page);
  expect(await page.getByTestId("preview").evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await captureCard(page, "warm-failure-480.png");
});
