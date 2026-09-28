# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: p0-completion.spec.ts >> outline follows scrolling and panels can be collapsed independently
- Location: e2e\p0-completion.spec.ts:63:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: '文件树', exact: true })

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
      - separator "调整大纲面板高度" [ref=e48]
      - region "大纲" [ref=e50]:
        - list "大纲" [ref=e52]:
          - listitem [ref=e53]:
            - button "First" [ref=e54]
          - listitem [ref=e56]:
            - button "Last" [ref=e57]
    - separator "调整工作区面板宽度" [ref=e59]
    - region "主文档面板" [ref=e62]:
      - generic [ref=e63]:
        - tablist "主面板文档" [ref=e64]:
          - generic [ref=e65]:
            - tab "README.md 未保存" [selected] [ref=e66]:
              - generic [ref=e67]: README.md
              - generic "未保存" [ref=e68]: ●
            - button "关闭 README.md" [ref=e69]: ×
        - group "主文档面板操作" [ref=e70]:
          - button "创建分屏" [ref=e71]
      - region "文档区" [ref=e72]:
        - generic [ref=e73]:
          - generic "README.md" [ref=e74]:
            - text: README.md
            - generic "有未保存的改动" [ref=e75]: ●
          - generic [ref=e76]:
            - generic [ref=e77]: 行尾 LF
            - combobox "文件编码" [ref=e79] [cursor=pointer]:
              - option "UTF-8" [selected]
              - option "UTF-8 BOM"
              - option "UTF-16 LE"
              - option "UTF-16 BE"
              - option "GBK"
          - button "切换分屏方向" [ref=e80]: 上下分屏
          - group "视图模式" [ref=e81]:
            - button "源码" [ref=e82]
            - button "分屏" [pressed] [ref=e83]
            - button "预览" [ref=e84]
          - button "保存" [ref=e85]
        - generic [ref=e86]:
          - button "格式：正文" [ref=e88]
          - button "插入" [ref=e90]
          - button "加粗" [ref=e91]
          - button "斜体" [ref=e92]
          - button "链接" [ref=e93]
          - generic [ref=e94]: 公式块 Ctrl+Alt+M · 标题 Ctrl+1…6
        - generic [ref=e95]:
          - generic [ref=e100]:
            - generic [ref=e102]:
              - generic [ref=e103]: "1"
              - generic [ref=e104]: "2"
              - generic [ref=e105]: "3"
              - generic [ref=e106]: "4"
              - generic [ref=e107]: "5"
              - generic [ref=e108]: "6"
              - generic [ref=e109]: "7"
              - generic [ref=e110]: "8"
              - generic [ref=e111]: "9"
              - generic [ref=e112]: "10"
              - generic [ref=e113]: "11"
              - generic [ref=e114]: "12"
              - generic [ref=e115]: "13"
              - generic [ref=e116]: "14"
              - generic [ref=e117]: "15"
              - generic [ref=e118]: "16"
              - generic [ref=e119]: "17"
              - generic [ref=e120]: "18"
              - generic [ref=e121]: "19"
              - generic [ref=e122]: "20"
              - generic [ref=e123]: "21"
              - generic [ref=e124]: "22"
              - generic [ref=e125]: "23"
              - generic [ref=e126]: "24"
              - generic [ref=e127]: "25"
              - generic [ref=e128]: "26"
              - generic [ref=e129]: "27"
              - generic [ref=e130]: "28"
              - generic [ref=e131]: "29"
              - generic [ref=e132]: "30"
              - generic [ref=e133]: "31"
              - generic [ref=e134]: "32"
              - generic [ref=e135]: "33"
              - generic [ref=e136]: "34"
              - generic [ref=e137]: "35"
              - generic [ref=e138]: "36"
              - generic [ref=e139]: "37"
              - generic [ref=e140]: "38"
              - generic [ref=e141]: "39"
              - generic [ref=e142]: "40"
              - generic [ref=e143]: "41"
              - generic [ref=e144]: "42"
              - generic [ref=e145]: "43"
              - generic [ref=e146]: "44"
              - generic [ref=e147]: "45"
              - generic [ref=e148]: "46"
              - generic [ref=e149]: "47"
              - generic [ref=e150]: "48"
              - generic [ref=e151]: "49"
              - generic [ref=e152]: "50"
              - generic [ref=e153]: "51"
              - generic [ref=e154]: "52"
              - generic [ref=e155]: "53"
              - generic [ref=e156]: "54"
              - generic [ref=e157]: "55"
              - generic [ref=e158]: "56"
              - generic [ref=e159]: "57"
              - generic [ref=e160]: "58"
              - generic [ref=e161]: "59"
              - generic [ref=e162]: "60"
              - generic [ref=e163]: "61"
              - generic [ref=e164]: "62"
              - generic [ref=e165]: "63"
              - generic [ref=e166]: "64"
              - generic [ref=e167]: "65"
              - generic [ref=e168]: "66"
              - generic [ref=e169]: "67"
              - generic [ref=e170]: "68"
              - generic [ref=e171]: "69"
              - generic [ref=e172]: "70"
              - generic [ref=e173]: "71"
              - generic [ref=e174]: "72"
              - generic [ref=e175]: "73"
              - generic [ref=e176]: "74"
              - generic [ref=e177]: "75"
              - generic [ref=e178]: "76"
              - generic [ref=e179]: "77"
              - generic [ref=e180]: "78"
              - generic [ref=e181]: "79"
              - generic [ref=e182]: "80"
              - generic [ref=e183]: "81"
              - generic [ref=e184]: "82"
              - generic [ref=e185]: "83"
              - generic [ref=e186]: "84"
              - generic [ref=e187]: "85"
              - generic [ref=e188]: "86"
              - generic [ref=e189]: "87"
              - generic [ref=e190]: "88"
              - generic [ref=e191]: "89"
              - generic [ref=e192]: "90"
              - generic [ref=e193]: "91"
              - generic [ref=e194]: "92"
              - generic [ref=e195]: "93"
              - generic [ref=e196]: "94"
              - generic [ref=e197]: "95"
            - textbox [active] [ref=e198]:
              - generic [ref=e199]: "# First"
              - generic [ref=e201]: paragraph
              - generic [ref=e203]: paragraph
              - generic [ref=e205]: paragraph
              - generic [ref=e207]: paragraph
              - generic [ref=e209]: paragraph
              - generic [ref=e211]: paragraph
              - generic [ref=e213]: paragraph
              - generic [ref=e215]: paragraph
              - generic [ref=e217]: paragraph
              - generic [ref=e219]: paragraph
              - generic [ref=e221]: paragraph
              - generic [ref=e223]: paragraph
              - generic [ref=e225]: paragraph
              - generic [ref=e227]: paragraph
              - generic [ref=e229]: paragraph
              - generic [ref=e231]: paragraph
              - generic [ref=e233]: paragraph
              - generic [ref=e235]: paragraph
              - generic [ref=e237]: paragraph
              - generic [ref=e239]: paragraph
              - generic [ref=e241]: paragraph
              - generic [ref=e243]: paragraph
              - generic [ref=e245]: paragraph
              - generic [ref=e247]: paragraph
              - generic [ref=e249]: paragraph
              - generic [ref=e251]: paragraph
              - generic [ref=e253]: paragraph
              - generic [ref=e255]: paragraph
              - generic [ref=e257]: paragraph
              - generic [ref=e259]: paragraph
              - generic [ref=e261]: paragraph
              - generic [ref=e263]: paragraph
              - generic [ref=e265]: paragraph
              - generic [ref=e267]: paragraph
              - generic [ref=e269]: paragraph
              - generic [ref=e271]: paragraph
              - generic [ref=e273]: paragraph
              - generic [ref=e275]: paragraph
              - generic [ref=e277]: paragraph
              - generic [ref=e279]: paragraph
              - generic [ref=e281]: paragraph
              - generic [ref=e283]: paragraph
              - generic [ref=e285]: paragraph
              - generic [ref=e287]: paragraph
              - generic [ref=e289]: paragraph
              - generic [ref=e291]: "# Last"
              - generic [ref=e293]: end
          - separator "调整源码与预览的宽度比例" [ref=e294]
          - generic "渲染预览" [ref=e296]:
            - generic [aria-hidden]: 双击区块可编辑 Markdown 源码
            - article [ref=e297]:
              - heading "First" [level=1] [ref=e298]
              - paragraph [ref=e299]: paragraph
              - paragraph [ref=e300]: paragraph
              - paragraph [ref=e301]: paragraph
              - paragraph [ref=e302]: paragraph
              - paragraph [ref=e303]: paragraph
              - paragraph [ref=e304]: paragraph
              - paragraph [ref=e305]: paragraph
              - paragraph [ref=e306]: paragraph
              - paragraph [ref=e307]: paragraph
              - paragraph [ref=e308]: paragraph
              - paragraph [ref=e309]: paragraph
              - paragraph [ref=e310]: paragraph
              - paragraph [ref=e311]: paragraph
              - paragraph [ref=e312]: paragraph
              - paragraph [ref=e313]: paragraph
              - paragraph [ref=e314]: paragraph
              - paragraph [ref=e315]: paragraph
              - paragraph [ref=e316]: paragraph
              - paragraph [ref=e317]: paragraph
              - paragraph [ref=e318]: paragraph
              - paragraph [ref=e319]: paragraph
              - paragraph [ref=e320]: paragraph
              - paragraph [ref=e321]: paragraph
              - paragraph [ref=e322]: paragraph
              - paragraph [ref=e323]: paragraph
              - paragraph [ref=e324]: paragraph
              - paragraph [ref=e325]: paragraph
              - paragraph [ref=e326]: paragraph
              - paragraph [ref=e327]: paragraph
              - paragraph [ref=e328]: paragraph
              - paragraph [ref=e329]: paragraph
              - paragraph [ref=e330]: paragraph
              - paragraph [ref=e331]: paragraph
              - paragraph [ref=e332]: paragraph
              - paragraph [ref=e333]: paragraph
              - paragraph [ref=e334]: paragraph
              - paragraph [ref=e335]: paragraph
              - paragraph [ref=e336]: paragraph
              - paragraph [ref=e337]: paragraph
              - paragraph [ref=e338]: paragraph
              - paragraph [ref=e339]: paragraph
              - paragraph [ref=e340]: paragraph
              - paragraph [ref=e341]: paragraph
              - paragraph [ref=e342]: paragraph
              - paragraph [ref=e343]: paragraph
              - heading "Last" [level=1] [ref=e344]
              - paragraph [ref=e345]:
                - generic [ref=e346]: end
  - generic [ref=e347]:
    - generic [ref=e348]: sample-workspace
    - generic "README.md" [ref=e349]
    - generic [ref=e350]: 行 95，列 4
    - generic [ref=e351]: 50 字
    - generic [ref=e352]: 未保存
    - generic [ref=e353]: 已打开 README.md
```

# Test source

```ts
  1   | import { expect, test } from "@playwright/test";
  2   | 
  3   | test.beforeEach(async ({ page }) => {
  4   |   await page.goto("/");
  5   |   await page.getByTestId("open-workspace").click();
  6   |   await page.getByTestId("tree-item-README.md").click();
  7   | });
  8   | 
  9   | test("quick open, layout, settings and focus mode", async ({ page }) => {
  10  |   await page.keyboard.press("Control+p");
  11  |   await page.getByRole("textbox", { name: "搜索文件名" }).fill("rdm");
  12  |   await expect(page.getByRole("dialog", { name: "快速打开文件" })).toContainText("README.md");
  13  |   await page.keyboard.press("Enter");
  14  |   await expect(page.getByRole("dialog", { name: "快速打开文件" })).toHaveCount(0);
  15  |   await page.getByRole("button", { name: "切换分屏方向" }).click();
  16  |   await expect(page.getByTestId("split-handle")).toHaveAttribute("aria-orientation", "horizontal");
  17  |   await page.getByTestId("split-handle").focus();
  18  |   await page.keyboard.press("ArrowDown");
  19  |   await expect(page.getByTestId("split-handle")).toHaveAttribute("aria-valuenow", "52");
  20  |   await page.getByTestId("open-settings").click();
  21  |   await page.getByLabel("Tab 缩进").selectOption("4");
  22  |   await page.getByLabel("正文行高").fill("2");
  23  |   await page.getByTestId("settings-done").click();
  24  |   await page.keyboard.press("F8");
  25  |   await expect(page.locator(".sidebar")).toBeHidden();
  26  |   await page.keyboard.press("F8");
  27  |   await expect(page.locator(".sidebar")).toBeVisible();
  28  |   await page.reload();
  29  |   await page.getByTestId("open-settings").click();
  30  |   await expect(page.getByLabel("Tab 缩进")).toHaveValue("4");
  31  |   await expect(page.getByLabel("正文行高")).toHaveValue("2");
  32  | });
  33  | 
  34  | test("search match count and code copy control", async ({ page }) => {
  35  |   const content = page.getByTestId("editor").locator(".cm-content");
  36  |   await content.click();
  37  |   await page.keyboard.press("Control+a");
  38  |   await page.keyboard.insertText("# 标题\n\nword word WORD\n\n```js\nconst x = 1;\n```\n");
  39  |   await expect(page.getByRole("button", { name: "复制代码" })).toBeVisible();
  40  |   await page.keyboard.press("Control+f");
  41  |   await page.locator('.cm-search input[name="search"]').fill("word");
  42  |   await expect(page.locator(".search-count")).toHaveText("3 处匹配");
  43  | });
  44  | 
  45  | test("long document renders in a worker and keeps typing responsive", async ({ page }) => {
  46  |   const content = page.getByTestId("editor").locator(".cm-content");
  47  |   await content.click();
  48  |   await page.keyboard.press("Control+a");
  49  |   const text = "# Long document\n\n" + Array.from({ length: 5000 }, (_, i) => `line ${i} 中文 text`).join("\n");
  50  |   const start = Date.now();
  51  |   await content.evaluate((element, text) => {
  52  |     const data = new DataTransfer();
  53  |     data.setData("text/plain", text);
  54  |     element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  55  |   }, text);
  56  |   await expect(page.getByTestId("preview").locator("h1")).toHaveText("Long document", { timeout: 15000 });
  57  |   console.log(`P0 5000-line preview: ${Date.now() - start} ms`);
  58  |   await page.keyboard.insertText("END");
  59  |   await expect(content).toContainText("END");
  60  |   await expect(page.getByTestId("preview")).toContainText("END", { timeout: 15000 });
  61  | });
  62  | 
  63  | test("outline follows scrolling and panels can be collapsed independently", async ({ page }) => {
  64  |   const content = page.getByTestId("editor").locator(".cm-content");
  65  |   await content.click();
  66  |   await page.keyboard.press("Control+a");
  67  |   await page.keyboard.insertText("# First\n\n" + "paragraph\n\n".repeat(45) + "# Last\n\nend");
  68  |   await expect(page.getByTestId("outline-item-1")).toHaveText("Last");
  69  |   await page.getByTestId("preview").evaluate(element => { element.scrollTop = element.scrollHeight; });
  70  |   await expect(page.getByTestId("outline-item-1")).toHaveAttribute("aria-current", "location");
> 71  |   await page.getByRole("button", { name: "文件树", exact: true }).click();
      |                                                                ^ Error: locator.click: Test timeout of 30000ms exceeded.
  72  |   await expect(page.getByRole("navigation", { name: "文件树" })).toBeHidden();
  73  |   await expect(page.getByTestId("outline-item-1")).toBeVisible();
  74  |   await page.getByRole("button", { name: "大纲", exact: true }).click();
  75  |   await expect(page.locator(".sidebar")).toBeHidden();
  76  | });
  77  | 
  78  | test("format shortcuts and view shortcut work", async ({ page }) => {
  79  |   const content = page.getByTestId("editor").locator(".cm-content");
  80  |   await content.click();
  81  |   await page.keyboard.press("Control+a");
  82  |   await page.keyboard.insertText("word");
  83  |   await page.keyboard.press("Control+a");
  84  |   await page.keyboard.press("Control+b");
  85  |   await expect(content).toContainText("**word**");
  86  |   await page.keyboard.press("Control+\\");
  87  |   await expect(page.getByTestId("editor")).toBeHidden();
  88  |   await page.keyboard.press("Control+\\");
  89  |   await expect(page.getByTestId("preview")).toHaveCount(0);
  90  |   await expect(page.getByTestId("editor")).toBeVisible();
  91  | });
  92  | 
  93  | test("rename requires confirmation and can be cancelled", async ({ page }) => {
  94  |   await page.getByTestId("tree-rename-README.md").click();
  95  |   await page.getByTestId("tree-rename-input").fill("renamed.md");
  96  |   await page.getByTestId("tree-rename-input").press("Enter");
  97  |   await expect(page.getByRole("alertdialog")).toContainText("确认重命名");
  98  |   await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  99  |   await page.getByRole("button", { name: "取消", exact: true }).click();
  100 |   await expect(page.getByTestId("tree-item-README.md")).toBeVisible();
  101 |   await expect(page.getByTestId("tree-item-renamed.md")).toHaveCount(0);
  102 | });
  103 | 
  104 | test("cross-file anchors and modified-time sorting", async ({ page }) => {
  105 |   await page.getByTestId("new-file").click();
  106 |   await page.getByTestId("tree-create-input").fill("target page.md");
  107 |   await page.getByTestId("tree-create-input").press("Enter");
  108 |   const content = page.getByTestId("editor").locator(".cm-content");
  109 |   await content.click();
  110 |   await page.keyboard.insertText("# Start\n\n" + "paragraph\n\n".repeat(35) + "# Destination\n\nend");
  111 |   await page.keyboard.press("Control+s");
  112 |   await page.getByTestId("tree-item-README.md").click();
  113 |   await content.click();
  114 |   await page.keyboard.press("Control+a");
  115 |   await page.keyboard.insertText("[jump](target%20page.md#destination)");
  116 |   await page.keyboard.press("Control+s");
  117 |   await page.getByTestId("preview").getByRole("link", { name: "jump" }).click();
  118 |   await expect(page.getByTestId("current-path")).toHaveText("target page.md");
  119 |   await expect(page.getByTestId("outline-item-1")).toHaveAttribute("aria-current", "location");
  120 |   await page.getByLabel("文件排序").selectOption("modified");
  121 |   const names = await page.locator('[data-testid^="tree-item-"]').allTextContents();
  122 |   expect(names.findIndex(name => name.includes("README.md"))).toBeLessThan(names.findIndex(name => name.includes("target page.md")));
  123 | });
  124 | 
```