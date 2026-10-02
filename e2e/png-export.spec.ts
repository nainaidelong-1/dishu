import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

interface Rect { x: number; y: number; width: number; height: number }
interface PngWitness { width: number; height: number; headings: string[]; regions: Record<string, Rect> }

const selected = "# 中文选中导出\n\n$x_1^2 = 3$\n\n![本地图](assets/demo.png)\n\n```mermaid\nflowchart LR\n A[中文读者] --> B[长图导出]\n```\n\n选中部分的末尾完整保留。";
const longSource = `${selected}\n\n${Array.from({ length: 36 }, (_, index) => `第 ${index + 1} 段：电力与算力协同需要同时考虑任务分配、能源需求、网络时延与资源约束。这里用中文长段落检查长图在窗口外仍能完整渲染，公式和本地图片不应丢失。`).join("\n\n")}\n\n文档最后一段：长图的尾部必须完整保留，不能只导出可见屏幕。`;

async function open(page: Page, text: string) {
  // Observe the real snapshot at PNG encoding without replacing rendering,
  // modifying any pixel, or relying on a development-only module import.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      const article = document.querySelector<HTMLElement>(".mdreader-export-host .export-document");
      if (article && type === "image/png") {
        const parent = article.getBoundingClientRect();
        const regions: Record<string, Rect> = {};
        const selectors = { chinese: "h1", math: ".katex", diagram: ".mermaid-diagram svg",
          diagramText: ".mermaid-diagram svg text", image: "img", tail: ":scope > p:last-child" };
        for (const [name, selector] of Object.entries(selectors)) {
          const element = name === "diagramText"
            ? Array.from(article.querySelectorAll(selector)).find(node => node.textContent?.includes("中文读者"))
            : article.querySelector(selector);
          if (!element) continue;
          const rect = element.getBoundingClientRect();
          regions[name] = { x: rect.x - parent.x, y: rect.y - parent.y, width: rect.width, height: rect.height };
        }
        (window as Window & { __pngWitness?: PngWitness }).__pngWitness = {
          width: this.width, height: this.height, regions,
          headings: Array.from(article.querySelectorAll("h1")).map(node => node.textContent ?? ""),
        };
      }
      return original.call(this, callback, type, quality);
    };
  });
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(text);
}

async function downloadAndInspect(page: Page, menu: string, testInfo: TestInfo) {
  await page.getByTestId("export-document").click();
  const pending = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: menu, exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("README.png");
  const path = testInfo.outputPath("export.png");
  await download.saveAs(path);
  const png = await readFile(path);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(png.length).toBeGreaterThan(10000);
  await expect(page.getByTestId("status-message")).toContainText("已导出");
  await expect(page.locator(".mdreader-export-host")).toHaveCount(0);
  const witness = await page.evaluate(() => (window as Window & { __pngWitness?: PngWitness }).__pngWitness!);
  expect(witness).toBeTruthy();
  expect(png.readUInt32BE(16)).toBe(witness.width);
  expect(png.readUInt32BE(20)).toBe(witness.height);
  const pixels = await page.evaluate(async ({ uri, regions }) => {
    const image = new Image(); image.src = uri; await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0);
    const result: Record<string, { dark: number; colorful: number; area: number }> = {};
    for (const [name, rect] of Object.entries(regions)) {
      const x = Math.max(0, Math.floor(rect.x)); const y = Math.max(0, Math.floor(rect.y));
      const width = Math.min(canvas.width - x, Math.ceil(rect.width)); const height = Math.min(canvas.height - y, Math.ceil(rect.height));
      if (width <= 0 || height <= 0) { result[name] = { dark: 0, colorful: 0, area: 0 }; continue; }
      const data = context.getImageData(x, y, width, height).data;
      let dark = 0; let colorful = 0;
      for (let index = 0; index < data.length; index += 4) {
        const r = data[index]!; const g = data[index + 1]!; const b = data[index + 2]!;
        if (Math.min(r, g, b) < 200) dark += 1;
        if (Math.max(r, g, b) - Math.min(r, g, b) > 35) colorful += 1;
      }
      result[name] = { dark, colorful, area: width * height };
    }
    return { width: image.naturalWidth, height: image.naturalHeight, regions: result };
  }, { uri: `data:image/png;base64,${png.toString("base64")}`, regions: witness.regions });
  await testInfo.attach("exported-png", { path, contentType: "image/png" });
  const inspectionPath = testInfo.outputPath("pixel-inspection.json");
  await writeFile(inspectionPath, JSON.stringify({ witness, pixels }, null, 2));
  await testInfo.attach("png-pixel-inspection", { path: inspectionPath, contentType: "application/json" });
  expect(pixels.width).toBeGreaterThanOrEqual(1080);
  for (const name of ["chinese", "math", "diagram", "diagramText", "image", "tail"]) {
    expect(pixels.regions[name], `${name} has a measurable exported region`).toBeTruthy();
    expect(pixels.regions[name]!.dark, `${name} is rendered in the decoded PNG`).toBeGreaterThan(name === "math" ? 40 : 200);
  }
  expect(pixels.regions.image!.colorful, "local image has its original colored pixels").toBeGreaterThan(1000);
  expect(witness.regions.tail!.y + witness.regions.tail!.height).toBeLessThanOrEqual(pixels.height - 25);
  return { witness, pixels };
}

test("full PNG contains Chinese, KaTeX, Mermaid, local image and the offscreen tail", async ({ page }, testInfo) => {
  await open(page, longSource);
  const { witness, pixels } = await downloadAndInspect(page, "PNG 长图 · 全文", testInfo);
  expect(witness.headings).toEqual(["中文选中导出"]);
  expect(pixels.height).toBeGreaterThan(2500);
  expect(witness.regions.tail!.y).toBeGreaterThan(2200);
  await expect(page.getByTestId("dirty-dot")).toBeVisible();
});

test("selection PNG contains exactly the chosen blocks and excludes surrounding headings", async ({ page }, testInfo) => {
  const source = `# 不应导出的前文\n\n${selected}\n\n# 不应导出的后文`;
  await open(page, source);
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Home");
  await page.keyboard.down("Shift");
  for (let line = 0; line < selected.split("\n").length; line += 1) await page.keyboard.press("ArrowDown");
  await page.keyboard.up("Shift");
  const { witness, pixels } = await downloadAndInspect(page, "PNG 长图 · 选中内容", testInfo);
  expect(witness.headings).toEqual(["中文选中导出"]);
  expect(pixels.height).toBeGreaterThan(400);
  expect(pixels.height).toBeLessThan(1200);
  await expect.poll(async () => (await page.getByTestId("editor").locator(".cm-line").allTextContents()).join("\n")).toBe(source);
});

test("selection export is disabled with an empty selection and missing assets report failure", async ({ page }) => {
  await open(page, "# 图片缺失\n\n![missing](assets/not-found.png)");
  await page.keyboard.press("Control+Home");
  await page.getByTestId("export-document").click();
  await expect(page.getByRole("menuitem", { name: "PNG 长图 · 选中内容" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "PNG 长图 · 全文" }).click();
  await expect(page.getByTestId("status-message")).toContainText("图片无法读取");
  await expect(page.locator(".mdreader-export-host")).toHaveCount(0);
  await expect(page.getByTestId("export-document")).toBeEnabled();
});
