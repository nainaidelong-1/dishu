import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * 面板尺寸拖拽端到端（R-39）。
 *
 * 与分屏分隔条（R-36）同样的理由：jsdom 量不到真实布局、也没有指针捕获，
 * 真实的拖拽与持久化只能在浏览器里验证。
 */

async function openWorkspace(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  // 示例 README 带标题 → 大纲面板会出现
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
  await expect(page.getByTestId("outline-resize")).toBeVisible();
}

function widthOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().width);
}

function heightOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().height);
}

test("未打开工作区时文档区仍占据主区域（R-39）", async ({ page }) => {
  await page.goto("/");

  const document = page.locator(".document");
  await expect(document).toBeVisible();
  expect(await widthOf(document), "隐藏手柄时文档区不应落入手柄列").toBeGreaterThan(500);
  await expect(page.getByTestId("sidebar-resize")).toHaveCount(0);
});

/** 把手柄从当前位置拖到目标偏移 */
async function dragHandle(page: Page, testId: string, delta: { x?: number; y?: number }): Promise<void> {
  const box = await page.getByTestId(testId).boundingBox();
  if (box === null) throw new Error(`${testId} 不可见`);
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + (delta.x ?? 0), startY + (delta.y ?? 0), { steps: 12 });
  await page.mouse.up();
}

test("拖拽侧栏手柄改变工作区面板宽度（R-39）", async ({ page }) => {
  await openWorkspace(page);

  const sidebar = page.locator(".sidebar");
  const before = await widthOf(sidebar);

  await dragHandle(page, "sidebar-resize", { x: 120 });

  const after = await widthOf(sidebar);
  expect(after, "向右拖动后侧栏应变宽").toBeGreaterThan(before + 80);
  // 文档区相应变窄
  const docArea = await widthOf(page.locator(".app-body > .doc-area, .app-body > *:last-child"));
  expect(docArea).toBeGreaterThan(0);
});

test("双击侧栏手柄复位默认宽度（R-39）", async ({ page }) => {
  await openWorkspace(page);

  const sidebar = page.locator(".sidebar");
  const even = await widthOf(sidebar);

  await dragHandle(page, "sidebar-resize", { x: 140 });
  expect(await widthOf(sidebar)).toBeGreaterThan(even + 100);

  await page.getByTestId("sidebar-resize").dblclick();
  expect(Math.abs((await widthOf(sidebar)) - even)).toBeLessThan(6);
});

test("侧栏宽度在刷新后保持（R-39）", async ({ page }) => {
  await openWorkspace(page);

  await dragHandle(page, "sidebar-resize", { x: 100 });
  const dragged = await widthOf(page.locator(".sidebar"));

  await page.reload();
  await openWorkspace(page);

  const restored = await widthOf(page.locator(".sidebar"));
  expect(Math.abs(restored - dragged), "刷新后宽度应当保持").toBeLessThan(6);
});

test("拖拽大纲手柄改变大纲面板高度（R-39）", async ({ page }) => {
  await openWorkspace(page);

  const outline = page.locator(".outline-pane");
  const before = await heightOf(outline);

  // 往上拖 → 变高
  await dragHandle(page, "outline-resize", { y: -80 });

  const after = await heightOf(outline);
  expect(after, "向上拖动后大纲应变高").toBeGreaterThan(before + 50);
});

test("大纲高度在刷新后保持（R-39）", async ({ page }) => {
  await openWorkspace(page);

  await dragHandle(page, "outline-resize", { y: -70 });
  const dragged = await heightOf(page.locator(".outline-pane"));

  await page.reload();
  await openWorkspace(page);

  const restored = await heightOf(page.locator(".outline-pane"));
  expect(Math.abs(restored - dragged), "刷新后大纲高度应当保持").toBeLessThan(6);
});

test("侧栏手柄可以用方向键微调（R-39）", async ({ page }) => {
  await openWorkspace(page);

  const sidebar = page.locator(".sidebar");
  const before = await widthOf(sidebar);

  await page.getByTestId("sidebar-resize").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  expect((await widthOf(sidebar)) - before).toBeGreaterThanOrEqual(14);
});

test("侧栏有最小宽度，拖过头也会被夹住（R-39）", async ({ page }) => {
  await openWorkspace(page);

  await dragHandle(page, "sidebar-resize", { x: -400 });

  const width = await widthOf(page.locator(".sidebar"));
  expect(width, "不能被拖到 180px 以下").toBeGreaterThanOrEqual(178);
});

test("侧栏手柄在可访问性上是分隔条（R-39）", async ({ page }) => {
  await openWorkspace(page);

  const handle = page.getByTestId("sidebar-resize");
  await expect(handle).toHaveAttribute("role", "separator");
  await expect(handle).toHaveAttribute("aria-orientation", "vertical");

  const outline = page.getByTestId("outline-resize");
  await expect(outline).toHaveAttribute("role", "separator");
  await expect(outline).toHaveAttribute("aria-orientation", "horizontal");
});
