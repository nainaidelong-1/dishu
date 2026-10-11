import { expect, test } from "@playwright/test";

test("地书 shows its logo and preserves existing preferences after rebranding", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme: "warm", readingStyle: "academic" })));
  await page.goto("/");
  await expect(page).toHaveTitle("地书 · Markdown 阅读与编辑");
  await expect(page.locator(".app-title")).toHaveText("地书");
  const logo = page.locator(".app-mark img");
  await expect(logo).toBeVisible();
  expect(await logo.evaluate(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0)).toBe(true);
  const svg = await (await page.request.get("/dishu.svg")).text();
  expect(svg).toContain("山河成卷");
  expect(svg).toContain('id="page-river"');
  expect(svg).toContain("#0F514B");
  expect(await page.locator('link[rel="icon"]').getAttribute("href")).toBe("/dishu.svg");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mdreader.settings.v1")!).readingStyle)).toBe("academic");
  await page.screenshot({ path: "test-results/dishu-workspace.png" });
});
