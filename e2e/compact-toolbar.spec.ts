import { expect, test, type Page } from "@playwright/test";

const actionIds = [
  "format-bold", "format-italic", "format-underline", "format-link", "text-style-menu",
  "encoding-chip", "view-mode-select", "save",
];

async function openDocument(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
}

test("wide windows combine formatting and document actions into one row in every view", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await openDocument(page);
  for (const mode of ["source", "split", "preview"]) {
    await page.getByTestId("view-mode-select").selectOption(mode);
    const toolbar = (await page.getByTestId("document-toolbar").boundingBox())!;
    expect(toolbar.height, `${mode} toolbar should use a single compact row`).toBeLessThanOrEqual(44);
    const centers: number[] = [];
    for (const id of actionIds) {
      const button = page.getByTestId(id);
      await expect(button).toBeVisible();
      expect(await button.evaluate((element) => element.closest(".doc-toolbar") !== null)).toBe(true);
      const box = (await button.boundingBox())!;
      centers.push(box.y + box.height / 2);
    }
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
    const body = (await page.getByTestId("doc-body").boundingBox())!;
    expect(Math.abs(body.y - toolbar.y - toolbar.height)).toBeLessThanOrEqual(1);
  }
  await expect(page.locator(".doc-path")).toHaveCount(0);
  await expect(page.getByTestId("current-path")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /README\.md/ })).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("open-appearance-settings").click();
  await page.getByTestId("theme-white").click();
  await page.getByTestId("settings-save").click();
  await page.getByTestId("settings-done").click();
  await page.screenshot({ path: "test-results/compact-toolbar/preview-single-row.png", animations: "disabled" });
});

test("narrow windows wrap actions without overflow and keep formatting popovers inside the panel", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await openDocument(page);
  const panel = (await page.getByTestId("document-panel-primary").boundingBox())!;
  for (const id of [...actionIds, "format-menu", "insert-menu"]) {
    const action = page.getByTestId(id);
    await expect(action).toBeVisible();
    const box = (await action.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(panel.x);
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.getByTestId("text-style-menu").click();
  const popover = (await page.getByTestId("text-style-popover").boundingBox())!;
  expect(popover.x).toBeGreaterThanOrEqual(panel.x);
  expect(popover.x + popover.width).toBeLessThanOrEqual(panel.x + panel.width);
  await expect(page.getByTestId("format-highlight")).toBeVisible();
  await page.getByTestId("format-font-size").selectOption("24");
  await page.setViewportSize({ width: 600, height: 900 });
  await expect.poll(async () => {
    const resizedPanel = (await page.getByTestId("document-panel-primary").boundingBox())!;
    const popup = (await page.getByTestId("text-style-popover").boundingBox())!;
    return popup.x >= resizedPanel.x && popup.x + popup.width <= resizedPanel.x + resizedPanel.width;
  }).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-style-popover")).toHaveCount(0);
});

test("small preview panels preserve reachable controls and document space", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 600 });
  await openDocument(page);
  await page.getByTestId("view-mode-select").selectOption("preview");
  const panel = (await page.getByTestId("document-panel-primary").boundingBox())!;
  for (const id of actionIds) {
    const action = page.getByTestId(id);
    await expect(action).toBeVisible();
    const box = (await action.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(panel.x);
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
  }
  const body = (await page.getByTestId("doc-body").boundingBox())!;
  expect(body.height).toBeGreaterThan(200);
  await page.getByTestId("text-style-menu").click();
  const popover = (await page.getByTestId("text-style-popover").boundingBox())!;
  expect(popover.x).toBeGreaterThanOrEqual(panel.x);
  expect(popover.x + popover.width).toBeLessThanOrEqual(panel.x + panel.width);
  await expect(page.getByTestId("format-highlight")).toBeVisible();
});
