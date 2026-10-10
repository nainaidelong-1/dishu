import { expect, test } from "@playwright/test";

import { expectEditorContains, replaceEditorText } from "./helpers";

/**
 * Markdown 渲染与视觉系统的端到端验证。
 *
 * 这份用例存在的理由：用户在真实应用里报告过"打开 md 像记事本"。
 * 单元测试能证明渲染函数返回了正确 HTML，但证明不了**浏览器里真的把它渲染成了那个样子**
 * ——样式是否生效、元素是否可见、`#`/`**` 是否真的没露出来，只有真实浏览器能回答。
 *
 * 另一半是视觉系统的冒烟：设计重做的风险是"某个元素没样式、布局塌了"，
 * 因此这里对关键容器的几何与计算样式做断言，而不是只看截图。
 *
 * 编辑器交互统一走 helpers.ts 的真实键盘事件（CodeMirror 不支持 fill/toHaveValue）。
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();
});

test("打开 md 文件后渲染出标题、强调等元素，原文记号不露出", async ({ page }) => {
  const preview = page.getByTestId("preview");

  // 标题是真正的 h1
  await expect(preview.locator("h1")).toHaveText("示例工作区");
  // 强调语法变成 strong，而不是留下 ** 号
  await expect(preview.locator("strong")).toHaveCount(1);
  await expect(preview).not.toContainText("**");
  await expect(preview).not.toContainText("# 示例工作区");
});

test("源码与预览并排，且源码保留 Markdown 原文", async ({ page }) => {
  await expect(page.getByTestId("doc-body")).toHaveAttribute("data-mode", "split");

  const editor = page.getByTestId("editor");
  await expectEditorContains(page, "# 示例工作区");

  // 两者都在视口内且不重叠：源码在左、预览在右
  const editorBox = await editor.boundingBox();
  const previewBox = await page.getByTestId("preview").boundingBox();
  expect(editorBox).not.toBeNull();
  expect(previewBox).not.toBeNull();
  expect(editorBox!.x + editorBox!.width).toBeLessThanOrEqual(previewBox!.x + 1);
});

test("视图切换：预览隐藏源码，源码隐藏预览", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.getByTestId("editor")).toBeHidden();
  await expect(page.getByTestId("preview")).toBeVisible();

  await page.getByTestId("view-mode-select").selectOption("source");
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(page.getByTestId("preview")).toHaveCount(0);
});

test("编辑后预览跟着更新（防抖之后）", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("view-mode-select").selectOption("source");

  await replaceEditorText(page, "## 新标题\n\n- 列表项");
  await page.getByTestId("view-mode-select").selectOption("preview");

  const preview = page.getByTestId("preview");
  await expect(preview.locator("h2")).toHaveText("新标题");
  await expect(preview.locator("li")).toHaveText(["列表项"]);
});

test("代码块有语言类名，且语言标记本身不显示在正文里", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("view-mode-select").selectOption("source");
  await replaceEditorText(page, "```ts\nconst a: number = 1;\n```\n");
  await page.getByTestId("view-mode-select").selectOption("preview");

  const code = page.getByTestId("preview").locator("pre code");
  await expect(code).toHaveClass(/language-ts/);
  await expect(page.getByTestId("preview")).not.toContainText("```");
});

test("表格横向可滚动，且表头吸顶（R-17）", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("view-mode-select").selectOption("source");
  await replaceEditorText(page, "| 列一 | 列二 | 列三 |\n|---|---|---|\n| a | b | c |\n");
  await page.getByTestId("view-mode-select").selectOption("preview");

  const wrapper = page.getByTestId("preview").locator(".table-scroll");
  await expect(wrapper).toBeVisible();

  const sticky = await wrapper.locator("th").first().evaluate(
    (element) => getComputedStyle(element).position,
  );
  expect(sticky).toBe("sticky");
});

test("远程图片不发起请求，替换为占位（隐私要求）", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));

  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("view-mode-select").selectOption("source");
  await replaceEditorText(page, "![远程图](https://example.com/tracker.png)\n");
  await page.getByTestId("view-mode-select").selectOption("preview");

  await expect(page.getByTestId("preview").locator(".md-blocked-image")).toBeVisible();
  expect(requested.some((url) => url.includes("example.com"))).toBe(false);
});

test("设计系统：关键结构具备预期样式，而不是一页裸 HTML", async ({ page }) => {
  // 外壳是网格布局，三行分区
  const header = page.locator(".app-header");
  await expect(header).toBeVisible();
  const headerStyle = await header.evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, foreground: getComputedStyle(el.querySelector(".app-title")!).color, backdropFilter: style.backdropFilter };
  });
  expect(headerStyle.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(headerStyle.foreground).not.toBe(headerStyle.background);
  expect(headerStyle.backdropFilter).toBe("none");

  const preview = page.getByTestId("preview");
  const readingPaper = page.locator(".markdown-body");
  const readingStyle = await page.evaluate(() => {
    const canvas = getComputedStyle(document.querySelector(".preview")!);
    const paper = getComputedStyle(document.querySelector(".markdown-body")!);
    return {
      canvas: canvas.backgroundColor,
      paper: paper.backgroundColor,
      radius: paper.borderTopLeftRadius,
      shadow: paper.boxShadow,
      marginTop: parseFloat(paper.marginTop),
    };
  });
  await expect(preview).toBeVisible();
  await expect(readingPaper).toBeVisible();
  // Content shares the continuous workspace surface; only code/table modules have cards.
  expect(readingStyle.canvas).not.toBe("rgba(0, 0, 0, 0)");
  expect(readingStyle.paper).toBe("rgba(0, 0, 0, 0)");
  expect(readingStyle.radius).toBe("0px");
  expect(readingStyle.shadow).toBe("none");
  expect(readingStyle.marginTop).toBeGreaterThanOrEqual(8);

  // 预览正文使用阅读字号，而不是网格里的默认字号
  const body = page.locator(".markdown-body");
  const fontSize = await body.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize, "预览正文应当是可读的正文尺寸").toBeGreaterThanOrEqual(15);

  // The code toolbar owns the top corners; the body owns the bottom corners.
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("view-mode-select").selectOption("source");
  await replaceEditorText(page, "```ts\nconst a = 1;\n```\n");
  await page.getByTestId("view-mode-select").selectOption("preview");

  const pre = page.getByTestId("preview").locator("pre");
  const style = await pre.evaluate((el) => {
    const computed = getComputedStyle(el);
    return {
      topRadius: parseFloat(computed.borderTopLeftRadius),
      bottomRadius: parseFloat(computed.borderBottomLeftRadius),
      background: computed.backgroundColor,
      padding: parseFloat(computed.paddingTop),
    };
  });
  expect(style.topRadius).toBe(0);
  expect(style.bottomRadius).toBeGreaterThanOrEqual(8);
  expect(await page.locator(".code-controls").evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(8);
  expect(style.padding).toBeGreaterThanOrEqual(8);
  expect(style.background).not.toBe("rgba(0, 0, 0, 0)");
});

test("阅读宽度自适应：正文随窗口变宽，但有软上限（R-27）", async ({ page }) => {
  const body = page.locator(".markdown-body");
  const widthAt = async (viewportWidth: number): Promise<number> => {
    await page.setViewportSize({ width: viewportWidth, height: 900 });
    // 等一帧，确保布局稳定
    await page.waitForTimeout(120);
    return body.evaluate((element) => element.getBoundingClientRect().width);
  };

  // 默认就是自适应模式
  const narrow = await widthAt(900);
  const wide = await widthAt(2000);

  expect(wide, "自适应模式下正文应随窗口变宽").toBeGreaterThan(narrow);
  expect(wide, "软上限生效：正文不该铺满超宽窗口").toBeLessThan(2000 - 100);
});

test("切到固定模式后，正文宽度不随窗口变化（R-27）", async ({ page }) => {
  await page.getByTestId("open-reading-settings").click();
  await page.getByTestId("reading-width-fixed").click();
  await page.getByTestId("settings-save").click();
  await page.getByTestId("settings-done").click();

  // 必须在纯预览模式下比较：分屏时窄窗口里预览区本身只有 ~300px，
  // 固定宽度的语义是"上限固定"，而不是"无视容器"
  await page.getByTestId("view-mode-select").selectOption("preview");

  const body = page.locator(".markdown-body");
  const widthAt = async (viewportWidth: number): Promise<number> => {
    await page.setViewportSize({ width: viewportWidth, height: 900 });
    await page.waitForTimeout(120);
    return body.evaluate((element) => element.getBoundingClientRect().width);
  };

  const a = await widthAt(1400);
  const b = await widthAt(2000);
  expect(Math.abs(b - a), "固定宽度不随窗口变化").toBeLessThan(2);
  expect(a, "固定宽度应当明显窄于窗口").toBeLessThan(1400 - 200);
});

test("源码光标选区精确高亮到预览中的半句话（R-40）", async ({ page }) => {
  await replaceEditorText(page, "前文半句话后文");
  await expect(page.getByTestId("preview")).toContainText("前文半句话后文");

  await page.getByTestId("editor").locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");

  const highlighted = page.getByTestId("preview").locator(".md-source-selection");
  await expect.poll(() => highlighted.evaluateAll((elements) => elements.map((element) => element.textContent ?? "").join(""))).toBe("半句");
  await expect(page.getByTestId("preview").locator("p")).toHaveClass(/md-source-active-block/);
});

test("预览选中的半句话把源码光标移到精确位置（R-40）", async ({ page }) => {
  await replaceEditorText(page, "# 标题\n\n前文半句话后文");
  const text = page.getByTestId("preview").locator(".md-source-text").filter({ hasText: "前文半句话后文" });
  await expect(text).toHaveText("前文半句话后文");

  await text.evaluate((element) => {
    const node = element.firstChild;
    if (!node) throw new Error("Source-mapped preview text is missing");
    const range = document.createRange();
    range.setStart(node, 2);
    range.setEnd(node, 4);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });

  await expect(page.getByTestId("status-caret")).toHaveText("行 3，列 5");
});

test("预览内双击标题展开 Markdown 源码并更新渲染结果", async ({ page }) => {
  await replaceEditorText(page, "# 老标题 ###\n\n正文");
  const heading = page.getByTestId("preview").locator("h1");
  await expect(heading).toHaveText("老标题");

  await heading.dblclick();
  const sourceEditor = page.getByTestId("preview-source-editor");
  await expect(sourceEditor).toHaveValue("# 老标题 ###");
  await sourceEditor.fill("## 新标题");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("preview").locator("h2")).toHaveText("新标题");
  await page.getByTestId("view-mode-select").selectOption("source");
  await expectEditorContains(page, "## 新标题");
  await expect(page.getByTestId("dirty-dot")).toBeVisible();
});

test("预览内双击列表、引用、表格单元格和代码块时展开对应源码", async ({ page }) => {
  const cases = [
    { markdown: "- 旧项\n保留项", selector: "li", initial: "- 旧项", replacement: "- 新项", expected: "- 新项\n- 保留项" },
    { markdown: "> 旧引用", selector: "blockquote", initial: "> 旧引用", replacement: "> 新引用", expected: "> 新引用" },
    {
      markdown: "| **旧值** | 另一列 |\n|---|---|\n| 保留 | 内容 |",
      selector: "thead th",
      initial: "**旧值**",
      replacement: "**新值**",
      expected: "| **新值** | 另一列 |\n|---|---|\n| 保留 | 内容 |",
    },
    {
      markdown: "```ts\nconst x = 1;\n```",
      selector: "pre code",
      initial: "```ts\nconst x = 1;\n```",
      replacement: "```js\nconst y = 2;\n```",
      expected: "```js\nconst y = 2;\n```",
    },
  ];

  for (const testCase of cases) {
    await replaceEditorText(page, testCase.markdown);
    const block = page.getByTestId("preview").locator(testCase.selector).first();
    await block.dblclick();
    const sourceEditor = page.getByTestId("preview-source-editor");
    await expect(sourceEditor).toHaveValue(testCase.initial);
    await sourceEditor.fill(testCase.replacement);
    await page.keyboard.press("ControlOrMeta+Enter");
    const source = page.getByTestId("editor").locator(".cm-content");
    await expect.poll(() => source.innerText()).toBe(testCase.expected);
  }
});

test("预览编辑的撤销和重做跨视图及文档标签保留", async ({ page }) => {
  await replaceEditorText(page, "# 原标题\n\n正文\n");
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.getByTestId("preview").locator("h1")).toHaveText("原标题");
  await page.getByTestId("preview").locator("h1").dblclick();
  const sourceEditor = page.getByTestId("preview-source-editor");
  await sourceEditor.fill("## 新标题");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByTestId("preview").locator("h2")).toHaveText("新标题");

  await page.getByTestId("view-mode-select").selectOption("source");
  await expectEditorContains(page, "## 新标题");
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("tree-item-docs").click();
  await page.getByTestId("tree-item-docs/guide.md").click();
  await expect(page.getByRole("tab")).toHaveCount(2);
  await page.getByRole("tab", { name: /README\.md/ }).click();
  await expect(page.getByTestId("preview").locator("h2")).toHaveText("新标题");
  await page.getByTestId("preview").focus();

  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("preview").locator("h1")).toHaveText("原标题");
  await page.keyboard.press("Control+y");
  await expect(page.getByTestId("preview").locator("h2")).toHaveText("新标题");
});

test("关闭并重新打开文档后撤销历史清空", async ({ page }) => {
  await page.getByTestId("view-mode-select").selectOption("preview");
  await page.getByTestId("preview").locator("h1").dblclick();
  const sourceEditor = page.getByTestId("preview-source-editor");
  await sourceEditor.fill("# 已保存标题");
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.getByTestId("save").click();
  await expect(page.getByTestId("dirty-dot")).toHaveCount(0);

  await page.getByRole("button", { name: "关闭 README.md" }).click();
  await page.getByTestId("tree-item-README.md").click();
  await page.getByTestId("view-mode-select").selectOption("preview");
  await expect(page.getByTestId("preview").locator("h1")).toHaveText("已保存标题");
  await page.getByTestId("preview").focus();
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("preview").locator("h1")).toHaveText("已保存标题");
});

test("暗色主题下正文颜色与背景仍可读（跟随系统）", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByTestId("open-workspace").click();
  await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  await page.getByTestId("tree-item-README.md").click();
  await expect(page.getByTestId("preview")).toBeVisible();

  const contrast = await page.locator(".markdown-body").evaluate((el) => {
    const parse = (value: string) => value.match(/\d+/g)?.map(Number) ?? [];
    const toLuminance = (rgb: number[]) => {
      const [r, g, b] = rgb.slice(0, 3).map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const fg = toLuminance(parse(getComputedStyle(el).color));
    const bg = toLuminance(parse(getComputedStyle(el).backgroundColor));
    const lighter = Math.max(fg, bg);
    const darker = Math.min(fg, bg);
    return (lighter + 0.05) / (darker + 0.05);
  });

  // WCAG AA 正文要求 4.5:1
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await context.close();
});
