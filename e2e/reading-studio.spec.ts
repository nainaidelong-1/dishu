import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const artifacts = resolve(process.cwd(), "output/playwright/reading-studio");
const report = String.raw`# 电力与算力协同阅读报告

把复杂信息，放在一个清晰的阅读空间里。这里保留 Markdown 的结构，也让公式、表格与批注自然地融入正文。

## 01　问题与框架

算力任务可以延后执行，也可以跨区域迁移。通过协调地点与时间，数据中心的部分负荷可以成为电力系统能够调节的柔性资源。

> 阅读提示：双击正文或公式，可直接展开该段源码。每份文档保留自己的编辑状态与撤销历史。

## 02　柔性资源模型

用以下关系表达可调节功率。上下角标、变量与运算符使用统一的数学排版。

$$
P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
$$

| 研究维度 | 关键问题 | 当前进展 |
| --- | --- | --- |
| 空间协同 | 任务迁移与区域电价 | 已建立框架 |
| 时间协同 | 延迟约束与负荷调节 | 正在分析 |
| 阅读体验 | 多文档对照与局部修改 | 已支持 |

## 03　下一步

- [x] 整理研究框架与模型
- [x] 对照文档，标记关键论点
- [ ] 补充仿真结果与结论
`;

async function openReport(page: Page) {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-source").click();
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(report);
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await page.getByRole("tab", { name: /README\.md/ }).click();
  await page.getByTestId("view-preview").click();
  await expect(page.getByRole("heading", { name: "电力与算力协同阅读报告" })).toBeVisible();
  await expect(page.locator(".katex")).toBeVisible();
}

async function screenshot(page: Page, name: string) {
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name), animations: "disabled" });
}

for (const theme of ["light", "dark", "warm"]) {
  test(`${theme} reading studio keeps a compact chrome and captures a realistic document`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.addInitScript((theme) => {
      localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme }));
    }, theme);
    await openReport(page);
    await expect(page.locator(".sidebar-section-count").first()).toHaveText("1 个目录");
    await expect(page.getByRole("tab", { name: /README\.md/ }).locator('[data-icon="document"]')).toBeVisible();
    const toolbar = (await page.getByTestId("document-toolbar").boundingBox())!;
    expect(toolbar.height).toBeLessThanOrEqual(44);
    const command = (await page.getByTestId("command-trigger").boundingBox())!;
    expect(Math.abs(command.x + command.width / 2 - 720)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    await expect(page.getByRole("button", { name: "加粗", exact: true })).toBeVisible();
    await screenshot(page, `workspace-${theme}.png`);
  });
}

test("search palette supports keyboard selection, helpful empty states and focus return", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openReport(page);
  const trigger = page.getByRole("button", { name: "快速打开", exact: true });
  await trigger.click();
  const input = page.getByRole("textbox", { name: "搜索文件名" });
  await expect(input).toBeFocused();
  await expect(page.locator('.quick-results [aria-current="true"]')).toHaveCount(1);
  await screenshot(page, "search-palette.png");
  await input.fill("missing-file-name");
  await expect(page.getByTestId("quick-empty")).toBeVisible();
  await input.press("Enter");
  await expect(page.getByRole("dialog", { name: "快速打开文件" })).toBeVisible();
  await input.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await input.fill("guide");
  await expect(page.locator(".quick-results button")).toHaveCount(1);
  await input.press("Enter");
  await expect(page.getByRole("tab", { name: /guide\.md/ })).toHaveAttribute("aria-selected", "true");
});

test("view indicator follows each view without moving or enlarging the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openReport(page);
  const selector = page.locator(".doc-view-switch");
  const boxes: number[] = [];
  for (const [index, mode] of ["source", "split", "preview"].entries()) {
    await page.getByTestId(`view-${mode}`).click();
    await expect(selector).toHaveAttribute("data-view", mode);
    await expect.poll(() => selector.evaluate((element) => {
      const pill = getComputedStyle(element, "::before");
      return Math.round(new DOMMatrixReadOnly(pill.transform).m41 / Number.parseFloat(pill.width));
    })).toBe(index);
    boxes.push((await page.getByTestId("document-toolbar").boundingBox())!.height);
    await expect(page.getByTestId(`view-${mode}`)).toHaveAttribute("aria-pressed", "true");
  }
  expect(Math.max(...boxes)).toBeLessThanOrEqual(44);
  expect(Math.max(...boxes) - Math.min(...boxes)).toBeLessThanOrEqual(1);
  expect(await selector.evaluate(element => getComputedStyle(element, "::before").transitionDuration)).not.toBe("0s");
});

test("reduced motion removes the new indicator and palette animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReport(page);
  expect(await page.locator(".doc-view-switch").evaluate(element => getComputedStyle(element, "::before").transitionDuration)).toBe("0s");
  await page.getByTestId("command-trigger").click();
  expect(await page.locator(".quick-open").evaluate(element => getComputedStyle(element).animationName)).toBe("none");
  expect(await page.locator(".quick-backdrop").evaluate(element => getComputedStyle(element).animationName)).toBe("none");
});

test("split panes retain their own controls and show a useful empty panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openReport(page);
  await page.getByTestId("split-documents").click();
  const secondary = page.getByTestId("document-panel-secondary");
  await expect(secondary.getByText("还没有打开文档")).toBeVisible();
  await expect(secondary.getByText(/Ctrl\+P 搜索/)).toBeVisible();
  await expect(secondary.locator('.empty-glyph [data-icon="document"]')).toBeVisible();
  await page.getByTestId("tree-item-docs/advanced").click();
  await page.getByTestId("tree-item-docs/advanced/tips.md").click();
  await secondary.getByTestId("view-preview").click();
  await expect(secondary.getByRole("tab", { name: /tips\.md/ })).toHaveAttribute("aria-selected", "true");
  for (const pane of [page.getByTestId("document-panel-primary"), secondary]) {
    const bounds = (await pane.boundingBox())!;
    for (const id of ["format-bold", "view-source", "view-split", "view-preview", "save"]) {
      const control = (await pane.getByTestId(id).boundingBox())!;
      expect(control.x).toBeGreaterThanOrEqual(bounds.x);
      expect(control.x + control.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    }
  }
  await screenshot(page, "workspace-split.png");
});

for (const width of [800, 480]) {
  test(`${width}px navigation and palette keep all controls inside the viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByTestId("open-workspace").click();
    const header = (await page.locator(".app-header").boundingBox())!;
    expect(header.height).toBeLessThanOrEqual(56);
    for (const id of ["command-trigger", "view-menu-trigger", "open-settings", "open-workspace"]) {
      const control = page.getByTestId(id);
      await expect(control).toBeVisible();
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByTestId("command-trigger").click();
    const palette = (await page.locator(".quick-open").boundingBox())!;
    expect(palette.x).toBeGreaterThanOrEqual(0);
    expect(palette.x + palette.width).toBeLessThanOrEqual(width);
    await expect(page.getByRole("textbox", { name: "搜索文件名" })).toBeFocused();
    await screenshot(page, `search-${width}.png`);
  });
}
