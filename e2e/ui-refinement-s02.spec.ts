import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

const evidenceDir = resolve(process.cwd(), ".agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after");
const artifactDir = resolve(process.cwd(), "output/playwright/s02");
const fixture = String.raw`# 清晰的阅读工作台

把注意力留给文档。文件、标签和工具各有清楚的位置，操作时及时显示反馈。

## 阅读与思考

在源码、分屏与预览之间切换，保留同一份文档的内容和编辑状态。

> 一个安静的界面，也应该让每个操作容易发现。

## 柔性资源模型

$$
P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
$$

| 研究维度 | 关注的问题 | 当前进展 |
| --- | --- | --- |
| 空间协同 | 区域迁移与电价 | 已建立框架 |
| 时间协同 | 延迟约束与调度 | 正在分析 |

## 模型记录

~~~python
flexible_power = idc_power - static_power
schedule.optimize(flexible_power)
~~~

## 延伸阅读

${"在同一个工作台中对照材料、编辑笔记与查看公式。页面宽度随窗口调整，工具栏保持紧凑。\n\n".repeat(18)}`;
const fixtureSha256 = createHash("sha256").update(fixture).digest("hex");
const expectedFixtureSha256 = "c7813204c3c9074a6765ea5e1ebec706da16d06930c98301bc23fc14a0a8b1e2";
const themes = ["light", "dark", "white", "warm"] as const;
type Theme = (typeof themes)[number];

function ratio(foreground: number[], background: number[]) {
  const luminance = (color: number[]) => {
    const channels = color.slice(0, 3).map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const first = luminance(foreground), second = luminance(background);
  return Math.round(((Math.max(first, second) + .05) / (Math.min(first, second) + .05)) * 100) / 100;
}

async function openFixture(page: Page, theme: Theme) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(value => {
    localStorage.clear();
    localStorage.setItem("mdreader.settings.v1", JSON.stringify({ theme: value }));
  }, theme);
  await page.goto("/");
  await expect(page.locator(".app")).toBeVisible();
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  const panel = page.getByTestId("document-panel-primary");
  await panel.getByTestId("view-mode-select").selectOption("source");
  await panel.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(fixture);
  await panel.getByTestId("view-mode-select").selectOption("preview");
  await expect(panel.locator(".markdown-body h1")).toHaveText("清晰的阅读工作台");
  await expect(panel.locator(".katex")).toBeVisible();
  await expect(page.locator(".tree-item.is-current")).toContainText("README.md");
  await expect(page.locator(".outline-item").first()).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await page.mouse.move(1438, 998);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function textContrast(locator: Locator) {
  return locator.evaluate(element => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 1, 1);
    const chain: Element[] = [];
    for (let parent: Element | null = element; parent; parent = parent.parentElement) chain.push(parent);
    for (const ancestor of chain.reverse()) {
      context.fillStyle = getComputedStyle(ancestor).backgroundColor;
      context.fillRect(0, 0, 1, 1);
    }
    const background = [...context.getImageData(0, 0, 1, 1).data];
    context.fillStyle = getComputedStyle(element).color;
    context.fillRect(0, 0, 1, 1);
    const foreground = [...context.getImageData(0, 0, 1, 1).data];
    const contrast = (a: number[], b: number[]) => {
      const luminance = (color: number[]) => {
        const channels = color.slice(0, 3).map(value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
      };
      const first = luminance(a), second = luminance(b);
      return Math.round(((Math.max(first, second) + .05) / (Math.min(first, second) + .05)) * 100) / 100;
    };
    return {
      ratio: contrast(foreground, background),
      foreground: `rgba(${foreground[0]}, ${foreground[1]}, ${foreground[2]}, ${(foreground[3] / 255).toFixed(3)})`,
      background: `rgba(${background[0]}, ${background[1]}, ${background[2]}, ${(background[3] / 255).toFixed(3)})`,
      text: (element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 100),
    };
  });
}

async function addContrastSample(samples: Array<Record<string, unknown>>, name: string, locator: Locator, state: string) {
  await expect(locator).toBeVisible();
  const colors = await textContrast(locator);
  samples.push({ target: name, state, selector: await locator.evaluate(element => element.tagName.toLowerCase() + (element.className ? `.${String(element.className).trim().replace(/\s+/g, ".")}` : "")), ...colors });
  expect(colors.ratio, `${name} in ${state}: ${colors.foreground} on ${colors.background}`).toBeGreaterThanOrEqual(4.5);
}

async function captureWorkspace(page: Page, theme: Theme) {
  await mkdir(evidenceDir, { recursive: true });
  const path = resolve(evidenceDir, `workspace-${theme}.png`);
  await page.screenshot({ path, animations: "disabled" });
  const bytes = await readFile(path);
  const sourceFiles = ["src/reading-studio.css", "src/reading-library.css", "e2e/ui-refinement-s02.spec.ts"];
  const sourceFileHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async file => [
    file, createHash("sha256").update(await readFile(resolve(process.cwd(), file))).digest("hex"),
  ])));
  const metadata = {
    case: `workspace-${theme}`, theme, state: "loaded README fixture / preview",
    sourceBaseRevision: process.env.S02_BASE_REVISION ?? "UNRECORDED",
    sourceTree: "S02 working tree",
    sourceFileHashes,
    fixtureSha256, viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1,
    browserVersion: page.context().browser()?.version() ?? "unknown",
    imagePath: path, imageSha256: createHash("sha256").update(bytes).digest("hex"),
  };
  await mkdir(resolve(artifactDir, "manifest"), { recursive: true });
  await writeFile(resolve(artifactDir, "manifest", `${metadata.case}.json`), JSON.stringify(metadata, null, 2), "utf8");
  return metadata;
}

async function inspectIndicator(locator: Locator, ownerSelector?: string) {
  return locator.evaluate((element, selector) => {
    const owner = selector ? element.closest(selector) as HTMLElement | null : element as HTMLElement;
    if (!owner) throw new Error(`focus-indicator owner not found: ${selector}`);
    const style = getComputedStyle(owner);
    const rect = owner.getBoundingClientRect();
    const width = Number.parseFloat(style.outlineWidth) || 0;
    const offset = Number.parseFloat(style.outlineOffset) || 0;
    const expansion = offset >= 0 ? width + offset : 0;
    const ring = { left: rect.left - expansion, top: rect.top - expansion, right: rect.right + expansion, bottom: rect.bottom + expansion };
    const clipping: Array<{ ancestor: string; sides: string[] }> = [];
    for (let parent = owner.parentElement; parent; parent = parent.parentElement) {
      const parentStyle = getComputedStyle(parent);
      const clipX = [parentStyle.overflow, parentStyle.overflowX].some(value => ["hidden", "clip", "auto", "scroll"].includes(value));
      const clipY = [parentStyle.overflow, parentStyle.overflowY].some(value => ["hidden", "clip", "auto", "scroll"].includes(value));
      if (!clipX && !clipY) continue;
      const left = parent.getBoundingClientRect().left + parent.clientLeft;
      const top = parent.getBoundingClientRect().top + parent.clientTop;
      const right = left + parent.clientWidth;
      const bottom = top + parent.clientHeight;
      const sides: string[] = [];
      if (clipX && ring.left < left) sides.push("left");
      if (clipX && ring.right > right) sides.push("right");
      if (clipY && ring.top < top) sides.push("top");
      if (clipY && ring.bottom > bottom) sides.push("bottom");
      if (sides.length) clipping.push({ ancestor: parent.tagName.toLowerCase() + (parent.className ? `.${String(parent.className).trim().replace(/\s+/g, ".")}` : ""), sides });
    }
    const rgbaOnSurface = (node: HTMLElement | null, color: string) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, 1, 1);
      const chain: Element[] = [];
      for (let parent: Element | null = node; parent; parent = parent.parentElement) chain.push(parent);
      for (const ancestor of chain.reverse()) {
        context.fillStyle = getComputedStyle(ancestor).backgroundColor;
        context.fillRect(0, 0, 1, 1);
      }
      const surface = [...context.getImageData(0, 0, 1, 1).data];
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const foreground = [...context.getImageData(0, 0, 1, 1).data];
      const luminance = (values: number[]) => {
        const channels = values.slice(0, 3).map(value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
      };
      const first = luminance(foreground), second = luminance(surface);
      return { surface, renderedRing: foreground, contrast: Math.round(((Math.max(first, second) + .05) / (Math.min(first, second) + .05)) * 100) / 100 };
    };
    const outline = style.outlineStyle !== "none" && width > 0;
    const colors = outline ? {
      owner: rgbaOnSurface(owner, style.outlineColor),
      outside: rgbaOnSurface(owner.parentElement, style.outlineColor),
    } : null;
    return {
      active: element === document.activeElement,
      focusVisible: element.matches(":focus-visible"),
      ariaCurrent: element.getAttribute("aria-current"),
      outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor,
      outlineOffset: style.outlineOffset, boxShadow: style.boxShadow,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, ringRect: ring,
      clipping, adjacentContrast: colors,
    };
  }, ownerSelector);
}

async function focusByKeyboard(page: Page, locator: Locator) {
  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width - 2, viewport.height - 2);
  await locator.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(locator).toBeFocused();
}

async function assertFocusIndicator(locator: Locator, name: string, ownerSelector?: string) {
  const result = await inspectIndicator(locator, ownerSelector);
  expect(result.active, `${name} remains the intended active element`).toBe(true);
  expect(result.focusVisible, `${name} is keyboard-visible`).toBe(true);
  expect(result.outlineStyle, `${name} has an outline`).not.toBe("none");
  expect(Number.parseFloat(result.outlineWidth), `${name} outline thickness`).toBeGreaterThanOrEqual(2);
  expect(result.clipping, `${name} focus ring remains inside overflow clips`).toEqual([]);
  expect(result.adjacentContrast!.owner.contrast, `${name} contrast against owner surface`).toBeGreaterThanOrEqual(3);
  expect(result.adjacentContrast!.outside.contrast, `${name} contrast against outside surface`).toBeGreaterThanOrEqual(3);
  return result;
}

for (const theme of themes) {
  test(`${theme} M2 text targets meet 4.5:1 and capture the matched workspace`, async ({ page }) => {
    expect(fixtureSha256).toBe(expectedFixtureSha256);
    await openFixture(page, theme);
    const image = await captureWorkspace(page, theme);
    const samples: Array<Record<string, unknown>> = [];
    const sample = async (name: string, selector: string, state: string) => addContrastSample(samples, name, page.locator(selector).first(), state);

    for (const [name, selector] of [
      ["sidebar workspace heading", ".workspace-group-name"],
      ["sidebar section label", ".workspace-group-toggle"],
      ["sidebar section count", ".sidebar-section-count"],
      ["current file row label", ".tree-item.is-current"],
      ["normal outline label", ".outline-item:not([aria-current])"],
      ["current outline label", '.outline-item[aria-current="location"]'],
      ["preview paragraph", ".markdown-body p"],
      ["preview heading", ".markdown-body h1"],
    ] as const) await sample(name, selector, "normal");

    await page.getByTestId("tree-item-docs").click();
    const normalFile = page.locator('.tree-item[data-testid^="tree-item-"]:not(.is-current):not([aria-expanded])').first();
    await sample("normal file row label", '.tree-item[data-testid^="tree-item-"]:not(.is-current):not([aria-expanded])', "normal");
    await normalFile.hover();
    await sample("normal file row label", '.tree-item[data-testid^="tree-item-"]:not(.is-current):not([aria-expanded])', "hovered");
    await page.getByTestId("tree-item-README.md").hover();
    await sample("current file row label", ".tree-item.is-current", "selected+hovered");
    await page.locator('.outline-item[aria-current="location"]').hover();
    await sample("current outline label", '.outline-item[aria-current="location"]', "selected+hovered");
    await page.mouse.move(1438, 998);

    await page.getByTestId("command-trigger").click();
    const selectedName = page.locator('.quick-results button[aria-current="true"] .quick-file-name');
    const selectedPath = page.locator('.quick-results button[aria-current="true"] .quick-file-location');
    const normalName = page.locator('.quick-results button:not([aria-current]) .quick-file-name');
    const normalPath = page.locator('.quick-results button:not([aria-current]) .quick-file-location');
    await sample("quick-open selected filename", '.quick-results button[aria-current="true"] .quick-file-name', "selected");
    await sample("quick-open selected path", '.quick-results button[aria-current="true"] .quick-file-location', "selected");
    await sample("quick-open unselected filename", '.quick-results button:not([aria-current]) .quick-file-name', "normal");
    await sample("quick-open unselected path", '.quick-results button:not([aria-current]) .quick-file-location', "normal");
    await page.keyboard.press("Escape");

    await page.getByTestId("open-appearance-settings").click();
    await sample("settings appearance label", '.settings-section[aria-label="界面风格"] .settings-label', "normal");
    await sample("settings active theme text", ".theme-choice.is-active .theme-choice-label", "selected");
    await page.getByTestId("settings-category-reading").click();
    await sample("settings changed control output", ".settings-section:not([hidden]) .settings-label output", "normal");
    await page.getByTestId("settings-done").click();

    await page.getByTestId("add-bookmark").click();
    await expect(page.locator(".bookmarks-panel")).toBeVisible();
    for (const [name, selector] of [
      ["bookmark document heading", ".bookmark-document-heading strong"],
      ["bookmark jump label", ".bookmark-jump > span"],
      ["bookmark location metadata", ".bookmark-document-location > span"],
      ["bookmark jump metadata", ".bookmark-jump > small"],
    ] as const) await sample(name, selector, "normal");
    expect(samples).toHaveLength(23);
    console.log(`S02_M2_TEXT ${JSON.stringify({ theme, fixtureSha256, samples, screenshot: image })}`);
  });

  test(`${theme} focus rings stay visible and contained; hover, press and reduced motion preserve geometry`, async ({ page }) => {
    await openFixture(page, theme);
    const focusRecords: Array<Record<string, unknown>> = [];
    const focus = async (name: string, locator: Locator, ownerSelector?: string) => {
      await focusByKeyboard(page, locator);
      const result = await assertFocusIndicator(locator, name, ownerSelector);
      focusRecords.push({ name, ...result });
    };

    await focus("header command trigger", page.getByTestId("command-trigger"));
    await focus("header settings utility", page.getByTestId("open-appearance-settings"));
    await focus("current file row", page.getByTestId("tree-item-README.md"));
    await focus("outline jump", page.locator(".outline-item").first());
    await focus("formatting button", page.getByTestId("format-bold"));
    await focus("view selector", page.getByTestId("view-mode-select"), ".doc-view-switch");

    await page.getByTestId("open-appearance-settings").click();
    await focus("settings theme control", page.getByTestId(`theme-${theme}`));
    await page.getByTestId("open-appearance-settings").click();

    await page.getByTestId("add-bookmark").click();
    await expect(page.locator(".bookmarks-panel")).toBeVisible();
    await focus("bookmark jump", page.locator(".bookmark-jump").first());

    await page.getByTestId("command-trigger").click();
    const input = page.getByRole("textbox", { name: "搜索文件名" });
    await input.focus();
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    const inputRecord = await assertFocusIndicator(input, "quick-open input");
    focusRecords.push({ name: "quick-open input", ...inputRecord });
    await page.keyboard.press("ArrowDown");
    const selected = page.locator('.quick-results button[aria-current="true"]');
    await expect(selected).toHaveCount(1);
    await expect(input).toBeFocused();
    const selectedRecord = await inspectIndicator(selected);
    expect(selectedRecord.ariaCurrent).toBe("true");
    expect(selectedRecord.active, "quick-open keeps DOM focus on its input").toBe(false);
    expect(selectedRecord.focusVisible, "keyboard selection is not DOM focus").toBe(false);
    expect(selectedRecord.outlineStyle).not.toBe("none");
    expect(Number.parseFloat(selectedRecord.outlineWidth)).toBeGreaterThanOrEqual(2);
    expect(selectedRecord.clipping).toEqual([]);
    expect(selectedRecord.adjacentContrast!.owner.contrast).toBeGreaterThanOrEqual(3);
    expect(selectedRecord.adjacentContrast!.outside.contrast).toBeGreaterThanOrEqual(3);
    focusRecords.push({ name: "quick-open selected row (aria-current; input owns DOM focus)", ...selectedRecord });

    await page.keyboard.press("Escape");
    await expect(page.locator(".quick-backdrop")).toHaveCount(0);

    const selectedDims = await page.getByTestId("tree-item-README.md").evaluate(element => ({ width: (element as HTMLElement).offsetWidth, height: (element as HTMLElement).offsetHeight }));
    const selectedBefore = await page.getByTestId("tree-item-README.md").evaluate(element => getComputedStyle(element).backgroundColor);
    await page.getByTestId("tree-item-README.md").hover();
    const hovered = await page.getByTestId("tree-item-README.md").evaluate(element => ({
      width: (element as HTMLElement).offsetWidth, height: (element as HTMLElement).offsetHeight,
      background: getComputedStyle(element).backgroundColor, transform: getComputedStyle(element).transform,
    }));
    expect(hovered.width).toBe(selectedDims.width);
    expect(hovered.height).toBe(selectedDims.height);
    expect(hovered.background).not.toBe(selectedBefore);
    expect(hovered.transform).toBe("none");

    const pressTarget = page.getByTestId("tree-item-README.md");
    const beforePress = await pressTarget.evaluate(element => ({ width: (element as HTMLElement).offsetWidth, height: (element as HTMLElement).offsetHeight }));
    const box = (await pressTarget.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const pressed = await pressTarget.evaluate(element => ({ width: (element as HTMLElement).offsetWidth, height: (element as HTMLElement).offsetHeight, background: getComputedStyle(element).backgroundColor }));
    expect(pressed.width).toBe(beforePress.width);
    expect(pressed.height).toBe(beforePress.height);
    expect(pressed.background).not.toBe(selectedBefore);
    await page.mouse.up();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await pressTarget.hover();
    const reduced = await pressTarget.evaluate(element => ({
      transitionDuration: getComputedStyle(element).transitionDuration,
      transform: getComputedStyle(element).transform,
      background: getComputedStyle(element).backgroundColor,
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
    }));
    expect(reduced.transitionDuration.split(",").every(value => Number.parseFloat(value) === 0)).toBe(true);
    expect(reduced.transform).toBe("none");
    expect(reduced.width).toBe(beforePress.width);
    expect(reduced.height).toBe(beforePress.height);
    expect(reduced.background).not.toBe(selectedBefore);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    await expect(page.locator(".markdown-body h1")).toHaveText("清晰的阅读工作台");
    console.log(`S02_FOCUS_GEOMETRY ${JSON.stringify({ theme, focusRecords, hover: hovered, press: pressed, reducedMotion: reduced })}`);
  });
}
