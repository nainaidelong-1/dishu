import { expect, test } from "@playwright/test";

/**
 * 浏览器端冒烟测试。
 *
 * 覆盖单元测试（jsdom）覆盖不到的地方：真实浏览器里应用外壳能否加载、
 * 模块解析是否正确、有没有控制台报错。
 *
 * 说明：涉及原生层的流程（打开文件夹、保存到磁盘）需要 mock 掉 StorageProvider
 * 之后才能在这里跑；等 UI 接上存储层后再补这些用例。
 */

test("应用外壳能加载、根组件挂载，且无控制台报错", async ({ page }) => {
  const errors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");

  // 根组件挂载成功
  await expect(page.locator("main")).toBeVisible();

  // 挂载过程不应产生任何控制台错误
  expect(errors).toEqual([]);
});
