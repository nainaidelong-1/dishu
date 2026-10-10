import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const artifacts = resolve(process.cwd(), "output/playwright/code-copy");
const code = "新能源与算力需求时空错配\n    ↓\nbits-watts 异质资源映射\n    ↓\n电力网—算力网双域数字孪生\n\n  保留缩进与空行\n";
const markdown = `# 代码复制反馈\n\n这段正文仍可双击编辑。\n\n\`\`\`text\n${code}\`\`\`\n\n\`\`\`js\nconst second = 2;\n\`\`\`\n`;

async function openCode(page: Page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(markdown);
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.locator(".code-copy-button")).toHaveCount(2);
}

async function capture(page: Page, name: string) {
  await mkdir(artifacts, { recursive: true });
  await page.screenshot({ path: resolve(artifacts, name), animations: "disabled" });
}

test("a successful copy writes actual clipboard text and shows stable local confirmation", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openCode(page);
  await page.bringToFront();
  const buttons = page.locator(".code-copy-button");
  const before = (await buttons.first().boundingBox())!;
  await buttons.first().click();
  await expect(buttons.first()).toHaveText("已复制");
  await expect(buttons.first().locator('[data-icon="check"]')).toBeVisible();
  const successColor = await page.evaluate(() => {
    const sample = document.createElement("span");
    sample.style.color = "var(--success)";
    document.body.appendChild(sample);
    const color = getComputedStyle(sample).color;
    sample.remove();
    return color;
  });
  await expect(buttons.first()).toHaveCSS("color", successColor);
  // Windows clipboard storage normalizes line endings to CRLF.
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replace(/\r\n/g, "\n")).toBe(code);
  await expect(buttons.nth(1)).toHaveText("复制代码");
  await expect(page.getByTestId("status-message")).toHaveText("代码已复制");
  const after = (await buttons.first().boundingBox())!;
  expect(Math.abs(before.width - after.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.height - after.height)).toBeLessThanOrEqual(1);
  await expect(page.locator("pre code").first()).toHaveText(code);
  await expect(page.locator("pre code").first()).not.toContainText("已复制");
  await capture(page, "copied.png");
  await expect(buttons.first()).toHaveText("复制代码", { timeout: 5000 });
  await buttons.nth(1).click();
  await expect(buttons.nth(1)).toHaveText("已复制");
  const secondCopy = await page.evaluate(() => navigator.clipboard.readText());
  expect(secondCopy.replace(/\r\n/g, "\n")).toBe("const second = 2;\n");
});

test("a pending write has immediate feedback and cannot send duplicate requests", async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as { taskCopyCount: number; taskCopyResolve(): void };
    state.taskCopyCount = 0;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => {
      state.taskCopyCount++;
      return new Promise<void>(done => { state.taskCopyResolve = done; });
    } } });
  });
  await openCode(page);
  const button = page.locator(".code-copy-button").first();
  await button.click();
  await expect(button).toHaveText("复制中…");
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  expect(await page.evaluate(() => (window as unknown as { taskCopyCount: number }).taskCopyCount)).toBe(1);
  await page.evaluate(() => (window as unknown as { taskCopyResolve(): void }).taskCopyResolve());
  await expect(button).toHaveText("已复制");
  await expect(button).toBeEnabled();
});

test("copy failure shows its cause beside the button and a successful retry clears it", async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => {
      attempts++;
      return attempts === 1 ? Promise.reject(new DOMException("Denied", "NotAllowedError")) : Promise.resolve();
    } } });
  });
  await openCode(page);
  const button = page.locator(".code-copy-button").first();
  await button.click();
  await expect(button).toHaveText("重试复制");
  const failure = page.locator(".code-copy-feedback.is-error");
  await expect(failure).toBeVisible();
  await expect(failure).toContainText("剪贴板访问被拒绝");
  await expect(failure).toContainText("Ctrl+C");
  await expect(page.getByTestId("status-message")).toContainText("复制失败");
  await capture(page, "copy-failed.png");
  await button.click();
  await expect(button).toHaveText("已复制");
  await expect(page.locator(".code-copy-feedback.is-error")).toHaveCount(0);
});

test("an unavailable clipboard cannot produce a success confirmation", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });
  await openCode(page);
  await page.locator(".code-copy-button").first().click();
  await expect(page.getByRole("button", { name: "重试复制" })).toBeEnabled();
  await expect(page.locator(".code-copy-feedback.is-error")).toContainText("当前无法访问剪贴板");
  await expect(page.getByRole("button", { name: "已复制", exact: true })).toHaveCount(0);
});

test("preview has no permanent editing tip and still supports double-click editing", async ({ page }) => {
  await openCode(page);
  await expect(page.locator(".preview-edit-tip")).toHaveCount(0);
  await expect(page.getByText("双击区块可编辑 Markdown 源码", { exact: true })).toHaveCount(0);
  await page.locator('.markdown-body p[data-editable="true"]').first().dblclick();
  const editor = page.getByTestId("preview-source-editor");
  await expect(editor).toBeVisible();
  await editor.fill("常驻提示移除后仍可修改正文。");
  await editor.press("Control+Enter");
  await expect(page.locator(".markdown-body")).toContainText("常驻提示移除后仍可修改正文。");
});

test("retired full-width preferences migrate to adaptive mode with only two available choices", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("mdreader.settings.v1", JSON.stringify({ readingWidthMode: "full", readingZoom: 125, theme: "warm" }));
  });
  await page.goto("/");
  await page.getByTestId("open-reading-settings").click();
  await expect(page.getByTestId("reading-width-full")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "页面宽度" }).getByRole("button")).toHaveCount(2);
  await expect(page.getByTestId("reading-width-auto")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("reading-measure")).toBeDisabled();
  await expect(page.getByTestId("reading-zoom-value")).toHaveText("125%");
  await expect(page.getByTestId("theme-warm")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("reading-width-fixed").click();
  await page.getByTestId("settings-save").click();
  await page.getByTestId("reading-width-auto").click();
  await page.getByTestId("settings-save").click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mdreader.settings.v1")!));
  expect(saved).toMatchObject({ readingWidthMode: "auto", readingZoom: 125, theme: "warm" });
  await capture(page, "settings-two-width-modes.png");
});
