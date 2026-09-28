import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const screenshots = resolve(process.cwd(), ".agent-runs/2026-09-28-ui-polish/evidence/UI-03/screenshots");

async function openSampleDocument(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
}

async function layoutMetrics(page: import("@playwright/test").Page) {
  return page.locator(".app-header").evaluate((header) => {
    const bounds = header.getBoundingClientRect();
    const rowCenters = Array.from(header.children)
      .map((child) => child.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .map((rect) => Math.round(rect.top + rect.height / 2));
    return {
      width: bounds.width,
      height: bounds.height,
      clientWidth: header.clientWidth,
      scrollWidth: header.scrollWidth,
      rowCenters: [...new Set(rowCenters)],
      viewportWidth: window.innerWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
    };
  });
}

test.describe("UI-03 responsive navigation and document actions", () => {
  test("1024px workspace keeps the app header to one row and at most 56px", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await openSampleDocument(page);

    const metrics = await layoutMetrics(page);
    expect(metrics.height, `header metrics: ${JSON.stringify(metrics)}`).toBeLessThanOrEqual(56);
    expect(metrics.rowCenters, `header metrics: ${JSON.stringify(metrics)}`).toHaveLength(1);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.documentScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth);

    await mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: resolve(screenshots, "ui-03-1024px-v001.png"),
      fullPage: false,
      animations: "disabled",
    });
  });

  test("800px workspace keeps app actions reachable without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await openSampleDocument(page);

    const actionLocators = [
      page.getByRole("button", { name: "快速打开" }),
      page.getByTestId("view-menu-trigger"),
      page.getByTestId("open-settings"),
      page.getByTestId("open-workspace"),
    ];
    const actionBounds = [];
    for (const action of actionLocators) {
      await expect(action).toBeVisible();
      await expect(action).toBeEnabled();
      const box = await action.boundingBox();
      expect(box, "visible app action should have a rendered box").not.toBeNull();
      actionBounds.push(box!);
    }

    const metrics = await layoutMetrics(page);
    expect(metrics.height, `header metrics: ${JSON.stringify(metrics)}`).toBeLessThanOrEqual(56);
    expect(metrics.rowCenters, `header metrics: ${JSON.stringify(metrics)}`).toHaveLength(1);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.documentScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth);
    for (const box of actionBounds) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(800);
    }

    await mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: resolve(screenshots, "ui-03-800px-v001.png"),
      fullPage: false,
      animations: "disabled",
    });
  });

  test("view menu reports state and closes with Escape or an outside click", async ({ page }) => {
    await openSampleDocument(page);
    const trigger = page.getByTestId("view-menu-trigger");
    const menu = page.getByRole("menu", { name: "视图" });
    const treeToggle = menu.getByRole("menuitemcheckbox", { name: "文件树" });
    const outlineToggle = menu.getByRole("menuitemcheckbox", { name: "大纲" });
    const focusToggle = menu.getByRole("menuitemcheckbox", { name: "专注" });

    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(treeToggle).toHaveAttribute("aria-checked", "true");
    await expect(outlineToggle).toHaveAttribute("aria-checked", "true");
    await expect(focusToggle).toHaveAttribute("aria-checked", "false");

    await treeToggle.click();
    await expect(treeToggle).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("navigation", { name: "文件树" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(outlineToggle).toBeVisible();
    await outlineToggle.click();
    await expect(outlineToggle).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await trigger.click();
    await focusToggle.click();
    await expect(focusToggle).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".app-body")).toHaveClass(/app-body--focused/);
    await page.locator(".app-title").click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("tree filter and panel actions keep their effects outside the draggable tabs", async ({ page }) => {
    await openSampleDocument(page);
    const filter = page.getByTestId("only-markdown");
    await expect(filter).toBeVisible();
    await expect(filter.locator("xpath=ancestor::*[contains(concat(' ',normalize-space(@class),' '),' tree-toolbar ')]")).toBeVisible();
    await expect(page.getByTestId("tree-item-notes.txt")).toHaveCount(0);
    await filter.click();
    await expect(page.getByTestId("tree-item-notes.txt")).toHaveCount(1);
    await filter.click();
    await expect(page.getByTestId("tree-item-notes.txt")).toHaveCount(0);

    const primary = page.getByTestId("document-panel-primary");
    const tablist = primary.getByRole("tablist");
    const createSplit = primary.getByTestId("split-documents");
    await expect(createSplit).toBeVisible();
    expect(await createSplit.evaluate((element) => element.closest('[role="tablist"]'))).toBeNull();
    await createSplit.click();

    const secondary = page.getByTestId("document-panel-secondary");
    await expect(secondary).toBeVisible();
    const layoutToggle = secondary.getByTestId("toggle-document-layout");
    const closeSplit = secondary.getByTestId("close-document-split");
    expect(await layoutToggle.evaluate((element) => element.closest('[role="tablist"]'))).toBeNull();
    expect(await closeSplit.evaluate((element) => element.closest('[role="tablist"]'))).toBeNull();
    await layoutToggle.click();
    await expect(page.getByTestId("documents-layout")).toHaveClass(/documents-layout--vertical/);
    await layoutToggle.click();
    await expect(page.getByTestId("documents-layout")).toHaveClass(/documents-layout--horizontal/);
    await closeSplit.click();
    await expect(secondary).toHaveCount(0);

    // Context actions live alongside the tab strip while the existing drag handle remains on the tab itself.
    await expect(tablist.getByRole("tab", { name: /README\.md/ })).not.toHaveAttribute("draggable", "true");
  });
});
