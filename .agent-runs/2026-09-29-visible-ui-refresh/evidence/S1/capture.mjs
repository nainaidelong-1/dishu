import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

const outputDirectory = resolve(".agent-runs/2026-09-29-visible-ui-refresh/evidence/S1");
const screenshotPath = resolve(outputDirectory, "before-v001.png");
await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "light",
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:1420/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByRole("heading", { name: "示例工作区", level: 1 })).toBeVisible();
  await expect(page.locator(".md-image-missing")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: screenshotPath, fullPage: false, animations: "disabled" });
  const png = await readFile(screenshotPath);
  const dimensions = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
  const sha256 = createHash("sha256").update(png).digest("hex").toUpperCase();
  const note = [
    "# S1 baseline capture v001",
    "",
    "- Browser: Microsoft Edge (Playwright channel msedge, headless)",
    "- Viewport: 1440 × 900 CSS pixels; device scale factor 1",
    "- Theme: light",
    "- Fixture: browser preview's sample workspace, README.md (opened via existing UI test flow)",
    "- Visible content: app header, workspace/file navigation, README.md document tab, editing toolbar, Markdown editor and populated preview",
    "- Base commit: 9db158fbde6cd4b78a53fbd58214f684c5b6ce7e",
    `- PNG dimensions: ${dimensions.width} × ${dimensions.height}`,
    `- Screenshot SHA-256: ${sha256}`,
    "- Source changes: none during S1",
    "",
  ].join("\n");
  await writeFile(resolve(outputDirectory, "capture-note-v001.md"), note, "utf8");
  console.log(JSON.stringify({ screenshotPath, dimensions, sha256 }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
