import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

const outputDirectory = resolve(".agent-runs/2026-09-29-visible-ui-refresh/evidence/S2");
const screenshotPath = resolve(outputDirectory, "after-v001.png");
const sourceFiles = ["src/App.css", "e2e/ui-layout.spec.ts", "e2e/markdown-preview.spec.ts"];
const baseCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const sourcePatch = execFileSync("git", ["diff", "--binary", "--", ...sourceFiles]);
const sourcePatchSha256 = createHash("sha256").update(sourcePatch).digest("hex").toUpperCase();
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
    "# S2 workspace capture v001",
    "",
    "- Browser: Microsoft Edge (Playwright channel msedge, headless)",
    "- Viewport: 1440 × 900 CSS pixels; device scale factor 1",
    "- Theme: light",
    "- Fixture: browser preview sample workspace, README.md, opened through the same UI flow as S1",
    "- Source patch includes: src/App.css, e2e/ui-layout.spec.ts, e2e/markdown-preview.spec.ts",
    `- Source base commit at capture: ${baseCommit}`,
    `- Source patch SHA-256 at capture: ${sourcePatchSha256}`,
    `- PNG dimensions: ${dimensions.width} × ${dimensions.height}`,
    `- Screenshot SHA-256: ${sha256}`,
    "- S1 comparison: evidence/S1/before-v001.png",
    "",
  ].join("\n");
  await writeFile(resolve(outputDirectory, "capture-note-v001.md"), note, "utf8");
  console.log(JSON.stringify({ screenshotPath, dimensions, sha256, baseCommit, sourcePatchSha256 }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
