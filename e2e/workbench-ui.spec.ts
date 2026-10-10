import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

const artifacts = resolve(process.cwd(), "output/playwright/workbench-ui");
const report = String.raw`# 清晰的阅读工作台

把注意力留给文档。文件、标签和工具各有清楚的位置，操作时及时显示反馈。

## 阅读与思考

在源码、分屏与预览之间切换，保留同一份文档的内容和编辑状态。

> 一个安静的界面，也应该让每个操作容易发现。

## 柔性资源模型

$$
P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
$$

| 研究维度 | 关注的问题 | 当前进展 |
| --- | --- | --- |
| 空间协同 | 区域迁移与电价 | 已建立框架 |
| 时间协同 | 延迟约束与调度 | 正在分析 |

## 模型记录

~~~python
flexible_power = idc_power - static_power
schedule.optimize(flexible_power)
~~~

## 延伸阅读

${"在同一个工作台中对照材料、编辑笔记与查看公式。页面宽度随窗口调整，工具栏保持紧凑。\n\n".repeat(18)}`;

async function openReport(page: Page) {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(report);
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.getByRole("heading", { name: "清晰的阅读工作台", exact: true })).toBeVisible();
  await expect(page.locator(".katex")).toBeVisible();
  // Visible Markdown can precede the next-frame reading-position restore and
  // selection's smooth scroll. A late scroll legitimately dismisses hover help.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  let previous: string | undefined;
  let stableSamples = 0;
  await expect.poll(async () => {
    const snapshot = await page.getByTestId("preview").evaluate(element => {
      const source = element.closest(".document-panel")?.querySelector(".cm-scroller");
      return JSON.stringify([element.scrollTop, element.scrollHeight, element.clientHeight, source?.scrollTop ?? 0]);
    });
    stableSamples = snapshot === previous ? stableSamples + 1 : 1;
    previous = snapshot;
    return stableSamples;
  }, { intervals: [50, 75, 100] }).toBeGreaterThanOrEqual(4);
  // Ensure the next hover starts with a real pointerover after initialization.
  await leaveHint(page);
}

async function capture(page: Page, name: string) {
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name), animations: "disabled" });
}

async function showHint(page: Page, anchor: Locator) {
  await anchor.hover();
  const hint = page.getByRole("tooltip");
  await expect(hint).toBeVisible();
  return hint;
}

async function leaveHint(page: Page) {
  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width - 2, viewport.height - 2);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
}

function contrast(foreground: number[], background: number[]): number {
  const luminance = (color: number[]) => {
    const channels = color.slice(0, 3).map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const first = luminance(foreground), second = luminance(background);
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
}

async function textContrast(target: Locator) {
  const colors = await target.evaluate(element => {
    // Canvas normalizes modern color(srgb ...) / color-mix values and composites alpha.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 1, 1);
    const chain: Element[] = [];
    for (let parent: Element | null = element; parent; parent = parent.parentElement) chain.push(parent);
    for (const ancestor of chain.reverse()) {
      context.fillStyle = getComputedStyle(ancestor).backgroundColor;
      context.fillRect(0, 0, 1, 1);
    }
    const background = [...context.getImageData(0, 0, 1, 1).data];
    context.fillStyle = getComputedStyle(element).color;
    context.fillRect(0, 0, 1, 1);
    return { foreground: [...context.getImageData(0, 0, 1, 1).data], background };
  });
  return contrast(colors.foreground, colors.background);
}

async function expectHintInViewport(page: Page, hint: Locator) {
  const box = (await hint.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
}

for (const theme of ["white", "light", "warm", "dark"] as const) {
  test(`${theme} workbench keeps selected outline readable and chrome compact`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.addInitScript(theme => localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme })), theme);
    await openReport(page);
    const current = page.locator('.outline-item[aria-current="location"]');
    await expect(current).toHaveCount(1);
    await expect.poll(() => textContrast(current)).toBeGreaterThanOrEqual(4.5);
    await current.hover();
    await expect.poll(() => textContrast(current)).toBeGreaterThanOrEqual(4.5);
    expect((await page.getByTestId("document-toolbar").boundingBox())!.height).toBeLessThanOrEqual(44);
    expect((await page.locator(".app-header").boundingBox())!.height).toBeLessThanOrEqual(56);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    await expect(page.locator(".documents-layout")).toHaveCSS("padding", "0px");
    await expect(page.locator(".sidebar")).toHaveCSS("border-radius", "0px");
    for (const surface of [page.getByTestId("document-panel-primary"), page.locator(".markdown-body")]) {
      await expect(surface).toHaveCSS("border-radius", "0px");
      await expect(surface).toHaveCSS("border-top-width", "0px");
      await expect(surface).toHaveCSS("box-shadow", "none");
    }
    await expect(page.locator(".markdown-body")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const activeTabSurface = page.locator(".document-tab-wrap").filter({ has: page.getByRole("tab", { selected: true }) });
    const toolbarBackground = await page.getByTestId("document-toolbar").evaluate(element => getComputedStyle(element).backgroundColor);
    const selectedSurface = await activeTabSurface.evaluate(element => ({
      background: getComputedStyle(element).backgroundColor,
      boxShadow: getComputedStyle(element).boxShadow,
    }));
    expect(selectedSurface.background).not.toBe(toolbarBackground);
    expect(selectedSurface.boxShadow).toContain("inset");
    await leaveHint(page);
    if (theme !== "warm") await capture(page, `workspace-${theme}.png`);
  });
}

test("short hover delay reveals useful help and a shortcut without moving its anchor", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openReport(page);
  const anchor = page.getByTestId("command-trigger");
  const initial = (await anchor.boundingBox())!;
  await anchor.hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.waitForTimeout(80);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  const hint = page.getByRole("tooltip");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("搜索并打开文档");
  await expect(hint.locator("kbd")).toHaveText("Ctrl P");
  await expect(anchor).toHaveAttribute("title", "Ctrl+P · 搜索并打开文档");
  const id = await hint.getAttribute("id");
  await expect(anchor).toHaveAttribute("aria-describedby", id!);
  const hovered = (await anchor.boundingBox())!;
  expect(hovered.width).toBeCloseTo(initial.width, 3);
  expect(hovered.height).toBeCloseTo(initial.height, 3);
  await expectHintInViewport(page, hint);
  await leaveHint(page);
  await expect(anchor).not.toHaveAttribute("aria-describedby");
  const settingsHint = await showHint(page, page.getByTestId("open-appearance-settings"));
  await expect(settingsHint).toContainText("主题与文字风格");
  await capture(page, "settings-hover-help.png");
});

test("leaving, clicking, Escape and document scrolling remove stale help", async ({ page }) => {
  await openReport(page);
  const anchor = page.getByTestId("text-style-menu");
  await showHint(page, anchor);
  await leaveHint(page);
  await showHint(page, anchor);
  await anchor.click();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(page.getByTestId("text-style-popover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-style-popover")).toHaveCount(0);
  await leaveHint(page);
  await showHint(page, anchor);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await leaveHint(page);
  await showHint(page, anchor);
  const preview = page.getByTestId("preview");
  expect(await preview.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  await preview.evaluate(element => { element.scrollTop += 80; });
  await expect.poll(() => preview.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("Tab focus shows accessible help immediately and activating a control clears it", async ({ page }) => {
  await openReport(page);
  await page.getByTestId("command-trigger").focus();
  await page.keyboard.press("Tab");
  const view = page.getByTestId("view-menu-trigger");
  await expect(view).toBeFocused();
  await expect(page.getByRole("tooltip")).toContainText("显示面板与专注模式");
  await page.keyboard.press("Space");
  await expect(page.getByRole("menu", { name: "视图", exact: true })).toBeVisible();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(view).toBeFocused();
  await page.keyboard.press("Tab");
  const settings = page.getByTestId("open-appearance-settings");
  await expect(settings).toBeFocused();
  await expect(page.getByRole("tooltip")).toContainText("主题与文字风格");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("settings-popover")).toBeVisible();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("480px help stays inside the window and preserves compact document controls", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 850 });
  await openReport(page);
  for (const anchor of [page.getByTestId("open-appearance-settings"), page.getByTestId("text-style-menu"), page.getByTestId("format-bold")]) {
    const hint = await showHint(page, anchor);
    await expectHintInViewport(page, hint);
    await leaveHint(page);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(480);
});

test("help in either narrow split panel uses an unclipped portal without stealing focus", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await openReport(page);
  await page.getByTestId("split-documents").click();
  const secondary = page.getByTestId("document-panel-secondary");
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(secondary.getByTestId("format-bold")).toBeVisible();
  for (const pane of [page.getByTestId("document-panel-primary"), secondary]) {
    const before = await page.evaluateHandle(() => document.activeElement);
    const hint = await showHint(page, pane.getByTestId("format-bold"));
    await expect(hint).toHaveText("加粗选中文字");
    expect(await hint.evaluate(element => element.parentElement === document.body)).toBe(true);
    await expectHintInViewport(page, hint);
    expect(await page.evaluate(element => element === document.activeElement, before)).toBe(true);
    await before.dispose();
    await leaveHint(page);
  }
});

test("help remains visible when the pointer moves onto it and closes after leaving it", async ({ page }) => {
  await openReport(page);
  const anchor = page.getByTestId("format-bold");
  const hint = await showHint(page, anchor);
  await hint.hover();
  await page.waitForTimeout(260);
  await expect(hint).toBeVisible();
  await expect(anchor).toHaveAttribute("aria-describedby", (await hint.getAttribute("id"))!);
  await leaveHint(page);
  await expect(anchor).not.toHaveAttribute("aria-describedby");
});

test("search separates file name and location and Enter opens the row highlighted by the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openReport(page);
  await page.getByTestId("command-trigger").click();
  const input = page.getByRole("textbox", { name: "搜索文件名" });
  await expect(input).toBeFocused();
  const guide = page.locator(".quick-results").getByRole("button", { name: /docs\/guide\.md$/ });
  await expect(guide.locator(".quick-file-name")).toHaveText("guide.md");
  await expect(guide.locator(".quick-file-location")).toContainText("docs");
  const name = (await guide.locator(".quick-file-name").boundingBox())!;
  const location = (await guide.locator(".quick-file-location").boundingBox())!;
  expect(location.y).toBeGreaterThan(name.y);
  await guide.hover();
  await expect(guide).toHaveAttribute("aria-current", "true");
  await expect(page.locator('.quick-results [aria-current="true"]')).toHaveCount(1);
  await expect(input).toBeFocused();
  await capture(page, "search-palette.png");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "快速打开文件" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /guide\.md/ })).toHaveAttribute("aria-selected", "true");
});

test("reduced motion keeps readable help while disabling its entrance animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReport(page);
  const hint = await showHint(page, page.getByTestId("open-appearance-settings"));
  expect(await hint.evaluate(element => getComputedStyle(element).animationName)).toBe("none");
  expect(await hint.evaluate(element => getComputedStyle(element).transitionDuration)).toBe("0s");
  await expectHintInViewport(page, hint);
  await leaveHint(page);
});

test("touch actions do not leave an inaccessible hover tooltip behind", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1000, height: 850 } });
  const page = await context.newPage();
  try {
    await page.goto(baseURL!);
    await page.getByTestId("open-workspace").tap();
    await page.getByTestId("open-appearance-settings").tap();
    await page.getByTestId("theme-warm").tap();
    await page.getByTestId("settings-done").tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("moving from help onto a disabled saved action clears the previous hint", async ({ page }) => {
  await openReport(page);
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save")).toBeDisabled();
  await showHint(page, page.getByTestId("format-bold"));
  await page.getByTestId("save").hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});
