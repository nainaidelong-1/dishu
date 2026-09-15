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

import { HEADING_ID_PREFIX, normalizeAnchor, renderMarkdown, resolveAnchor } from "./render";

describe("renderMarkdown · 基础语法", () => {
  it("标题渲染为 h1~h6，并带上可供跳转的 id", () => {
    const html = renderMarkdown("# 一级\n\n## 二级\n\n### 三级");
    expect(html).toContain("<h1");
    expect(html).toContain(">一级</h1>");
    expect(html).toContain(">二级</h2>");
    expect(html).toContain(">三级</h3>");
    // 净化会加 clobber 前缀，所以断言的是"带前缀的 id 存在"，而不是裸 id
    expect(html).toContain(`id="${HEADING_ID_PREFIX}`);
  });

  it("有序与无序列表", () => {
    expect(renderMarkdown("- a\n- b")).toMatch(/<ul>[\s\S]*<li>a<\/li>/);
    expect(renderMarkdown("1. a\n2. b")).toMatch(/<ol>[\s\S]*<li>a<\/li>/);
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
    expect(html).toContain("<pre>");
    expect(html).toContain("language-ts");
    // 关键断言：span 上的 hljs-* 必须活下来（默认白名单会把它们剥掉）
    expect(html).toMatch(/class="hljs-[a-z-]+"/);
  });

  it("不认识的语言不能让整篇渲染失败", () => {
    expect(() => renderMarkdown("```这不是语言\nx\n```")).not.toThrow();
    expect(renderMarkdown("```这不是语言\nx\n```")).toContain("<pre>");
  });

  it("行内代码", () => {
    expect(renderMarkdown("用 `npm run verify` 校验")).toContain("<code>npm run verify</code>");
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
    expect(html).toContain("<th>a</th>");
    expect(html).toContain("<td>1</td>");
  });

  it("表格列对齐信息保留", () => {
    expect(renderMarkdown("| a |\n|:--|\n| 1 |")).toContain("align");
  });

  it("删除线与引用块", () => {
    expect(renderMarkdown("~~删了~~")).toContain("<del>删了</del>");
    expect(renderMarkdown("> 引用")).toContain("<blockquote>");
  });

  it("分割线与换行", () => {
    expect(renderMarkdown("---")).toContain("<hr>");
  });

  it("文档里的内联 HTML 会被保留（走白名单过滤，而不是整段丢弃）", () => {
    const html = renderMarkdown('文字 <b>加粗</b> 与 <br> 换行');
    expect(html).toContain("<b>加粗</b>");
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

  it("data: 图片同样不加载", () => {
    const html = renderMarkdown("![x](data:image/png;base64,AAAA)");
    expect(html).not.toContain("<img");
    expect(html).toContain("md-blocked-image");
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
