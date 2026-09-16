import { expect, test } from "@playwright/test";

/**
 * 工作区图片端到端（R-18）。
 *
 * 浏览器预览模式下资源是内联 data URL（内存替身），但**解析链路与 Tauri 形态完全一致**：
 * 都是「当前文件所在目录 + 相对路径 → resolveAssetUrl → 写进 img 的 src」。
 * Tauri 侧真正读盘的那一段（自定义协议）由 Rust 单元测试盯着。
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
});

test("工作区内图片真的渲染出来（不是破图）（R-18）", async ({ page }) => {
  const image = page.getByTestId("preview").getByAltText("示例图片");
  await expect(image).toBeVisible();

  // 断言真实尺寸：破图的 naturalWidth 是 0
  const box = await image.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(80);

  const naturalWidth = await image.evaluate((element) => (element as HTMLImageElement).naturalWidth);
  expect(naturalWidth, "图片应当真的被解码出来了").toBeGreaterThan(0);
});

test("找不到的图片显示占位并说明是哪张（R-18）", async ({ page }) => {
  const placeholder = page.getByTestId("preview").locator(".md-image-missing");
  await expect(placeholder).toBeVisible();
  await expect(placeholder).toContainText("图片无法加载");
  await expect(placeholder).toContainText("assets/missing.png");
});

test("点击图片放大，Esc 或点击任意处关闭（R-18）", async ({ page }) => {
  const inline = page.getByTestId("preview").getByAltText("示例图片");
  await inline.click();

  const lightbox = page.getByTestId("image-lightbox");
  await expect(lightbox).toBeVisible();

  // 放大层里是同一张图、且真的解码出来了。
  // 不断言"更大"：示例图本身只有 160px 宽，`max-width: 100%` 不会把小图放大——
  // 放大层的价值在于脱离正文宽度限制（大截图能撑满视口），而不是凭空放大像素。
  const enlarged = lightbox.locator("img");
  await expect(enlarged).toBeVisible();
  const naturalWidth = await enlarged.evaluate((element) => (element as HTMLImageElement).naturalWidth);
  expect(naturalWidth).toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(lightbox).toHaveCount(0);

  // 再点开，点击遮罩关闭
  await inline.click();
  await expect(lightbox).toBeVisible();
  await lightbox.click({ position: { x: 10, y: 10 } });
  await expect(lightbox).toHaveCount(0);
});

test("子目录文档用 ../ 也能取到图片（基准是当前文件所在目录）（R-18）", async ({ page }) => {
  // docs/guide.md 里写的是 `../assets/demo.png`：
  // 只有"以当前文件所在目录为基准"才能解析到根下的 assets/demo.png
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();

  const image = page.getByTestId("preview").getByAltText("示例图片");
  await expect(image).toBeVisible();
  const naturalWidth = await image.evaluate((element) => (element as HTMLImageElement).naturalWidth);
  expect(naturalWidth, "../ 相对路径应当解析到根目录的图").toBeGreaterThan(0);
});
