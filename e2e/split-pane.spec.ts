import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * 分屏分隔条端到端（R-36）。
 *
 * 单元测试只能验证几何换算与键盘行为——**真实的指针捕获、布局重排、持久化**
 * 必须在真实浏览器里跑：jsdom 既量不到宽度，也没有指针捕获。
 */

async function openReadme(page: Page): Promise<void> {
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
  await expect(page.getByTestId("split-handle")).toBeVisible();
}

function widthOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().width);
}

/** 把分隔条从当前位置横向拖动 delta 像素 */
async function dragHandle(page: Page, delta: number): Promise<void> {
  const box = await page.getByTestId("split-handle").boundingBox();
  if (box === null) throw new Error("分隔条不可见");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + delta, y, { steps: 12 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await openReadme(page);
});

test("拖拽分隔条改变两侧宽度（R-36）", async ({ page }) => {
  const editor = page.getByTestId("editor");
  const preview = page.getByTestId("preview");
  const before = { editor: await widthOf(editor), preview: await widthOf(preview) };

  await dragHandle(page, 200);

  const after = { editor: await widthOf(editor), preview: await widthOf(preview) };
  expect(after.editor, "向右拖动后源码侧应变宽").toBeGreaterThan(before.editor + 120);
  expect(after.preview, "预览侧应相应变窄").toBeLessThan(before.preview - 120);
});

test("双击分隔条复位均分（R-36）", async ({ page }) => {
  const editor = page.getByTestId("editor");
  const even = await widthOf(editor);

  await dragHandle(page, 180);
  expect(await widthOf(editor)).toBeGreaterThan(even + 100);

  await page.getByTestId("split-handle").dblclick();
  expect(Math.abs((await widthOf(editor)) - even), "双击后回到均分").toBeLessThan(12);
});

test("键盘方向键可调比例（R-36）", async ({ page }) => {
  const editor = page.getByTestId("editor");
  const bodyWidth = await widthOf(page.getByTestId("doc-body"));
  const before = await widthOf(editor);

  await page.getByTestId("split-handle").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  const delta = (await widthOf(editor)) - before;
  // 两次 2% 步进 ≈ 4% 容器宽
  expect(delta).toBeGreaterThan(bodyWidth * 0.02);
  expect(delta).toBeLessThan(bodyWidth * 0.06);
});

test("拖动比例在刷新后仍然保持（R-36）", async ({ page }) => {
  await dragHandle(page, 160);
  const dragged = await widthOf(page.getByTestId("editor"));

  await page.reload();
  await openReadme(page);

  const restored = await widthOf(page.getByTestId("editor"));
  expect(Math.abs(restored - dragged), "刷新后比例应当保持").toBeLessThan(12);
});

test("源码/预览单栏模式下没有分隔条（R-36）", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("source");
  await expect(page.getByTestId("split-handle")).toHaveCount(0);

  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.getByTestId("split-handle")).toHaveCount(0);

  await page.getByTestId("view-mode-select").selectOption("split");
  await expect(page.getByTestId("split-handle")).toBeVisible();
});
