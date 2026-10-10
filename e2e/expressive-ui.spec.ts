import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const artifacts = resolve(process.cwd(), "output/playwright/expressive-ui");
const controlArtifacts = resolve(process.cwd(), "output/playwright/document-controls");
const report = String.raw`# 电力与算力协同阅读报告

把复杂信息，放在一个清晰的阅读空间里。让文档、公式和代码自然地融入思考。

## 01　协同的价值

算力任务可以延后执行，也可以跨区域迁移。协调地点与时间，让数据中心的部分负荷成为电力系统能够调节的柔性资源。

> 空间与时间的协同，为新能源消纳与算力调度建立共同的语言。

## 02　柔性资源模型

$$
P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
$$

| 研究维度 | 关键问题 | 当前进展 |
| --- | --- | --- |
| 空间协同 | 任务迁移与区域电价 | 已建立框架 |
| 时间协同 | 延迟约束与负荷调节 | 正在分析 |

## 03　模型记录

~~~python
flexible_power = idc_power - static_power
schedule.optimize(flexible_power)
~~~
`;

async function openReport(page: Page) {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a"); await page.keyboard.insertText(report);
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await page.getByRole("tab", { name: /README\.md/ }).click();
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.locator(".katex")).toBeVisible();
}
async function shot(page: Page, name: string) {
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name), animations: "disabled" });
}

for (const theme of ["light", "white", "warm", "dark"] as const) {
  test(`${theme} redesigned workspace keeps content wide and produces an actual UI screenshot`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.addInitScript(theme => localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme })), theme);
    await openReport(page);
    await expect(page.locator(".library-heading")).toContainText("文件库");
    await expect(page.locator(".sidebar-section-count").first()).toHaveText("1 个目录");
    expect((await page.getByTestId("document-toolbar").boundingBox())!.height).toBeLessThanOrEqual(44);
    const paper = (await page.locator(".markdown-body").boundingBox())!;
    const preview = (await page.getByTestId("preview").boundingBox())!;
    expect(paper.width / preview.width).toBeGreaterThan(.9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    await page.mouse.move(1435, 52);
    await shot(page, `workspace-${theme}.png`);
  });
}

test("pointer light follows position, icons respond and leaving clears the state without moving controls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); await openReport(page);
  const target = page.getByTestId("command-trigger"); const initial = (await target.boundingBox())!;
  await page.mouse.move(initial.x + 25, initial.y + 12);
  await expect(target).toHaveAttribute("data-motion-hover", "true");
  const first = await target.evaluate(element => element.style.getPropertyValue("--motion-x"));
  await page.mouse.move(initial.x + initial.width - 25, initial.y + 12);
  await expect.poll(() => target.evaluate(element => element.style.getPropertyValue("--motion-x"))).not.toBe(first);
  const hovered = (await target.boundingBox())!;
  expect(hovered.width).toBeCloseTo(initial.width, 3); expect(hovered.height).toBeCloseTo(initial.height, 3);
  const settings = page.getByTestId("open-appearance-settings"); await settings.hover();
  await expect(settings).toHaveAttribute("data-motion-hover", "true");
  await expect.poll(() => settings.locator(".ui-icon").evaluate(element => getComputedStyle(element).transform)).not.toBe("none");
  await expect(target).not.toHaveAttribute("data-motion-hover", "true");
  const row = page.getByTestId("tree-item-README.md"); const rowBefore = (await row.boundingBox())!; await row.hover();
  await expect(row).toHaveAttribute("data-motion-hover", "true");
  await expect.poll(() => row.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform).m41)).toBeCloseTo(0, 3);
  const rowAfter = (await row.boundingBox())!;
  expect(rowAfter.x).toBeCloseTo(rowBefore.x, 3); expect(rowAfter.y).toBeCloseTo(rowBefore.y, 3);
  expect(rowAfter.width).toBeCloseTo(rowBefore.width, 3); expect(rowAfter.height).toBeCloseTo(rowBefore.height, 3);
  const treeScroll = await page.locator(".tree-pane").evaluate(element => ({ width: element.clientWidth, scrollWidth: element.scrollWidth, left: element.scrollLeft }));
  expect(treeScroll.scrollWidth).toBeLessThanOrEqual(treeScroll.width);
  expect(treeScroll.left).toBe(0);
  await shot(page, "navigation-hover.png");
  await page.locator(".markdown-body h1").hover();
  await expect(row).not.toHaveAttribute("data-motion-hover", "true");
  await expect(page.locator(".markdown-body")).not.toHaveAttribute("data-motion-hover", "true");
});

test("theme cards lift and sliders paint their actual values; palette remains keyboard accessible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); await openReport(page);
  await page.getByTestId("open-appearance-settings").click();
  await expect(page.getByRole("region", { name: "界面风格" })).toBeVisible();
  await expect(page.getByRole("region", { name: "阅读排版" })).toHaveCount(0);
  const card = page.getByTestId("theme-warm"); await card.hover();
  await expect(card).toHaveAttribute("data-motion-hover", "true");
  await expect.poll(() => card.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42)).toBeLessThan(-2);
  await shot(page, "appearance-panel.png");
  await card.click(); await expect(card).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("settings-category-reading").click();
  const slider = page.getByTestId("reading-zoom"); await slider.focus(); await slider.press("End");
  await expect(slider).toHaveCSS("--range-progress", "100%");
  await page.getByTestId("reset-reading-zoom").click(); await page.getByTestId("settings-done").click();
  await page.getByRole("button", { name: "在文件库中搜索" }).click();
  const search = page.getByRole("textbox", { name: "搜索文件名" }); await expect(search).toBeFocused();
  await search.press("ArrowDown"); await search.press("Escape");
  await expect(page.getByRole("button", { name: "在文件库中搜索" })).toBeFocused();
});

test("empty document actions open the focused pane and illustration responds to hovering", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); await openReport(page);
  await page.getByTestId("split-documents").click();
  const secondary = page.getByTestId("document-panel-secondary");
  const front = secondary.locator(".empty-page--front");
  const start = await front.evaluate(element => getComputedStyle(element).transform);
  await secondary.locator(".empty-start-card .empty-title").hover();
  await expect.poll(() => front.evaluate(element => getComputedStyle(element).transform)).not.toBe(start);
  await shot(page, "empty-split-panel.png");
  await secondary.getByTestId("empty-quick-open").click();
  const search = page.getByRole("textbox", { name: "搜索文件名" }); await search.fill("tips"); await search.press("Enter");
  await expect(secondary.getByRole("tab", { name: /tips\.md/ })).toHaveAttribute("aria-selected", "true");
});

test("live reduced motion stops the hover light and movement while static focus and selected states remain", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); await openReport(page);
  const settings = page.getByTestId("open-appearance-settings"); await settings.hover();
  await expect(settings).toHaveAttribute("data-motion-hover", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("html")).toHaveAttribute("data-interface-motion", "reduced");
  await expect(settings).not.toHaveAttribute("data-motion-hover", "true");
  expect(await settings.evaluate(element => getComputedStyle(element).transform)).toBe("none");
  expect(await settings.locator(".ui-icon").evaluate(element => getComputedStyle(element).transform)).toBe("none");
  await page.getByTestId("view-mode-select").hover();
  expect(await page.locator(".view-current-icon").evaluate(element => getComputedStyle(element).transform)).toBe("none");
  expect(await page.locator(".view-current-icon").evaluate(element => getComputedStyle(element).transitionDuration)).toBe("0s");
  await settings.click(); const card = page.getByTestId("theme-dark"); await card.hover();
  expect(await card.evaluate(element => getComputedStyle(element).transform)).toBe("none");
  expect(await page.getByTestId("settings-popover").evaluate(element => getComputedStyle(element).animationName)).toBe("none");
  await card.click(); await expect(card).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("settings-done").click(); await page.keyboard.press("Tab"); await page.getByTestId("command-trigger").focus();
  expect(await page.getByTestId("command-trigger").evaluate(element => getComputedStyle(element).outlineStyle)).toBe("solid");
});

test("touch input never produces a stale hover light", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1000, height: 850 } });
  const page = await context.newPage();
  try {
    await page.goto(baseURL!); await page.getByTestId("open-workspace").tap();
    await page.getByTestId("open-appearance-settings").tap();
    await page.getByTestId("theme-warm").tap(); await page.getByTestId("settings-done").tap();
    await expect(page.locator('[data-motion-hover="true"]')).toHaveCount(0);
  } finally { await context.close(); }
});

for (const width of [800, 480]) {
  test(`${width}px redesigned settings and navigation remain reachable`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 }); await page.goto("/");
    await page.getByTestId("open-workspace").click(); await page.getByTestId("open-appearance-settings").click();
    for (const control of [page.getByTestId("open-appearance-settings"), page.getByTestId("settings-popover"), page.getByTestId("theme-dark")]) {
      await expect(control).toBeVisible(); const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await page.getByTestId("settings-done").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await shot(page, `compact-${width}.png`);
  });
}

function controlContrast(foreground: number[], background: number[]): number {
  const luminance = (color: number[]) => {
    const values = color.slice(0, 3).map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
  };
  const first = luminance(foreground), second = luminance(background);
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
}

for (const theme of ["white", "light", "dark"] as const) {
  test(`${theme} document controls use a compact view dropdown with readable text`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.addInitScript(theme => localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme })), theme);
    await openReport(page);
    const selector = page.locator(".doc-view-switch");
    for (const mode of ["source", "split", "preview"]) {
      await page.getByTestId("view-mode-select").selectOption(mode);
      await expect(selector).toHaveAttribute("data-view", mode);
      await expect(page.getByTestId("view-mode-select")).toHaveValue(mode);
      expect((await selector.boundingBox())!.width).toBeLessThanOrEqual(110);
      await expect.poll(async () => {
        const colors = await page.getByTestId("view-mode-select").evaluate(element => {
          // Composite translucent surfaces and normalize color-mix(), rather than
          // treating an 8% blue state layer as if it were an opaque blue button.
          const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
          const context = canvas.getContext("2d")!;
          context.fillStyle = "#fff"; context.fillRect(0, 0, 1, 1);
          const ancestors: Element[] = [];
          for (let current: Element | null = element; current; current = current.parentElement) ancestors.push(current);
          for (const current of ancestors.reverse()) {
            context.fillStyle = getComputedStyle(current).backgroundColor; context.fillRect(0, 0, 1, 1);
          }
          const background = [...context.getImageData(0, 0, 1, 1).data];
          context.fillStyle = getComputedStyle(element).color; context.fillRect(0, 0, 1, 1);
          return { foreground: [...context.getImageData(0, 0, 1, 1).data], background };
        });
        return controlContrast(colors.foreground, colors.background);
      }).toBeGreaterThanOrEqual(4.5);
      expect((await page.getByTestId("document-toolbar").boundingBox())!.height).toBeLessThanOrEqual(44);
    }
    await expect(page.getByTestId("eol-chip")).toHaveCount(0);
    await expect(page.getByTestId("status-eol")).toHaveText("换行：LF");
    await mkdir(controlArtifacts, { recursive: true });
    await page.locator(".doc-controls").screenshot({ path: resolve(controlArtifacts, `controls-${theme}.png`), animations: "disabled" });
    await page.screenshot({ path: resolve(controlArtifacts, `workspace-${theme}.png`), animations: "disabled" });
  });
}

test("line-ending metadata follows the focused pane and disappears for empty panes", async ({ page }) => {
  await page.goto("/"); await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("status-eol")).toHaveText("换行：LF");
  await expect(page.getByTestId("status-eol")).toHaveAttribute("title", /保存时保留原格式/);
  await page.getByTestId("split-documents").click();
  await expect(page.getByTestId("status-eol")).toHaveCount(0);
  await page.getByTestId("document-panel-primary").getByRole("tab").click();
  await expect(page.getByTestId("status-eol")).toHaveText("换行：LF");
  await page.getByTestId("close-document-split").click();
  await page.getByRole("button", { name: "关闭 README.md", exact: true }).click();
  await expect(page.getByTestId("status-eol")).toHaveCount(0);
});

test("view dropdown supports keyboard selection and stays in sync with the view shortcut", async ({ page }) => {
  await openReport(page);
  const selector = page.getByTestId("view-mode-select");
  await selector.focus(); await selector.press("Home");
  await expect(selector).toHaveValue("source");
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(page.getByTestId("preview")).toHaveCount(0);
  await selector.press("End");
  await expect(selector).toHaveValue("preview");
  await expect(page.getByTestId("preview")).toBeVisible();
  await expect(page.getByTestId("editor")).toBeHidden();
  await page.keyboard.press("Control+Backslash");
  await expect(selector).toHaveValue("source");
  await page.keyboard.press("Control+Backslash");
  await expect(selector).toHaveValue("split");
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(page.getByTestId("preview")).toBeVisible();
  await expect(page.getByTestId("save")).toBeEnabled();
  await expect(page.getByTestId("editor").locator(".cm-content")).toContainText("电力与算力协同阅读报告");
});

test("each pane retains its own view dropdown value and restores it after restarting", async ({ page }) => {
  await page.goto("/"); await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  const primary = page.getByTestId("document-panel-primary");
  await primary.getByTestId("view-mode-select").selectOption("preview");
  await primary.getByTestId("split-documents").click();
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  const secondary = page.getByTestId("document-panel-secondary");
  await secondary.getByTestId("view-mode-select").selectOption("source");
  await expect(primary.getByTestId("view-mode-select")).toHaveValue("preview");
  await expect(secondary.getByTestId("view-mode-select")).toHaveValue("source");
  await page.reload();
  await page.getByTestId("open-workspace").click();
  await expect(primary.getByTestId("view-mode-select")).toHaveValue("preview");
  await expect(secondary.getByTestId("view-mode-select")).toHaveValue("source");
  await expect(primary.getByTestId("preview")).toBeVisible();
  await expect(secondary.getByTestId("preview")).toHaveCount(0);
});

test("encoding remains a native keyboard selector and saving preserves the chosen encoding", async ({ page }) => {
  await page.goto("/"); await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  const encoding = page.getByRole("combobox", { name: "文件编码" });
  await encoding.focus(); await encoding.press("Home"); await encoding.press("ArrowDown");
  await expect(encoding).toHaveValue("utf-8-bom");
  await expect(page.getByTestId("save")).toHaveText("保存");
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save")).toHaveText("已保存");
  await expect(page.getByTestId("save")).toBeDisabled();
  await page.getByRole("button", { name: "关闭 README.md", exact: true }).click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(encoding).toHaveValue("utf-8-bom");
  await expect(page.getByTestId("status-eol")).toHaveText("换行：LF");
});

test("save action shows modified and saved states without shifting adjacent controls", async ({ page }) => {
  await page.goto("/"); await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click(); await page.getByTestId("view-mode-select").selectOption("source");
  const save = page.getByTestId("save");
  await expect(save).toHaveText("已保存"); await expect(save).toHaveAttribute("data-save-state", "saved");
  const width = (await save.boundingBox())!.width;
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a"); await page.keyboard.insertText("# 控件状态检查\n");
  await expect(save).toHaveText("保存"); await expect(save).toBeEnabled();
  await expect(save).toHaveAttribute("data-save-state", "modified");
  expect((await save.boundingBox())!.width).toBeCloseTo(width, 3);
  await save.click(); await expect(save).toHaveText("已保存"); await expect(save).toBeDisabled();
  expect((await save.boundingBox())!.width).toBeCloseTo(width, 3);
});
