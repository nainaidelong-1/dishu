/**
 * Markdown 渲染管线测试。
 *
 * 分两组，动机不同：
 *
 * 1. **功能组**：确认标题、列表、代码块、链接、表格、任务列表这些"打开 md 看到的东西"
 *    真的被渲染成了对应标签——这是本次修复的目标本身。
 * 2. **安全组**（R-20）：确认注入手法被净化掉。这一组是**不变量**，
 *    任何人改动管线顺序或白名单后都必须继续通过。
 *
 * 还有一类容易漏的：**样式依赖的类名是否活下来**。净化默认会剥掉 `span` 的所有属性，
 * 若没人测，"高亮类名被剥掉"这件事在页面上看不出来（代码照样显示，只是没颜色），
 * 直到很久以后才被发现。所以这里专门断言 `hljs-*` 存在。
 */

import { describe, expect, it } from "vitest";

import {
  HEADING_ID_PREFIX,
  normalizeAnchor,
  renderMarkdown,
  resolveAnchor,
  scrubInlineTextStyleValue,
  scrubStyleValue,
} from "./render";

describe("renderMarkdown · 基础语法", () => {
  it("预览文本与区块携带净化后保留的源码区间（R-40）", () => {
    const html = renderMarkdown("# 标题\n\n一段**加粗文字**。\n\n> 引用");

    expect(html).toContain('data-source-start="');
    expect(html).toContain('data-block-start="');
    expect(html).toContain('data-editable="true"');
    expect(html).toContain('data-edit-kind="heading"');
    expect(html).toContain('data-edit-kind="quote"');
    expect(html).toContain('class="md-source-text"');
  });

  it("空表格单元格也允许编辑且源码区间不含单元格分隔符（R-41）", () => {
    const source = "| 有内容 |   |\n|---|---|\n| x | y |";
    const host = document.createElement("div");
    host.innerHTML = renderMarkdown(source);
    const emptyCell = host.querySelector<HTMLTableCellElement>("thead th:nth-child(2)");
    expect(emptyCell?.getAttribute("data-editable")).toBe("true");
    const from = Number(emptyCell?.getAttribute("data-edit-start"));
    const to = Number(emptyCell?.getAttribute("data-edit-end"));
    expect(source.slice(from, to)).not.toContain("|");
  });

  it("标题渲染为 h1~h6，并带上可供跳转的 id", () => {
    const html = renderMarkdown("# 一级\n\n## 二级\n\n### 三级");
    expect(html).toContain("<h1");
    expect(html).toContain(">一级</span></h1>");
    expect(html).toContain(">二级</span></h2>");
    expect(html).toContain(">三级</span></h3>");
    // 净化会加 clobber 前缀，所以断言的是"带前缀的 id 存在"，而不是裸 id
    expect(html).toContain(`id="${HEADING_ID_PREFIX}`);
  });

  it("有序与无序列表", () => {
    expect(renderMarkdown("- a\n- b")).toMatch(/<ul>[\s\S]*<li[^>]*>.*?>a<\/span><\/li>/);
    expect(renderMarkdown("1. a\n2. b")).toMatch(/<ol>[\s\S]*<li[^>]*>.*?>a<\/span><\/li>/);
  });

  it("嵌套列表", () => {
    const html = renderMarkdown("- a\n  - b");
    expect((html.match(/<ul/g) ?? []).length).toBe(2);
  });

  it("任务列表渲染为勾选框，且未勾选的不带 checked", () => {
    const html = renderMarkdown("- [x] 已做\n- [ ] 未做");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("checked");
    // 两个 checkbox，其中只有一个 checked
    expect((html.match(/checked/g) ?? []).length).toBe(1);
  });

  it("代码块：保留语言类名，并且高亮类名没有被净化剥掉", () => {
    const html = renderMarkdown("```ts\nconst a: number = 1;\n```");
    expect(html).toMatch(/<pre\b/);
    expect(html).toContain("language-ts");
    // 关键断言：span 上的 hljs-* 必须活下来（默认白名单会把它们剥掉）
    expect(html).toMatch(/class="hljs-[a-z-]+"/);
  });

  it("不认识的语言不能让整篇渲染失败", () => {
    expect(() => renderMarkdown("```这不是语言\nx\n```")).not.toThrow();
    expect(renderMarkdown("```这不是语言\nx\n```")).toMatch(/<pre\b/);
  });

  it("行内代码", () => {
    expect(renderMarkdown("用 `npm run verify` 校验")).toContain(">npm run verify</code>");
  });

  it("链接保留 href 与 title", () => {
    const html = renderMarkdown('[文档](https://example.com "标题")');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('title="标题"');
  });

  it("GFM 自动链接裸网址", () => {
    expect(renderMarkdown("见 https://example.com")).toContain('href="https://example.com"');
  });

  it("表格（R-17 的标签基础）", () => {
    const html = renderMarkdown("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(html).toContain("<table>");
    expect(html).toContain(">a</span></th>");
    expect(html).toContain(">1</span></td>");
  });

  it("表格列对齐信息保留", () => {
    expect(renderMarkdown("| a |\n|:--|\n| 1 |")).toContain("align");
  });

  it("删除线与引用块", () => {
    expect(renderMarkdown("~~删了~~")).toContain("<del><span class=\"md-source-text\" data-source-start=\"2\" data-source-end=\"4\">删了</span></del>");
    expect(renderMarkdown("> 引用")).toContain("<blockquote data-block-start=");
  });

  it("分割线与换行", () => {
    expect(renderMarkdown("---")).toContain("<hr>");
  });

  it("文档里的内联 HTML 会被保留（走白名单过滤，而不是整段丢弃）", () => {
    const html = renderMarkdown('文字 <b>加粗</b> 与 <br> 换行');
    expect(html).toContain("<b><span class=\"md-source-text\" data-source-start=\"6\" data-source-end=\"8\">加粗</span></b>");
    expect(html).toContain("<br>");
  });

  it("空内容返回空串，不产生无意义的空标签", () => {
    expect(renderMarkdown("")).toBe("");
    expect(renderMarkdown("   \n  ")).toBe("");
  });
});

describe("renderMarkdown · 安全（R-20：这些是不变量）", () => {
  it("script 标签被剥掉", () => {
    const html = renderMarkdown('正常文字\n\n<script>alert("xss")</script>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert");
  });

  it("事件处理器属性被剥掉（图片 onerror 注入）", () => {
    const html = renderMarkdown('<img src="x" onerror="alert(1)">');
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("alert");
  });

  it("javascript: 协议被剥掉", () => {
    const html = renderMarkdown("[点我](javascript:alert(1))");
    expect(html).not.toContain("javascript:");
  });

  it("data:text/html 链接被剥掉", () => {
    const html = renderMarkdown("[点我](data:text/html,<script>alert(1)</script>)");
    expect(html).not.toContain("data:text/html");
    expect(html).not.toContain("<script");
  });

  it("iframe / object / form 等标签整体不在白名单内", () => {
    const html = renderMarkdown('<iframe src="https://evil.test"></iframe>\n\n<form action="/x"></form>');
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("<form");
  });

  it("style 属性与 style 标签被剥掉", () => {
    const html = renderMarkdown('<style>body{display:none}</style>\n\n<div style="position:fixed">x</div>');
    expect(html).not.toContain("<style");
    expect(html).not.toContain("position:fixed");
  });

  it("文档里手写的 id 会被加前缀，防止覆盖宿主页面的 DOM id", () => {
    const html = renderMarkdown('<h1 id="root">假标题</h1>');
    expect(html).toContain(`id="${HEADING_ID_PREFIX}root"`);
    expect(html).not.toContain('id="root"');
  });
});

describe("renderMarkdown · 图片策略", () => {
  it("相对路径图片照常输出（工作区内图片由原生层负责，见 R-18）", () => {
    const html = renderMarkdown("![图](./assets/a.png)");
    expect(html).toContain("<img");
    expect(html).toContain('src="./assets/a.png"');
    expect(html).toContain('alt="图"');
  });

  it("远程图片不加载，替换为占位文字并保留 alt 信息", () => {
    const html = renderMarkdown("![远程图](https://example.com/a.png)");
    expect(html).not.toContain("<img");
    expect(html).toContain("md-blocked-image");
    expect(html).toContain("远程图");
    // 地址只留在 title 里，不产生任何请求
    expect(html).toContain('title="https://example.com/a.png"');
  });

  it("data: 图片放行——它不产生网络请求，而浏览器预览模式的内联图就靠它（R-18）", () => {
    const html = renderMarkdown("![x](data:image/png;base64,AAAA)");
    expect(html).toContain("<img");
    expect(html).toContain("src=\"data:image/png;base64,AAAA\"");
    expect(html).not.toContain("md-blocked-image");
  });
});

describe("resolveAnchor", () => {
  const container = (() => {
    const root = document.createElement("div");
    root.innerHTML = '<h2 id="user-content-用法">用法</h2><h2 id="裸id">裸</h2>';
    return root;
  })();

  it("按下标前缀找到净化后的标题", () => {
    expect(resolveAnchor(container, "#用法")?.textContent).toBe("用法");
  });

  it("文档里手写的不带前缀 id 也能找到", () => {
    expect(resolveAnchor(container, "#裸id")?.textContent).toBe("裸");
  });

  it("找不到时返回 null，而不是抛错", () => {
    expect(resolveAnchor(container, "#不存在")).toBeNull();
    expect(resolveAnchor(container, "#")).toBeNull();
  });

  it("URL 编码的锚点能解码后查找", () => {
    expect(resolveAnchor(container, `#${encodeURIComponent("用法")}`)?.textContent).toBe("用法");
  });
});

describe("normalizeAnchor", () => {
  it("去掉 # 并解码百分号编码（渲染后的 href 里非 ASCII 就是这个形态）", () => {
    expect(normalizeAnchor("#用法")).toBe("用法");
    expect(normalizeAnchor(`#${encodeURIComponent("用法")}`)).toBe("用法");
  });

  it("空锚点与非法编码不抛错", () => {
    expect(normalizeAnchor("#")).toBe("");
    expect(() => normalizeAnchor("#%E4%B8")).not.toThrow();
  });
});

describe("数学公式（R-37）", () => {
  it("行内公式渲染成 KaTeX 产物，而不是保留原始 $…$", () => {
    const html = renderMarkdown("质能关系是 $E = mc^2$，很简洁。");

    expect(html).toContain("katex");
    expect(html).toContain("<math");
    expect(html).toContain('title="双击编辑此公式"');
    // 原始写法不应作为文本露出
    expect(html).not.toContain("$E = mc^2$");
  });

  it("块级公式渲染成 display 模式（独占一行、可横向滚动）", () => {
    const html = renderMarkdown("$$\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n$$");

    expect(html).toContain("katex-display");
    expect(html).toContain("<math");
  });

  it("识别 TeX 的行内与块级定界符", () => {
    const source = String.raw`行内是 \(P_{\mathrm{flex}}(t)\)。

\[
P_{\mathrm{flex}}(t)
= P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
= P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t) + P_{\mathrm{TSTI}}(t)
\]`;
    const html = renderMarkdown(source);

    expect(html.match(/class="[^"]*katex-display/g)).toHaveLength(1);
    expect(html.match(/class="[^"]*katex"/g)).toHaveLength(2);
    expect(html).toContain("application/x-tex");
  });

  it("从无定界符的明显变量和独立多行等式中识别公式", () => {
    const html = renderMarkdown([
      "变量 P_{\\mathrm{flex}}(t) 和 x_i 可直接排版。",
      "",
      "P_{\\mathrm{flex}}(t) = P_{\\mathrm{IDC}}(t) - P_{\\mathrm{ST}}(t)",
      "= P_{\\mathrm{GLB}}(t) + P_{\\mathrm{BWS}}(t)",
      "+ P_{\\mathrm{TSTI}}(t)",
    ].join("\n"));

    expect(html.match(/class="[^"]*katex-display/g)).toHaveLength(1);
    expect(html.match(/class="[^"]*katex"/g)).toHaveLength(3);
  });

  it("公式块与前后 Markdown 段落并存时仍独立识别", () => {
    const source = String.raw`行内公式 \(P_{\mathrm{flex}}(t)\)。

\[
P_{\mathrm{flex}}(t)
= P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
= P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t) + P_{\mathrm{TSTI}}(t)
\]

无定界符变量 x_i，链接 [目标](https://example.com/x_k)。

P_{\mathrm{flex}}(t) = P_{\mathrm{IDC}}(t) - P_{\mathrm{ST}}(t)
= P_{\mathrm{GLB}}(t) + P_{\mathrm{BWS}}(t)
+ P_{\mathrm{TSTI}}(t)`;
    const html = renderMarkdown(source);

    expect(html.match(/class="[^"]*katex-display/g)).toHaveLength(2);
    expect(html.match(/class="[^"]*katex"/g)).toHaveLength(4);
    expect(html).toContain("https://example.com/x_k");
  });

  it("单字母、普通等号文本、代码和链接地址不触发推断", () => {
    const html = renderMarkdown([
      "变量 x，普通写法 a=b，文件夹 folder_name，代码 `x_i`，链接 [打开](https://example.com/x_i)。",
      "",
      "```text",
      String.raw`\[`,
      "x_i = y_i",
      String.raw`\]`,
      "```",
    ].join("\n"));

    expect(html).not.toContain("katex");
    expect(html).toContain('href="https://example.com/x_i"');
  });

  it("表格单元格内的明显变量也能排版", () => {
    const html = renderMarkdown("| 变量 |\n|---|\n| x_i | ");

    expect(html).toContain("katex");
  });

  it("MathML 语义层被保留——净化没把它剥掉（否则公式会被读屏软件忽略）", () => {
    const html = renderMarkdown("$a^2 + b^2 = c^2$");

    expect(html).toContain("<semantics>");
    expect(html).toContain("<annotation");
    expect(html).toContain("application/x-tex");
  });

  it("公式依赖的行内 style 与内部类名都存活（否则公式会排版错乱）", () => {
    const html = renderMarkdown("$\\frac{a}{b}$");

    // KaTeX 的内部类名（mord / strut / vlist-t…）不带 katex 前缀，
    // 早期实现按元素自身类名判断"是否公式"，把这些类名与 style 一起剥掉了
    expect(html).toMatch(/class="[^"]*mord/);
    expect(html).toMatch(/style="[^"]*height:\s*[\d.]+em/);
  });

  it("错误公式降级成可读的错误片段，不抛错也不打掉整篇预览", () => {
    const html = renderMarkdown("前文\n\n$\\frac{1}{$\n\n后文");

    expect(html).toContain("katex-error");
    expect(html).toContain("前文");
    expect(html).toContain("后文");
  });

  it("货币写法确实会被当成公式——这是 $…$ 行内公式的已知代价，用 \\$ 转义", () => {
    // 记录现状而不是假装它不存在：`$5 与 $10` 会被 remark-math 当成行内公式。
    // 与 Typora 行为一致（都启用 $…$ 行内公式），需要写字面美元符号时用反斜杠转义。
    expect(renderMarkdown("价格 $5 与 $10 之间的差异")).toContain("katex");
    expect(renderMarkdown("价格 \\$5 与 \\$10 之间的差异")).not.toContain("katex");
  });

  it("\\href 这类可写进 DOM 的宏被 trust:false 挡住", () => {
    const html = renderMarkdown("$\\href{javascript:alert(1)}{点我}$");

    // KaTeX 在 trust:false 下不认识 \href，把它当普通命令渲染成**文本**
    // （源码只出现在 MathML 的 annotation 里，那是惰性内容）。
    // 所以真正要守的不变量是"不产出可点击链接"，而不是"字符串不存在"。
    expect(html).toContain("\\href");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("href=");
  });
});

describe("公式与净化的交界（R-20 在 R-37 上的延伸）", () => {
  it("非公式元素的行内 style 会被整个删掉", () => {
    const html = renderMarkdown('<span style="position:fixed;inset:0;background:#fff">盖住界面</span>');

    expect(html).not.toContain("style=");
    expect(html).toContain("盖住界面");
  });

  it("保留受限的字号与文字颜色，并删除其它 CSS 声明", () => {
    const html = renderMarkdown(
      '<span style="font-size:24px;color:light-dark(#0b57d0,#a8c7fa);position:fixed;background:url(https://evil.example/x)">强调</span>',
    );

    expect(html).toContain('font-size: 24px');
    expect(html).toMatch(/color: light-dark\(#0b57d0,\s*#a8c7fa\)/);
    expect(html).not.toContain("position:");
    expect(html).not.toContain("background:");
    expect(html).not.toContain("evil.example");
  });

  it("高亮与下划线语义标签可以安全保留", () => {
    const html = renderMarkdown("<mark>重点</mark>，<u>强调</u>");

    expect(html).toContain("<mark>");
    expect(html).toContain("重点</span></mark>");
    expect(html).toContain("<u>");
    expect(html).toContain("强调</span></u>");
  });

  it("冒充 katex 的元素：危险声明被剥掉，安全声明保留", () => {
    const html = renderMarkdown(
      '<span class="katex" style="height:1em;background:url(http://evil.example/x.png)">x</span>',
    );

    expect(html).toContain("height: 1em");
    expect(html).not.toContain("url(");
    expect(html).not.toContain("evil.example");
  });

  it("script / onerror 这类注入仍然被挡住（回归）", () => {
    const html = renderMarkdown('<script>window.x=1</script><img src=x onerror="window.x=1">');

    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
  });
});

describe("scrubStyleValue", () => {
  it("只保留白名单属性", () => {
    expect(scrubStyleValue("height: 1em; color: red; top: 0.2em")).toBe("height: 1em; top: 0.2em");
  });

  it("危险值与转义一律丢弃", () => {
    expect(scrubStyleValue("background: url(http://x/y.png)")).toBeNull();
    expect(scrubStyleValue("width: expression(alert(1))")).toBeNull();
    expect(scrubStyleValue('content: "\\\\"')).toBeNull();
  });

  it("全部被过滤时返回 null（调用方据此删除 style）", () => {
    expect(scrubStyleValue("color: red")).toBeNull();
    expect(scrubStyleValue("")).toBeNull();
  });
});

describe("scrubInlineTextStyleValue", () => {
  it("仅放行工具栏支持的字号和颜色", () => {
    expect(scrubInlineTextStyleValue("font-size: 24px; color: #0b57d0; position: fixed"))
      .toBe("font-size: 24px; color: #0b57d0");
    expect(scrubInlineTextStyleValue("font-size: 72px; color: url(javascript:alert(1))")).toBeNull();
  });
});

describe("工作区图片（R-18）", () => {
  const resolver = (src: string): string | null =>
    src === "assets/demo.png" ? "mdasset://localhost/assets/demo.png" : null;

  it("相对路径图片会被替换成解析出的 URL", () => {
    const html = renderMarkdown("![图](assets/demo.png)", { imageSrc: resolver });

    expect(html).toContain('src="mdasset://localhost/assets/demo.png"');
    expect(html).toContain('alt="图"');
  });

  it("解析不出时保留原始 src——加载失败由界面显示占位", () => {
    const html = renderMarkdown("![图](assets/missing.png)", { imageSrc: resolver });

    expect(html).toContain('src="assets/missing.png"');
  });

  it("百分号编码的路径先解码再交给解析器（中文/空格的图片名）", () => {
    const seen: string[] = [];
    renderMarkdown("![图](assets/%E5%9B%BE%201.png)", {
      imageSrc: (src) => {
        seen.push(src);
        return null;
      },
    });

    expect(seen).toEqual(["assets/图 1.png"]);
  });

  it("带协议的图片不交给解析器：远程仍被拦截，data: 原样保留", () => {
    const seen: string[] = [];
    const html = renderMarkdown("![远程](https://example.com/a.png)", {
      imageSrc: (src) => {
        seen.push(src);
        return "should-not-be-used";
      },
    });

    expect(seen).toEqual([]);
    expect(html).toContain("md-blocked-image");
    expect(html).not.toContain("<img");

    const inline = renderMarkdown("![内联](data:image/png;base64,AAAA)", { imageSrc: resolver });
    expect(inline).toContain("data:image/png;base64,AAAA");
  });

  it("不传解析器时保持旧行为（相对图片原样输出）", () => {
    expect(renderMarkdown("![图](assets/demo.png)")).toContain('src="assets/demo.png"');
  });
});
