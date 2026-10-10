import { expect, test, type Page } from "@playwright/test";

async function openDocument(page: Page): Promise<void> {
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.locator(".markdown-body h1")).toHaveText("示例工作区");
}

async function setSlider(page: Page, id: string, stepsFromMin: number): Promise<void> {
  await page.getByTestId("settings-category-reading").click();
  const slider = page.getByTestId(id);
  await slider.focus();
  await slider.press("Home");
  for (let i = 0; i < stepsFromMin; i += 1) await slider.press("ArrowRight");
  if (await page.getByTestId("settings-save").isEnabled()) await page.getByTestId("settings-save").click();
}

async function chooseSetting(page: Page, id: string) {
  const section = id.startsWith("theme-") || id.startsWith("reading-style-") ? "appearance" : "reading";
  await page.getByTestId(`settings-category-${section}`).click();
  await page.getByTestId(id).click();
  if (await page.getByTestId("settings-save").isEnabled()) await page.getByTestId("settings-save").click();
}
function contrastRatio(first: string, second: string): number {
  const luminance = (color: string): number => {
    const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
    const linear = channels.map(value => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

async function pageGeometry(page: Page) {
  return page.getByTestId("preview").evaluate((preview) => {
    const paper = preview.querySelector(".markdown-body")!;
    const outer = preview.getBoundingClientRect();
    const inner = paper.getBoundingClientRect();
    return {
      width: inner.width,
      available: preview.clientWidth,
      overflow: preview.scrollWidth - preview.clientWidth,
      leftGap: inner.left - outer.left,
      rightGap: outer.right - inner.right,
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto("/");
  await openDocument(page);
});

test("single preview uses most of a wide window; custom width and adaptive width take effect", async ({ page }) => {
  const initial = await pageGeometry(page);
  expect(initial.width / initial.available, "default page must not leave most of the window empty").toBeGreaterThan(0.75);
  expect(Math.abs(initial.leftGap - initial.rightGap)).toBeLessThan(20);
  expect(initial.overflow).toBeLessThanOrEqual(1);

  await page.getByTestId("open-reading-settings").click();
  await chooseSetting(page, "reading-width-fixed");
  await setSlider(page, "reading-measure", 10); // 68 character widths
  const narrow = await pageGeometry(page);
  await setSlider(page, "reading-measure", 36); // 120 character widths
  await expect.poll(async () => (await pageGeometry(page)).width).toBeGreaterThan(narrow.width + 300);
  const fixed = await pageGeometry(page);
  await page.setViewportSize({ width: 2120, height: 1000 });
  await expect.poll(async () => Math.abs((await pageGeometry(page)).width - fixed.width)).toBeLessThan(2);

  await chooseSetting(page, "reading-width-auto");
  await expect.poll(async () => (await pageGeometry(page)).width).toBeGreaterThan(fixed.width + 100);
  expect(Math.abs((await pageGeometry(page)).width - initial.width)).toBeLessThan(2);
  await expect(page.getByTestId("reading-width-full")).toHaveCount(0);
  expect((await pageGeometry(page)).overflow).toBeLessThanOrEqual(1);
  await page.getByTestId("settings-done").click();
  await page.screenshot({ path: "test-results/appearance/preview-wide-blue-white.png", animations: "disabled" });
});

test("zoom scales document text and images, keeps controls stable, and allows aligned inline editing", async ({ page }) => {
  const heading = page.locator(".markdown-body h1");
  const image = page.locator(".markdown-body img").first();
  await expect(image).toBeVisible();
  const before = { heading: (await heading.boundingBox())!.height, image: (await image.boundingBox())!.width };
  const controlHeight = (await page.getByTestId("open-reading-settings").boundingBox())!.height;
  await page.getByTestId("open-reading-settings").click();
  await chooseSetting(page, "reading-width-auto");
  await setSlider(page, "reading-zoom", 15); // 125%
  await expect(page.getByTestId("reading-zoom-value")).toHaveText("125%");
  expect((await heading.boundingBox())!.height / before.heading).toBeCloseTo(1.25, 1);
  expect((await image.boundingBox())!.width / before.image).toBeCloseTo(1.25, 1);
  expect((await page.getByTestId("open-reading-settings").boundingBox())!.height).toBe(controlHeight);
  expect((await pageGeometry(page)).overflow).toBeLessThanOrEqual(1);
  await page.getByTestId("settings-done").click();

  const paragraph = page.locator('.markdown-body p[data-editable="true"]').first();
  const bounds = (await paragraph.boundingBox())!;
  await paragraph.dblclick();
  const editor = page.getByTestId("preview-source-editor");
  await expect(editor).toBeVisible();
  const editBounds = (await editor.boundingBox())!;
  expect(Math.abs(editBounds.x - bounds.x)).toBeLessThan(3);
  expect(Math.abs(editBounds.y - bounds.y)).toBeLessThan(3);
  await editor.fill("页面缩放后仍可直接编辑这一段。");
  await editor.press("Control+Enter");
  await expect(page.locator(".markdown-body")).toContainText("页面缩放后仍可直接编辑这一段。");
  await page.getByTestId("preview").press("Control+z");
  await expect(page.locator(".markdown-body")).not.toContainText("页面缩放后仍可直接编辑这一段。");

  await page.getByTestId("open-reading-settings").click();
  await chooseSetting(page, "reset-reading-zoom");
  await expect(page.getByTestId("reading-zoom-value")).toHaveText("100%");
});

test("theme presets change the entire workspace and persist with page sizing", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByTestId("open-reading-settings").click();
  const colors: string[] = [];
  for (const theme of ["white", "light", "warm", "dark"]) {
    await chooseSetting(page, `theme-${theme}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByTestId(`theme-${theme}`)).toHaveAttribute("aria-pressed", "true");
    colors.push(await page.locator(".app-header").evaluate((element) => getComputedStyle(element).backgroundColor));
    if (theme === "white") {
      await expect(page.locator("html")).toHaveClass(/theme-light/);
      // The reading surface now lives on the preview instead of a nested paper card.
      expect(await page.getByTestId("preview").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(255, 255, 255)");
      expect(await page.locator(".markdown-body").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
      expect(colors.at(-1)).toBe("rgb(255, 255, 255)");
    }
  }
  expect(new Set(colors).size).toBe(4);
  await chooseSetting(page, "theme-warm");
  await chooseSetting(page, "reading-width-fixed");
  await setSlider(page, "reading-zoom", 15);
  await page.getByTestId("settings-done").click();
  await page.screenshot({ path: "test-results/appearance/preview-warm.png", animations: "disabled" });
  await page.reload();
  await page.getByTestId("open-reading-settings").click();
  await expect(page.getByTestId("theme-warm")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("reading-width-fixed")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("reading-width-full")).toHaveCount(0);
  await expect(page.getByTestId("reading-zoom-value")).toHaveText("125%");
  await chooseSetting(page, "theme-white");
  await page.getByTestId("settings-done").click();
  await openDocument(page);
  await page.screenshot({ path: "test-results/appearance/preview-pure-white.png", animations: "disabled" });
});

test("Typora-inspired palettes and text styles change colors and document typography independently", async ({ page }) => {
  await page.getByTestId("open-reading-settings").click();

  await chooseSetting(page, "theme-sage");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sage");
  await expect(page.locator("html")).toHaveClass(/theme-light/);
  const sage = await page.locator(".app-header").evaluate((element) => getComputedStyle(element).backgroundColor);

  await chooseSetting(page, "theme-graphite");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "graphite");
  await expect(page.locator("html")).toHaveClass(/theme-dark/);
  const graphite = await page.locator(".app-header").evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(sage).not.toBe(graphite);
  await expect(page.getByTestId("theme-midnight")).toHaveCount(0);
  await expect(page.locator("html")).toHaveCSS("--accent", "#c4c4c4");

  await chooseSetting(page, "theme-sage");
  await chooseSetting(page, "reading-style-editorial");
  await expect(page.locator("html")).toHaveAttribute("data-reading-style", "editorial");
  const editorial = await page.locator(".markdown-body").evaluate((body) => ({
    font: getComputedStyle(body).fontFamily,
    headingRule: getComputedStyle(body.querySelector("h1")!).borderBottomStyle,
  }));
  expect(editorial.font).toContain("Georgia");
  expect(editorial.headingRule).toBe("solid");

  await chooseSetting(page, "reading-style-technical");
  await expect(page.locator("html")).toHaveAttribute("data-reading-style", "technical");
  const technicalRule = await page.locator(".markdown-body h2").evaluate((heading) => getComputedStyle(heading).borderLeftWidth);
  expect(technicalRule).toBe("3px");

  await page.reload();
  await page.getByTestId("open-reading-settings").click();
  await expect(page.getByTestId("theme-sage")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("reading-style-technical")).toHaveAttribute("aria-pressed", "true");
});

test("expanded palettes keep readable contrast and the four reading styles fit in one row", async ({ page }) => {
  await page.getByTestId("open-reading-settings").click();
  const palettes = [
    { id: "lavender", scheme: "theme-light" },
    { id: "ocean", scheme: "theme-light" },
    { id: "graphite", scheme: "theme-dark" },
  ] as const;
  const headerColors: string[] = [];
  for (const palette of palettes) {
    await chooseSetting(page, `theme-${palette.id}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", palette.id);
    await expect(page.locator("html")).toHaveClass(new RegExp(palette.scheme));
    const colors = await page.locator(".markdown-body p").first().evaluate(paragraph => ({
      foreground: getComputedStyle(paragraph).color,
      background: getComputedStyle(paragraph.closest(".preview")!).backgroundColor,
    }));
    expect(contrastRatio(colors.foreground, colors.background), palette.id).toBeGreaterThanOrEqual(4.5);
    headerColors.push(await page.locator(".app-header").evaluate(element => getComputedStyle(element).backgroundColor));
  }
  expect(new Set(headerColors).size).toBe(3);

  await chooseSetting(page, "reading-style-academic");
  const academic = await page.locator(".markdown-body").evaluate(body => ({
    font: getComputedStyle(body).fontFamily,
    alignment: getComputedStyle(body.querySelector("p")!).textAlign,
  }));
  expect(academic.font).toContain("Noto Serif CJK SC");
  expect(academic.alignment).toBe("justify");

  const styleChoices = page.getByTestId("settings-popover").locator(".reading-style-choice");
  await expect(styleChoices).toHaveCount(4);
  await expect(page.getByTestId("reading-style-minimal")).toHaveCount(0);
  await expect(page.getByTestId("reading-style-literary")).toHaveCount(0);
  const rowPositions = await styleChoices.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(Math.max(...rowPositions) - Math.min(...rowPositions), "all four style cards should share a row").toBeLessThan(1);

  await page.reload();
  await page.getByTestId("open-reading-settings").click();
  await expect(page.getByTestId("theme-graphite")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("reading-style-academic")).toHaveAttribute("aria-pressed", "true");
});

test("small windows keep settings reachable and split previews fit at 200% zoom", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 600 });
  await page.getByTestId("view-mode-select").selectOption("split");
  await page.getByTestId("open-reading-settings").click();
  await chooseSetting(page, "reading-width-auto");
  await page.getByTestId("reading-zoom").focus();
  await page.getByTestId("reading-zoom").press("End");
  await page.getByTestId("settings-save").click();
  const popover = (await page.getByTestId("settings-popover").boundingBox())!;
  expect(popover.x).toBeGreaterThanOrEqual(0);
  expect(popover.y + popover.height).toBeLessThanOrEqual(600);
  await page.getByTestId("settings-done").click();
  const geometry = await pageGeometry(page);
  expect(geometry.width).toBeLessThanOrEqual(geometry.available);
  expect(geometry.overflow, JSON.stringify(geometry)).toBeLessThanOrEqual(1);
});
