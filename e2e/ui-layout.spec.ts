import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const screenshots = resolve(process.cwd(), "test-results/ui-layout/screenshots");

function maxTransitionSeconds(value: string): number {
  return Math.max(...value.split(",").map((part) => {
    const duration = part.trim();
    const amount = Number.parseFloat(duration);
    return duration.endsWith("ms") ? amount / 1000 : amount;
  }));
}

function contrastRatio(foreground: string, background: string): number {
  const luminance = (color: string) => {
    const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    if (!channels || channels.length !== 3) throw new Error(`Unexpected computed color: ${color}`);
    const [red, green, blue] = channels.map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };

  const foregroundLuminance = luminance(foreground);
  const backgroundLuminance = luminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

async function openSampleDocument(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
}

async function waitForScreenshotContent(page: import("@playwright/test").Page): Promise<void> {
  await expect(page.getByRole("heading", { name: "示例工作区", level: 1 })).toBeVisible();
  await expect(page.locator(".md-image-missing")).toBeVisible();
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
  test("1024px light workspace joins document surfaces and keeps the app header to one row", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await openSampleDocument(page);
    await waitForScreenshotContent(page);

    const metrics = await layoutMetrics(page);
    expect(metrics.height, `header metrics: ${JSON.stringify(metrics)}`).toBeLessThanOrEqual(56);
    expect(metrics.rowCenters, `header metrics: ${JSON.stringify(metrics)}`).toHaveLength(1);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.documentScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth);

    const layers = await page.evaluate(() => {
      const style = (selector: string) => {
        const element = document.querySelector(selector);
        if (!element) throw new Error(`Missing visual layer: ${selector}`);
        const computed = getComputedStyle(element);
        const backgroundChannels = computed.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
        return {
          background: computed.backgroundColor,
          backgroundAlpha: backgroundChannels.length === 4 ? backgroundChannels[3] : 1,
          backdropFilter: computed.backdropFilter,
          borderRadius: computed.borderRadius,
          borderWidth: computed.borderTopWidth,
          boxShadow: computed.boxShadow,
        };
      };
      return {
        header: style(".app-header"),
        sidebar: style(".sidebar"),
        panel: style(".document-panel"),
        panelHeader: style(".document-panel-header"),
        documentToolbar: style(".doc-toolbar"),
        formatToolbar: style(".editor-toolbar"),
        editorSurface: style(".cm-editor"),
        readingSurface: style(".preview"),
        readingPaper: style(".markdown-body"),
      };
    });
    expect(layers.header.background).not.toBe(layers.sidebar.background);
    expect(layers.sidebar.background).not.toBe(layers.panel.background);
    expect(layers.panelHeader.background).not.toBe(layers.readingSurface.background);
    expect(layers.documentToolbar.background).not.toBe(layers.panelHeader.background);
    expect(layers.formatToolbar.backgroundAlpha).toBe(0);
    expect(await page.getByTestId("editor-toolbar").evaluate((toolbar) => toolbar.closest(".doc-toolbar") !== null)).toBe(true);
    expect(layers.panel.background).toBe(layers.readingSurface.background);
    expect(layers.readingSurface.backgroundAlpha).toBe(1);
    expect(layers.readingPaper.backgroundAlpha).toBe(0);
    expect(layers.panel.borderRadius).toBe("0px");
    expect(layers.panel.borderWidth).toBe("0px");
    expect(layers.panel.boxShadow).toBe("none");
    expect(layers.sidebar.borderRadius).toBe("0px");
    expect(layers.sidebar.borderWidth).toBe("0px");
    expect(layers.sidebar.boxShadow).toBe("none");
    expect(layers.header.backgroundAlpha).toBe(1);
    expect(layers.header.backdropFilter).toBe("none");
    expect(layers.readingPaper.borderRadius).toBe("0px");
    expect(layers.readingPaper.borderWidth).toBe("0px");
    expect(layers.readingPaper.boxShadow).toBe("none");

    const statusAlpha = await page.locator(".statusbar").evaluate((element) => {
      const channels = getComputedStyle(element).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
      return channels.length === 4 ? channels[3] : 1;
    });
    expect(statusAlpha).toBe(1);

    const selectedTab = page.getByRole("tab", { name: /README\.md/ });
    await expect(selectedTab).toHaveAttribute("aria-selected", "true");
    const tabBounds = await selectedTab.boundingBox();
    const pillBounds = await selectedTab.locator(".document-tab-visual").boundingBox();
    expect(tabBounds).not.toBeNull();
    expect(pillBounds).not.toBeNull();
    expect(tabBounds!.height - pillBounds!.height).toBeGreaterThanOrEqual(6);
    const selectedTabSurface = await selectedTab.evaluate((tab) => {
      const wrapper = tab.closest(".document-tab-wrap")!;
      const style = getComputedStyle(wrapper);
      return {
        background: style.backgroundColor,
        bottomLeftRadius: style.borderBottomLeftRadius,
        bottomRightRadius: style.borderBottomRightRadius,
        boxShadow: style.boxShadow,
        visualBackground: getComputedStyle(tab.querySelector(".document-tab-visual")!).backgroundColor,
      };
    });
    expect(selectedTabSurface.background).not.toBe(layers.documentToolbar.background);
    expect(selectedTabSurface.boxShadow).toContain("inset");
    expect(selectedTabSurface.bottomLeftRadius).toBe("0px");
    expect(selectedTabSurface.bottomRightRadius).toBe("0px");
    expect(selectedTabSurface.visualBackground).toBe("rgba(0, 0, 0, 0)");

    await mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: resolve(screenshots, "desktop-1024x900-v005.png"),
      fullPage: false,
      animations: "disabled",
    });
  });

  test("800px workspace keeps app actions reachable without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await openSampleDocument(page);
    await waitForScreenshotContent(page);

    const actionLocators = [
      page.getByRole("button", { name: "快速打开" }),
      page.getByTestId("view-menu-trigger"),
      page.getByTestId("open-appearance-settings"),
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

    const docToolbar = await page.locator(".doc-toolbar").boundingBox();
    const saveButton = await page.getByTestId("save").boundingBox();
    expect(docToolbar).not.toBeNull();
    expect(saveButton).not.toBeNull();
    expect(docToolbar!.x + docToolbar!.width - (saveButton!.x + saveButton!.width)).toBeLessThanOrEqual(12);

    await mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: resolve(screenshots, "compact-800x900-v005.png"),
      fullPage: false,
      animations: "disabled",
    });
  });

  test("dark theme keeps the chrome hierarchy while the document canvas stays quiet", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme: "dark" }));
    });
    await page.setViewportSize({ width: 1024, height: 900 });
    await openSampleDocument(page);
    await waitForScreenshotContent(page);
    await expect(page.locator("html")).toHaveClass(/theme-dark/);

    const colors = await page.evaluate(() => {
      const background = (selector: string) => {
        const element = document.querySelector(selector);
        if (!element) throw new Error(`Missing visual layer: ${selector}`);
        return getComputedStyle(element).backgroundColor;
      };
      return {
        shell: background(".app-header"),
        sidebar: background(".sidebar"),
        panel: background(".document-panel"),
        panelHeader: background(".document-panel-header"),
        canvas: background(".preview"),
        paper: background(".markdown-body"),
        shellAlpha: (() => {
          const channels = getComputedStyle(document.querySelector(".app-header")!).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
          return channels.length === 4 ? channels[3] : 1;
        })(),
        backdropFilter: getComputedStyle(document.querySelector(".app-header")!).backdropFilter,
        statusbarAlpha: (() => {
          const channels = getComputedStyle(document.querySelector(".statusbar")!).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
          return channels.length === 4 ? channels[3] : 1;
        })(),
      };
    });
    expect(colors.shell).not.toBe(colors.sidebar);
    expect(colors.sidebar).not.toBe(colors.panel);
    expect(colors.panelHeader).not.toBe(colors.canvas);
    expect(colors.panel).toBe(colors.canvas);
    expect(colors.paper).toBe("rgba(0, 0, 0, 0)");
    expect(colors.shellAlpha).toBe(1);
    expect(colors.backdropFilter).toBe("none");
    expect(colors.statusbarAlpha).toBe(1);

    const primaryColors = await page.getByRole("button", { name: "添加文件夹" }).evaluate((button) => {
      // Composite translucent state layers over their actual parents before checking AA.
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, 1, 1);
      const chain: Element[] = [];
      for (let parent: Element | null = button; parent; parent = parent.parentElement) chain.push(parent);
      for (const element of chain.reverse()) {
        context.fillStyle = getComputedStyle(element).backgroundColor;
        context.fillRect(0, 0, 1, 1);
      }
      const background = `rgb(${[...context.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`;
      context.fillStyle = getComputedStyle(button).color;
      context.fillRect(0, 0, 1, 1);
      const foreground = `rgb(${[...context.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`;
      return { foreground, background };
    });
    expect(contrastRatio(primaryColors.foreground, primaryColors.background)).toBeGreaterThanOrEqual(4.5);

    const selectedTab = page.getByRole("tab", { name: /README\.md/ });
    await expect(selectedTab).toHaveAttribute("aria-selected", "true");
    const selectedSurface = await selectedTab.evaluate(tab => {
      const wrapper = tab.closest(".document-tab-wrap")!;
      const style = getComputedStyle(wrapper);
      return { background: style.backgroundColor, boxShadow: style.boxShadow };
    });
    expect(selectedSurface.background).not.toBe(await page.locator(".doc-toolbar").evaluate(element => getComputedStyle(element).backgroundColor));
    expect(selectedSurface.boxShadow).toContain("inset");

    await mkdir(screenshots, { recursive: true });
    await page.screenshot({
      path: resolve(screenshots, "desktop-dark-1024x900-v005.png"),
      fullPage: false,
      animations: "disabled",
    });
  });

  test("reduced motion removes travel while selected and expanded states remain visible", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSampleDocument(page);

    const motion = await page.getByRole("tab", { name: /README\.md/ }).evaluate((tab) => ({
      tabTransition: getComputedStyle(tab).transitionDuration,
      pillTransition: getComputedStyle(tab.querySelector(".document-tab-visual")!).transitionDuration,
      wrapperTransition: getComputedStyle(tab.closest(".document-tab-wrap")!).transitionDuration,
      selectedBackground: getComputedStyle(tab.closest(".document-tab-wrap")!).backgroundColor,
      selectedBoxShadow: getComputedStyle(tab.closest(".document-tab-wrap")!).boxShadow,
      toolbarBackground: getComputedStyle(document.querySelector(".doc-toolbar")!).backgroundColor,
    }));
    expect(maxTransitionSeconds(motion.tabTransition)).toBeLessThanOrEqual(0.001);
    expect(maxTransitionSeconds(motion.pillTransition)).toBeLessThanOrEqual(0.001);
    expect(maxTransitionSeconds(motion.wrapperTransition)).toBeLessThanOrEqual(0.001);
    expect(motion.selectedBackground).not.toBe("rgba(0, 0, 0, 0)");
    expect(motion.selectedBackground).not.toBe(motion.toolbarBackground);
    expect(motion.selectedBoxShadow).toContain("inset");

    await page.getByTestId("open-appearance-settings").click();
    const settings = page.getByTestId("settings-popover");
    await expect(settings).toBeVisible();
    expect(await settings.evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
    await expect(page.getByTestId("theme-system")).toHaveAttribute("aria-pressed", "true");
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
