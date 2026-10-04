import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function open(page: Page) {
  await page.goto("/"); await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("source");
}
async function replace(page: Page, text: string) {
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a"); await page.keyboard.insertText(text);
}
async function rows(page: Page, table: string): Promise<any[]> {
  return page.evaluate(table => new Promise<any[]>((resolve, reject) => {
    const request = indexedDB.open("mdreader.document-archive.v1");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(table)) { db.close(); resolve([]); return; }
      const tx = db.transaction(table); const read = tx.objectStore(table).getAll();
      read.onsuccess = () => resolve(read.result); tx.oncomplete = () => db.close();
    };
  }), table);
}

test("real IndexedDB recovers draft across reload, then keeps restoration undoable", async ({ page }) => {
  await open(page); await replace(page, "# 自动备份内容\n\n未保存的中文与 $x_1^2$。");
  await expect.poll(async () => (await rows(page, "drafts"))[0]?.text).toContain("自动备份内容");
  page.on("dialog", dialog => dialog.accept()); await page.reload();
  await page.getByTestId("open-document-library").click();
  await expect(page.getByRole("button", { name: "恢复草稿：README.md", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "恢复草稿：README.md", exact: true }).click();
  await page.getByTestId("view-mode-select").selectOption("source");
  await expect(page.getByTestId("editor")).toContainText("自动备份内容");
  await expect(page.getByTestId("dirty-dot")).toBeVisible();
  await page.getByTestId("editor").locator(".cm-content").click(); await page.keyboard.press("Control+z");
  await expect(page.getByTestId("editor")).toContainText("示例工作区");
});

test("discard removes backup and reopen closed tab never revives discarded contents", async ({ page }) => {
  await open(page); await replace(page, "明确放弃的草稿");
  await expect.poll(async () => (await rows(page, "drafts")).length).toBe(1);
  await page.getByRole("button", { name: "关闭 README.md", exact: true }).click();
  await page.getByTestId("discard-unsaved-documents").click();
  await expect.poll(async () => (await rows(page, "drafts")).length).toBe(0);
  await page.keyboard.press("Control+Shift+t");
  await page.getByTestId("view-mode-select").selectOption("source");
  await expect(page.getByTestId("editor")).toContainText("示例工作区");
  await expect(page.getByTestId("editor")).not.toContainText("明确放弃");
  await expect.poll(async () => (await rows(page, "closed")).length).toBe(0);
});

test("save records old and new versions; restore is an unsaved, undoable change", async ({ page }) => {
  await open(page); await replace(page, "# 第一版\n\n版本甲"); await page.getByTestId("save").click();
  await expect.poll(async () => (await rows(page, "versions")).some(row => row.text.includes("版本甲"))).toBe(true);
  await replace(page, "# 第二版\n\n版本乙"); await page.getByTestId("save").click();
  await expect.poll(async () => (await rows(page, "versions")).some(row => row.text.includes("版本乙"))).toBe(true);
  await expect.poll(async () => (await rows(page, "drafts")).length).toBe(0);
  await page.getByTestId("open-document-library").click(); await page.getByRole("button", { name: "历史版本", exact: true }).click();
  await page.getByRole("list", { name: "版本列表" }).getByRole("button").nth(1).click();
  await expect(page.getByRole("region", { name: "历史版本", exact: true })).toContainText("版本甲");
  await page.getByRole("button", { name: "恢复此版本", exact: true }).click();
  await expect(page.getByTestId("editor")).toContainText("版本甲"); await expect(page.getByTestId("dirty-dot")).toBeVisible();
  await page.getByTestId("editor").locator(".cm-content").click(); await page.keyboard.press("Control+z");
  await expect(page.getByTestId("editor")).toContainText("版本乙");
});

test("recovery source can be downloaded without deleting its backup", async ({ page }) => {
  await open(page); await replace(page, "# 可救援的草稿");
  await expect.poll(async () => (await rows(page, "drafts")).length).toBe(1);
  await page.getByTestId("open-document-library").click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "另存源码（UTF-8）：README.md", exact: true }).click();
  const download = await downloadPromise;
  expect(await readFile((await download.path())!, "utf8")).toBe("# 可救援的草稿");
  expect((await rows(page, "drafts")).length).toBe(1);
});
