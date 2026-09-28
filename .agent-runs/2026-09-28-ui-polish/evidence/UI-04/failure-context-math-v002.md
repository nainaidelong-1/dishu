# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: math.spec.ts >> KaTeX 的样式与字体确实生效（不是散架的 HTML）
- Location: e2e\math.spec.ts:74:1

# Error details

```
Error: KaTeX 自带字体族应生效（说明它的 CSS 已加载）

expect(received).toContain(expected) // indexOf

Expected substring: "KaTeX"
Received string:    ""
```

# Page snapshot

```yaml
- main [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e6]: mdreader
    - generic [ref=e7]: 浏览器预览模式 · 数据仅存于内存
    - button "快速打开" [ref=e8]
    - generic [ref=e9]:
      - button "视图" [ref=e10]
      - text: ✓ ✓
    - button "设置" [ref=e12]
    - button "添加文件夹" [ref=e13]
  - generic [ref=e14]:
    - complementary "工作区" [ref=e15]:
      - navigation "文件树" [ref=e16]:
        - generic [ref=e17]:
          - generic [ref=e18]:
            - text: 排序
            - combobox "文件排序" [ref=e19]:
              - option "名称" [selected]
              - option "修改时间"
          - generic [ref=e20]:
            - checkbox "只看 .md" [checked] [ref=e21]
            - text: 只看 .md
        - generic [ref=e22]:
          - generic "memory://sample-workspace" [ref=e23]:
            - button "收起 sample-workspace" [expanded] [ref=e24]:
              - generic [aria-hidden] [ref=e25]: ▾
              - generic [ref=e26]: sample-workspace
            - generic [ref=e27]:
              - button "在 sample-workspace 中新建文件" [ref=e28]: ＋
              - button "在 sample-workspace 中新建文件夹" [ref=e29]: ＋▰
              - button "从程序中移除 sample-workspace" [ref=e30]: 移除
          - list [ref=e31]:
            - listitem [ref=e32]:
              - generic [ref=e33]:
                - button "docs" [ref=e34]:
                  - generic [aria-hidden] [ref=e35]: ▸
                - generic [ref=e37]:
                  - button "重命名 docs" [ref=e38]: ✎
                  - button "删除 docs" [ref=e39]: 🗑
            - listitem [ref=e40]:
              - generic [ref=e41]:
                - button "README.md" [ref=e42]:
                  - generic [aria-hidden] [ref=e43]: ·
                - generic [ref=e45]:
                  - button "重命名 README.md" [ref=e46]: ✎
                  - button "删除 README.md" [ref=e47]: 🗑
    - separator "调整工作区面板宽度" [ref=e48]
    - region "主文档面板" [ref=e51]:
      - generic [ref=e52]:
        - tablist "主面板文档" [ref=e53]:
          - generic [ref=e54]:
            - tab "README.md 未保存" [selected] [ref=e55]:
              - generic [ref=e56]: README.md
              - generic "未保存" [ref=e57]: ●
            - button "关闭 README.md" [ref=e58]: ×
        - group "主文档面板操作" [ref=e59]:
          - button "创建分屏" [ref=e60]
      - region "文档区" [ref=e61]:
        - generic [ref=e62]:
          - generic "README.md" [ref=e63]:
            - text: README.md
            - generic "有未保存的改动" [ref=e64]: ●
          - generic [ref=e65]:
            - generic [ref=e66]: 行尾 LF
            - combobox "文件编码" [ref=e68] [cursor=pointer]:
              - option "UTF-8" [selected]
              - option "UTF-8 BOM"
              - option "UTF-16 LE"
              - option "UTF-16 BE"
              - option "GBK"
          - button "切换分屏方向" [ref=e69]: 上下分屏
          - group "视图模式" [ref=e70]:
            - button "源码" [ref=e71]
            - button "分屏" [pressed] [ref=e72]
            - button "预览" [ref=e73]
          - button "保存" [ref=e74]
        - generic [ref=e75]:
          - button "格式：正文" [ref=e77]
          - button "插入" [ref=e79]
          - button "加粗" [ref=e80]
          - button "斜体" [ref=e81]
          - button "链接" [ref=e82]
          - generic [ref=e83]: 公式块 Ctrl+Alt+M · 标题 Ctrl+1…6
        - generic [ref=e84]:
          - generic [ref=e88]:
            - generic [ref=e89]: Selection deleted
            - generic [ref=e91]:
              - generic [ref=e93]: "1"
              - textbox [active] [ref=e95]:
                - generic [ref=e96]: 行内公式 $a^2 + b^2 = c^2$ 在这里
          - separator "调整源码与预览的宽度比例" [ref=e97]
          - generic "渲染预览" [ref=e99]:
            - generic [aria-hidden]: 双击区块可编辑 Markdown 源码
            - article [ref=e100]:
              - paragraph [ref=e101]:
                - text: 行内公式
                - generic [ref=e102]:
                  - math [ref=e104]:
                    - generic [ref=e106]:
                      - generic [ref=e107]:
                        - generic [ref=e108]: a
                        - generic [ref=e109]: "2"
                      - generic [ref=e110]: +
                      - generic [ref=e111]:
                        - generic [ref=e112]: b
                        - generic [ref=e113]: "2"
                      - generic [ref=e114]: =
                      - generic [ref=e115]:
                        - generic [ref=e116]: c
                        - generic [ref=e117]: "2"
                  - generic [aria-hidden] [ref=e118]:
                    - generic [ref=e119]:
                      - generic [ref=e120]:
                        - text: a
                        - generic [ref=e121]: "2"
                      - text: +
                    - generic [ref=e126]:
                      - generic [ref=e127]:
                        - text: b
                        - generic [ref=e128]: "2"
                      - text: =
                    - generic [ref=e134]:
                      - text: c
                      - generic [ref=e135]: "2"
                - generic [ref=e140]: 在这里
  - generic [ref=e141]:
    - generic [ref=e142]: sample-workspace
    - generic "README.md" [ref=e143]
    - generic [ref=e144]: 行 1，列 27
    - generic [ref=e145]: 12 字
    - generic [ref=e146]: 未保存
    - generic [ref=e147]: 已打开 README.md
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | import { replaceEditorText } from "./helpers";
  4  | 
  5  | /**
  6  |  * 数学公式端到端（R-37）。
  7  |  *
  8  |  * 单元测试能证明渲染出的 HTML 正确，但证明不了**浏览器里公式真的排成了数学**——
  9  |  * KaTeX 依赖自带的样式与字体文件；样式没加载时 HTML 看起来没问题，公式却是散架的。
  10 |  * 这里显式断言 KaTeX 的字体族生效 + display 公式有非零尺寸。
  11 |  */
  12 | 
  13 | test.beforeEach(async ({ page }) => {
  14 |   await page.goto("/");
  15 |   await page.getByTestId("open-workspace").click();
  16 |   await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  17 |   await page.getByTestId("tree-item-README.md").click();
  18 |   await expect(page.getByTestId("preview")).toBeVisible();
  19 | });
  20 | 
  21 | test("行内与块级公式都渲染成 KaTeX 排版产物（R-37）", async ({ page }) => {
  22 |   await replaceEditorText(
  23 |     page,
  24 |     ["质能关系 $E = mc^2$ 是行内公式。", "", "$$", "\\int_0^1 x^2 \\, dx = \\frac{1}{3}", "$$"].join(
  25 |       "\n",
  26 |     ),
  27 |   );
  28 | 
  29 |   const preview = page.getByTestId("preview");
  30 |   // 行内 + 块级各一处
  31 |   await expect(preview.locator(".katex")).toHaveCount(2);
  32 |   await expect(preview.locator(".katex-display")).toBeVisible();
  33 | 
  34 |   // MathML 语义层（读屏软件读的是它）
  35 |   await expect(preview.locator("math").first()).toBeAttached();
  36 | 
  37 |   // 原始 $ 记号不应作为正文露出
  38 |   await expect(preview).not.toContainText("$E = mc^2$");
  39 | });
  40 | 
  41 | test("识别 TeX 定界符与保守推断的变量/多行公式，源码仍保持原样", async ({ page }) => {
  42 |   const source = String.raw`行内公式 \(P_{\mathrm{flex}}(t)\)。
  43 | 
  44 | \[
  45 | P_{\mathrm{flex}}(t)
  46 | = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
  47 | = P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t) + P_{\mathrm{TSTI}}(t)
  48 | \]
  49 | 
  50 | 无定界符变量 x_i，链接 [目标](https://example.com/x_k)。
  51 | 
  52 | P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
  53 | = P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t)
  54 | + P_{\mathrm{TSTI}}(t)`;
  55 |   const content = page.getByTestId("editor").locator(".cm-content");
  56 |   await content.click();
  57 |   await page.keyboard.press("ControlOrMeta+a");
  58 |   await content.evaluate((element, text) => {
  59 |     const clipboard = new DataTransfer();
  60 |     clipboard.setData("text/plain", text);
  61 |     element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
  62 |   }, source);
  63 | 
  64 |   const preview = page.getByTestId("preview");
  65 |   await expect(preview).toContainText("TSTI");
  66 |   await expect(preview.locator(".katex-display")).toHaveCount(2);
  67 |   await expect(preview.locator(".katex")).toHaveCount(4);
  68 |   await expect(preview.locator('[data-source-kind="token"]')).toHaveCount(4);
  69 |   await expect(preview.getByRole("link", { name: "目标" })).toHaveAttribute("href", "https://example.com/x_k");
  70 |   await expect(page.getByTestId("editor").locator(".cm-content")).toContainText(String.raw`\(P_{\mathrm{flex}}(t)\)`);
  71 |   await expect(page.getByTestId("editor").locator(".cm-content")).toContainText(String.raw`\[`);
  72 | });
  73 | 
  74 | test("KaTeX 的样式与字体确实生效（不是散架的 HTML）", async ({ page }) => {
  75 |   await replaceEditorText(page, "行内公式 $a^2 + b^2 = c^2$ 在这里");
  76 | 
  77 |   const katex = page.getByTestId("preview").locator(".katex").first();
  78 |   await expect(katex).toBeVisible();
  79 | 
  80 |   const fontFamily = await katex.evaluate((element) => getComputedStyle(element).fontFamily);
> 81 |   expect(fontFamily, "KaTeX 自带字体族应生效（说明它的 CSS 已加载）").toContain("KaTeX");
     |                                                      ^ Error: KaTeX 自带字体族应生效（说明它的 CSS 已加载）
  82 | 
  83 |   const box = await katex.boundingBox();
  84 |   expect(box, "公式应当有实际尺寸").not.toBeNull();
  85 |   expect(box!.width).toBeGreaterThan(20);
  86 | });
  87 | 
  88 | test("错误公式降级成红色片段，不打掉整篇预览（R-37）", async ({ page }) => {
  89 |   await replaceEditorText(page, "前文\n\n$\\frac{1}{$\n\n后文");
  90 | 
  91 |   const preview = page.getByTestId("preview");
  92 |   await expect(preview.locator(".katex-error")).toBeVisible();
  93 |   // 前后文照常渲染
  94 |   await expect(preview).toContainText("前文");
  95 |   await expect(preview).toContainText("后文");
  96 | });
  97 | 
```