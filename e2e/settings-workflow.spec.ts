import { expect, test } from "@playwright/test";

test("outside clicks discard settings drafts while saved changes survive reopening", async ({ page }) => {
  await page.goto("/");
  const theme = await page.locator("html").getAttribute("data-theme");
  await page.getByTestId("open-appearance-settings").click();
  await page.getByTestId("theme-dark").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme!);
  await page.getByTestId("command-trigger").click();
  await expect(page.getByTestId("settings-popover")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId("open-appearance-settings").click();
  await expect(page.getByTestId(`theme-${theme}`)).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("theme-dark").click(); await page.getByTestId("settings-save").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("theme-warm").click(); await page.keyboard.press("Escape");
  await expect(page.getByTestId("settings-popover")).toHaveCount(0);
  await page.reload(); await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("separate settings icons share a draft and the empty sidebar opens a workspace", async ({ page }) => {
  await page.goto("/");
  const iconSizes = await page.locator(".app-header .app-utility > svg").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  expect(iconSizes.length).toBeGreaterThanOrEqual(5); expect(iconSizes.every(size => size >= 21)).toBe(true);
  await page.getByTestId("open-reading-settings").click();
  await expect(page.getByRole("region", { name: "阅读排版" })).toBeVisible();
  await expect(page.getByRole("region", { name: "界面风格" })).toHaveCount(0);
  await page.getByTestId("reading-size").focus(); await page.getByTestId("reading-size").press("End");
  await page.getByTestId("open-settings").click();
  await page.getByLabel("Tab 缩进").selectOption("4"); await page.getByTestId("settings-save").click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mdreader.settings.v1")!));
  expect(saved).toMatchObject({ readingSize: 20, tabSize: 4 });
  await page.getByTestId("settings-done").click();
  await page.getByTestId("empty-workspace-open").click({ position: { x: 30, y: 300 } });
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
});
