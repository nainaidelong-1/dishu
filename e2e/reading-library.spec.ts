import { expect, test } from "@playwright/test";
const key = "mdreader.reading.v1";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("editor")).toBeVisible();
});

test("bookmarks manage and jump in a preview without duplicating the tab", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");
  const preview = page.getByTestId("preview");
  await expect(preview.locator("h2").first()).toBeVisible();
  await preview.locator("h2").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "为此处添加书签" }).click();
  await expect(page.getByRole("region", { name: "书签列表" })).toBeVisible();
  const rename = page.getByRole("button", { name: /修改书签名称/ });
  await rename.click();
  await page.getByRole("textbox", { name: /修改书签名称/ }).fill("我的图片书签");
  await page.getByRole("textbox", { name: /修改书签名称/ }).press("Enter");
  await page.getByRole("button", { name: "打开书签：我的图片书签" }).click();
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.getByTestId("view-mode-select")).toHaveValue("preview");
  await expect(preview.locator("h2").first()).toBeInViewport();
  await page.getByRole("button", { name: "删除书签：我的图片书签" }).click();
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(0);
  await expect(page.getByTestId("save")).toBeDisabled();
});

test("closing and reopening restores the source caret and pixel scroll", async ({ page }) => {
  const text = Array.from({ length: 250 }, (_, i) => `第 ${i + 1} 行 · 阅读位置`).join("\n");
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click(); await page.keyboard.press("Control+a"); await page.keyboard.insertText(text);
  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save")).toBeDisabled();
  await page.getByTestId("view-mode-select").selectOption("source");
  await content.click(); await page.keyboard.press("Control+End");
  await expect.poll(() => page.evaluate(key => Object.values(JSON.parse(localStorage.getItem(key)!).positions as Record<string, { position: { view: { selection: { from: number } } } }>)[0]?.position.view.selection.from, key)).toBe(text.length);
  const scroller = page.getByTestId("editor").locator(".cm-scroller");
  await expect.poll(() => scroller.evaluate(node => node.scrollTop)).toBeGreaterThan(1000);
  const old = await scroller.evaluate(node => node.scrollTop);
  await page.getByRole("button", { name: "关闭 README.md" }).click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("view-mode-select")).toHaveValue("source");
  await expect.poll(() => scroller.evaluate(node => node.scrollTop)).toBeGreaterThan(old - 60);
  await expect(page.getByTestId("statusbar")).toContainText("250");
  await content.focus(); await page.keyboard.insertText("!");
  await expect(content).toContainText("第 250 行 · 阅读位置!");
});

test("captures preview scrolling immediately before closing and waits for rendered layout", async ({ page }) => {
  const text = Array.from({ length: 180 }, (_, i) => `## 段落 ${i + 1}\n\n这里是第 ${i + 1} 段的阅读内容。`).join("\n\n");
  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("Control+a"); await page.keyboard.insertText(text); await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save")).toBeDisabled();
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.getByTestId("preview").locator("h2")).toHaveCount(180);
  await page.waitForTimeout(150);
  const position = await page.evaluate(() => {
    const preview = document.querySelector<HTMLElement>('[data-testid="preview"]')!;
    preview.scrollTop = 6400;
    preview.dispatchEvent(new Event("scroll"));
    const top = preview.scrollTop;
    document.querySelector<HTMLButtonElement>('[data-testid="close-document-tab"]')!.click();
    return top;
  });
  await expect(page.getByRole("tab")).toHaveCount(0);
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview").locator("h2")).toHaveCount(180);
  await expect.poll(() => page.getByTestId("preview").evaluate(node => node.scrollTop)).toBeGreaterThan(position - 30);
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(stored.bookmarks).toHaveLength(0);
  expect(JSON.stringify(stored)).not.toContain(text);
});

test("bookmarks and original document reading position survive page restart", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click(); await page.keyboard.press("Control+End");
  const oldLine = await page.getByTestId("statusbar").textContent();
  await page.keyboard.press("Control+Shift+b");
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(1);
  await page.getByRole("button", { name: "关闭 README.md" }).click();
  await page.reload();
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("show-bookmarks").click();
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(1);
  await page.getByRole("button", { name: /打开书签：/ }).click();
  await expect(page.getByRole("tab")).toHaveCount(1);
  const position = await page.evaluate(key => Object.values(JSON.parse(localStorage.getItem(key)!).positions as Record<string, { position: { anchor: { offset: number } } }>)[0]?.position.anchor.offset, key);
  expect(position).toBeGreaterThan(0);
  expect(oldLine).toContain("行");
});

test("fresh shared storage and storage events retain another window's bookmarks", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/");
  await other.getByTestId("open-workspace").click();
  await other.getByTestId("tree-item-README.md").click();
  await page.getByTestId("add-bookmark").click();
  await other.getByTestId("show-bookmarks").click();
  await expect(other.getByRole("button", { name: /打开书签：/ })).toHaveCount(1);
  await other.getByTestId("editor").locator(".cm-content").click();
  await other.keyboard.press("Control+End"); await other.getByTestId("add-bookmark").click();
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(2);
  await expect(other.getByRole("button", { name: /打开书签：/ })).toHaveCount(2);
  await other.close();
});

test("removing a root hides its bookmarks and reloading it exposes them again", async ({ page }) => {
  await page.getByTestId("add-bookmark").click();
  await page.getByTestId("remove-workspace-sample-workspace").click();
  const count = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).bookmarks.length, key);
  expect(count).toBe(1);
  await page.getByTestId("open-workspace").click();
  await page.getByTestId("show-bookmarks").click();
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(1);
});

test("bookmark controls remain reachable for plain text and headingless Markdown", async ({ page }) => {
  for (const name of ["note.txt", "plain.md"]) {
    await page.getByTestId("new-file").click();
    await page.getByTestId("tree-create-input").fill(name); await page.getByTestId("tree-create-input").press("Enter");
    await expect(page.getByTestId("status-path")).toHaveText(name);
    await page.getByTestId("editor").locator(".cm-content").click();
    await page.keyboard.insertText(`没有标题的 ${name} 正文`);
    await page.getByTestId("add-bookmark").click();
    await expect(page.getByRole("region", { name: "书签列表" })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(2);
});

test("renaming migrates bookmarks and confirmed deletion removes only that file's records", async ({ page }) => {
  await page.getByTestId("editor").locator(".cm-content").click(); await page.keyboard.press("Control+End");
  await page.getByTestId("add-bookmark").click();
  await page.getByTestId("tree-rename-README.md").click();
  await page.getByTestId("tree-rename-input").fill("renamed.md"); await page.getByTestId("tree-rename-input").press("Enter");
  await page.getByRole("button", { name: "重命名", exact: true }).click();
  await expect(page.getByTestId("status-path")).toHaveText("renamed.md");
  await page.getByTestId("add-bookmark").click();
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(1);
  await page.getByRole("button", { name: /打开书签：/ }).click();
  await expect(page.getByRole("tab")).toHaveCount(1);
  const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(state.bookmarks[0].path).toBe("renamed.md");
  await page.getByTestId("tree-remove-renamed.md").click();
  await page.getByTestId("confirm-cancel").click();
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(1);
  await page.getByTestId("tree-remove-renamed.md").click();
  await page.getByTestId("confirm-ok").click();
  await expect(page.getByTestId("tree-item-renamed.md")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /打开书签：/ })).toHaveCount(0);
});

test("split-mode preview bookmarks scroll both visible views without replacing source text", async ({ page }) => {
  const preview = page.getByTestId("preview"); const target = preview.locator("h2").first();
  await target.click({ button: "right" }); await page.getByRole("menuitem", { name: "为此处添加书签" }).click();
  await preview.evaluate(node => { node.scrollTop = node.scrollHeight; node.dispatchEvent(new Event("scroll")); });
  await page.getByRole("button", { name: /打开书签：/ }).click();
  await expect(page.getByTestId("view-mode-select")).toHaveValue("split");
  await expect(target).toBeInViewport();
  await expect(page.getByTestId("save")).toBeDisabled();
  const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  const view = Object.values(state.positions)[0] as { position: { view: { selection: { from: number; to: number } } } };
  expect(view.position.view.selection.from).toBe(view.position.view.selection.to);
});

test("cancel preserves a draft, discard closes it, and automatic reading records omit new draft snippets", async ({ page }) => {
  const secret = "尚未保存的特有草稿片段";
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click(); await page.keyboard.press("Control+End"); await page.keyboard.insertText(secret);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).not.toContain(secret);
  await page.getByRole("button", { name: "关闭 README.md" }).click();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(content).toContainText(secret);
  await page.getByRole("button", { name: "关闭 README.md" }).click();
  await page.getByRole("button", { name: "全部丢弃", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).not.toContain(secret);
  await page.getByTestId("tree-item-README.md").click();
  await expect(content).not.toContainText(secret);
});

test("split-mode toolbar bookmarks follow the last operated reading surface", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click(); await page.keyboard.press("Control+a");
  await page.keyboard.insertText(Array.from({ length: 120 }, (_, i) => `## 部分 ${i + 1}\n\n阅读内容 ${i + 1}`).join("\n\n"));
  await page.keyboard.press("Control+s"); await page.keyboard.press("Control+Home");
  const preview = page.getByTestId("preview");
  await expect(preview.locator("h2")).toHaveCount(120);
  await preview.focus();
  const offset = await preview.evaluate(node => {
    node.scrollTop = 6000;
    node.dispatchEvent(new Event("scroll"));
    const viewport = node.getBoundingClientRect();
    const first = Array.from(node.querySelectorAll<HTMLElement>("[data-source-start][data-source-end]")).find(candidate => {
      const rect = candidate.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > viewport.top + 8 && rect.top < viewport.bottom;
    });
    return Number(first?.dataset.sourceStart);
  });
  expect(offset).toBeGreaterThan(0);
  await page.getByTestId("add-bookmark").click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).bookmarks[0].anchor.offset, key)).toBe(offset);
  await content.focus(); await page.keyboard.press("Control+Home");
  await page.keyboard.press("Control+Shift+b");
  const offsets = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).bookmarks.map((bookmark: { anchor: { offset: number } }) => bookmark.anchor.offset), key);
  expect(offsets).toEqual(expect.arrayContaining([offset, 0]));
  await page.getByRole("button", { name: "大纲", exact: true }).click();
  await page.getByTestId("outline-item-99").click();
  await expect(preview.getByRole("heading", { name: "部分 100", exact: true })).toBeInViewport();
  await expect.poll(() => preview.evaluate(node => {
    const viewport = node.getBoundingClientRect();
    return Array.from(node.querySelectorAll<HTMLElement>("[data-source-start][data-source-end]")).find(candidate => {
      const rect = candidate.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > viewport.top + 8 && rect.top < viewport.bottom;
    })?.textContent;
  })).toBe("部分 100");
  await page.keyboard.press("Control+Shift+b");
  const contexts = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).bookmarks.map((bookmark: { anchor: { context: string } }) => bookmark.anchor.context), key);
  expect(contexts).toContain("部分 100");
});

test("preview scrolling keeps updating reading memory after repeated mode changes", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click(); await page.keyboard.press("Control+a");
  await page.keyboard.insertText(Array.from({ length: 120 }, (_, i) => `## 部分 ${i + 1}\n\n阅读内容 ${i + 1}`).join("\n\n"));
  await page.keyboard.press("Control+s"); await page.keyboard.press("Control+Home");
  await expect(page.getByTestId("preview").locator("h2")).toHaveCount(120);
  for (const mode of ["preview", "split", "preview"]) await page.getByTestId("view-mode-select").selectOption(mode);
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const top = await page.getByTestId("preview").evaluate(node => { node.scrollTop = 4500; node.dispatchEvent(new Event("scroll")); return node.scrollTop; });
  expect(top).toBeGreaterThan(1000);
  await expect.poll(() => page.evaluate(key => Object.values(JSON.parse(localStorage.getItem(key)!).positions as Record<string, { position: { view: { previewScrollTop: number } } }>)[0].position.view.previewScrollTop, key)).toBe(top);
});

test("a restored split view defaults new toolbar bookmarks to the visible preview", async ({ page }) => {
  const content = page.getByTestId("editor").locator(".cm-content");
  await content.click(); await page.keyboard.press("Control+End");
  await page.getByRole("button", { name: "关闭 README.md" }).click();
  await page.reload(); await page.getByTestId("open-workspace").click();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("view-mode-select")).toHaveValue("split");
  await expect(page.getByTestId("preview").locator("h1")).toBeVisible();
  await page.getByTestId("add-bookmark").click();
  const expected = await page.getByTestId("preview").evaluate(node => {
    const viewport = node.getBoundingClientRect();
    return Number(Array.from(node.querySelectorAll<HTMLElement>("[data-source-start][data-source-end]")).find(candidate => {
      const rect = candidate.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > viewport.top + 8 && rect.top < viewport.bottom;
    })?.dataset.sourceStart);
  });
  const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(state.bookmarks[0].anchor.offset).toBe(expected);
  const view = Object.values(state.positions)[0] as { position: { view: { selection: { from: number } } } };
  expect(expected).toBeLessThan(view.position.view.selection.from);
});
