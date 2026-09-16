/**
 * Markdown → 安全 HTML（R-16 / R-17 / R-19 / R-20 / R-21 / R-37）。
 *
 * 为什么不用 `markdown-it` 一步出 HTML：本项目要长期养（需求文档已定 AST 路线），
 * 保留 AST 才能接 TOC、脚注、双链等后续能力，而且"净化"必须作用在**节点树**上而不是字符串上。
 *
 * 管线顺序（顺序本身是安全约定，改动前先想清楚）：
 *   remark-parse            源码 → mdast
 *   remark-gfm              GFM：表格、任务列表、删除线、自动链接
 *   remark-math             数学：`$…$` 行内、`$$…$$` 块级（R-37）
 *   remark-rehype           mdast → hast；allowDangerousHtml 让文档里的内联 HTML 进入树
 *   rehype-raw              把 raw 节点解析成真实节点（**只有这一步之后，内联 HTML 才可被过滤**）
 *   rehype-katex            LaTeX → KaTeX 排版产物（生成大量 span 与 MathML）
 *   rehype-slug             给标题加 id，供页内 #锚点跳转
 *   rehype-highlight        代码高亮（lowlight，全部本地打包，满足 NFR-02 离线）
 *   rehypeBlockRemoteImages 远程图片不自动加载
 *   rehypeWrapTables        表格套滚动容器
 *   rehype-scrub-styles     KaTeX 需要 style，这里把非公式元素的 style 清掉、公式的做属性白名单
 *   rehype-sanitize         **白名单净化，必须是最后一步**（R-20）
 *   rehype-stringify        hast → HTML 字符串
 *
 * 关于 `allowDangerousHtml`：它本身不安全，**必须**与 `rehype-raw` + `rehype-sanitize` 一起用。
 * 只打开它而不加 `rehype-raw` 时，raw 节点会绕过净化被原样输出——那才是真正的漏洞。
 * 本文件三者齐备，且 `render.test.ts` 里有专门的注入用例盯着。
 *
 * 关于 KaTeX 与净化（R-37 的关键约束）：KaTeX 依赖**行内 style** 排版（height/margin/top/…），
 * 也依赖 MathML 标签，默认白名单两者都不放行——直接接上去公式会被剥成残骸。
 * 处理办法是"放行 + 收紧"：白名单放行 MathML 与 style，再由 `rehypeScrubKatexStyles`
 * 把非公式元素的 style 整个删掉、公式元素的 style 限定在 KaTeX 实际用到的属性上。
 * 顺序上它必须在 sanitize **之前**，否则净化之后就没有收窄的机会了。
 */

import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

/**
 * 标题 id 的前缀。
 *
 * 净化会用它给文档里的 id/name 加前缀，防止文档内容覆盖宿主页面的 DOM id（DOM clobbering）。
 * 代价是 `#foo` 在页面里实际是 `id="user-content-foo"`，页内跳转要按前缀找。
 */
export const HEADING_ID_PREFIX = "user-content-";

/**
 * KaTeX 用到的 MathML 标签（据 katex 实际输出枚举，不是照抄规范全集——
 * 白名单越窄越安全，漏了某个极少见的构造时再补）。
 */
const MATHML_TAGS = [
  "math",
  "semantics",
  "annotation",
  "annotation-xml",
  "mrow",
  "mi",
  "mn",
  "mo",
  "mtext",
  "mspace",
  "ms",
  "msup",
  "msub",
  "msubsup",
  "mfrac",
  "msqrt",
  "mroot",
  "mstyle",
  "mpadded",
  "mphantom",
  "menclose",
  "mover",
  "munder",
  "munderover",
  "mmultiscripts",
  "mprescripts",
  "none",
  "mtable",
  "mtr",
  "mtd",
];

/** MathML 元素上需要放行的属性 */
const MATHML_ATTRIBUTES = ["className", "style", "ariaHidden", "xmlns", "display", "encoding", "mathvariant"];

/**
 * 净化白名单：基于 `rehype-sanitize` 默认 schema（对齐 GitHub 的规则）做**最小扩展**。
 *
 * 为什么要扩展：默认规则下 `span` 不允许任何属性、标题不允许 `id`，
 * 于是「代码高亮的 `hljs-*` 类名」与「页内锚点」会**静默失效**——
 * 页面看起来正常，样式和跳转却不生效，属于很难发现的问题。
 * R-37 的 KaTeX 同理：不放行 MathML 与 style，公式会被剥成残骸。
 */
const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), ...MATHML_TAGS],
  attributes: {
    ...defaultSchema.attributes,
    // 高亮 span 放行 hljs / 占位类名 / KaTeX 类名与内部类名。
    // 真正的收窄在 rehypeScrubKatexStyles：公式子树内的类名原样保留（KaTeX 排版依赖它们），
    // 子树外只留 hljs / md-blocked-image——写在 schema 里的正则做不到"按祖先判断"。
    span: ["className", "style", "ariaHidden"],
    // 页内跳转依赖标题 id（R-19）
    h1: ["id"],
    h2: ["id"],
    h3: ["id"],
    h4: ["id"],
    h5: ["id"],
    h6: ["id"],
    // 默认 schema 不放行 img 的 alt——那会让所有图片失去替代文本，直接伤到可访问性。
    // alt / title 都不参与执行，放行是安全的。
    img: [...(defaultSchema.attributes?.img ?? []), "alt", "title"],
    // markdown 的 `[文字](url "标题")` 会生成 title，丢掉就少了原生提示
    a: [...(defaultSchema.attributes?.a ?? []), "title"],
    // 表格滚动容器（见 rehypeWrapTables）
    div: [["className", /^table-scroll$/]],
    // MathML：KaTeX 的语义层（辅助技术读的是这一层）
    ...Object.fromEntries(MATHML_TAGS.map((tag) => [tag, MATHML_ATTRIBUTES])),
  },
  // img 的 src：默认 schema 只放行 http/https，
  // 而我们要放行 `data:`（浏览器预览模式的内联图）与自定义协议 `mdasset:`
  // （Tauri 形态的工作区图片，R-18）。两者都不产生外部网络请求。
  protocols: {
    ...defaultSchema.protocols,
    src: ["http", "https", "data", "mdasset"],
  },
  clobberPrefix: HEADING_ID_PREFIX,
} as typeof defaultSchema;

/**
 * KaTeX 实际会用到的 style 属性白名单（来自对 katex 输出的实测枚举）。
 * 只放这些，避免行内 style 变成任意 CSS 的入口（例如 position:fixed 盖住界面）。
 */
export const KATEX_STYLE_PROPERTIES = new Set([
  "border-bottom-width",
  "font-size",
  "height",
  "left",
  "margin-left",
  "margin-right",
  "min-width",
  "padding-left",
  "padding-right",
  "position",
  "right",
  "top",
  "vertical-align",
  "width",
]);

/** 值里出现这些一律丢弃（KaTeX 在 trust:false 下本不该产生它们，属纵深防御） */
const UNSAFE_STYLE_VALUE = /url\s*\(|expression\s*\(|javascript:|@import|\\/i;

/** 收窄一条 style：只留下白名单属性且值安全的声明 */
export function scrubStyleValue(value: string): string | null {
  const declarations = value
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const index = part.indexOf(":");
      if (index === -1) return null;
      return { property: part.slice(0, index).trim().toLowerCase(), value: part.slice(index + 1).trim() };
    })
    .filter((decl): decl is { property: string; value: string } => decl !== null)
    .filter((decl) => KATEX_STYLE_PROPERTIES.has(decl.property))
    .filter((decl) => !UNSAFE_STYLE_VALUE.test(decl.value));

  if (declarations.length === 0) return null;
  return declarations.map((decl) => `${decl.property}: ${decl.value}`).join("; ");
}

/** 元素是否是 KaTeX 的根（`.katex` / `.katex-display`）或 MathML */
function isKatexRoot(node: Record<string, unknown>): boolean {
  const tagName = typeof node.tagName === "string" ? node.tagName : "";
  if (MATHML_TAGS.includes(tagName)) return true;
  const properties = node.properties as Record<string, unknown> | undefined;
  const className = properties?.className;
  return Array.isArray(className) && className.some((name) => String(name).startsWith("katex"));
}

/** 非公式元素允许保留的类名（高亮与占位图） */
const NON_KATEX_CLASS = /^(hljs(-|$)|md-blocked-image)/;

/**
 * KaTeX 与净化的交界处理，放在 sanitize **之前**：
 *
 * - **公式子树内**：KaTeX 的排版同时依赖行内 `style` 与内部类名（`mord` / `strut` / `vlist-t`…），
 *   这些必须原样保留，否则公式会错位甚至只剩骨架。只对 style 做属性白名单收窄。
 * - **公式子树外**：`style` 整个删掉、类名只留高亮与占位图——
 *   否则文档里随手写个 `style="position:fixed;inset:0"` 就能盖住整个界面。
 *
 * 判断"在不在公式里"必须**沿祖先链传递**：KaTeX 只有最外层带 `katex` 类，
 * 内部的 `strut`/`mord` 等元素本身不带任何 katex 前缀——
 * 早期版本按元素自身类名判断，结果把公式内部的 style 全删了（公式直接排版错乱）。
 */
function rehypeScrubKatexStyles() {
  return (tree: unknown): void => {
    const scrub = (node: Record<string, unknown>, insideKatex: boolean): void => {
      const properties = node.properties as Record<string, unknown> | undefined;
      const tagName = typeof node.tagName === "string" ? node.tagName : "";
      const self = insideKatex || isKatexRoot(node);
      const isMathML = MATHML_TAGS.includes(tagName);

      if (properties !== undefined) {
        if (self) {
          if (typeof properties.style === "string") {
            const scrubbed = scrubStyleValue(properties.style);
            if (scrubbed === null) delete properties.style;
            else properties.style = scrubbed;
          }
        } else {
          delete properties.style;
          // 类名只对 span 收窄：span 是 KaTeX 与高亮的载体，
          // 而 code/li/ul 的类名（language-*、task-list-item…）由 schema 管，
          // 在这里一并过滤会误伤 R-16 的语言类名。
          if (tagName === "span") {
            const className = properties.className;
            if (Array.isArray(className)) {
              const kept = className.filter((name) => NON_KATEX_CLASS.test(String(name)));
              if (kept.length === 0) delete properties.className;
              else properties.className = kept;
            }
          }
        }
      }

      const children = node.children;
      if (!Array.isArray(children)) return;
      for (const child of children) {
        if (typeof child !== "object" || child === null) continue;
        const record = child as Record<string, unknown>;
        // MathML 子树整体视为公式内容
        scrub(record, self || isMathML);
      }
    };

    scrub(tree as Record<string, unknown>, false);
  };
}

/** 是否带协议（相对路径不算，如 `docs/a.md`、`./img/x.png`） */
function hasScheme(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url);
}

/**
 * 极小的树遍历，避免为此引入 `unist-util-visit` 这个未声明的传递依赖。
 * （能 import 到不代表可以 import——依赖清单要自己声明。）
 */
function walk(node: unknown, visit: (node: Record<string, unknown>) => void): void {
  if (typeof node !== "object" || node === null) return;
  const record = node as Record<string, unknown>;
  visit(record);
  const children = record.children;
  if (Array.isArray(children)) {
    for (const child of children) walk(child, visit);
  }
}

/**
 * 禁止远程图片自动加载。
 *
 * 需求文档风险表明确要求「图片仅从工作区读取，禁止远程自动加载」：打开一份不可信文档时，
 * 自动请求远程图片等于把「本机打开了这份文档」泄露给第三方，也会拖慢首屏。
 * 这里把远程图（含 `data:`）替换成一段占位文字，`alt` 保留下来方便判断少了什么。
 */
function rehypeBlockRemoteImages() {
  return (tree: unknown): void => {
    walk(tree, (node) => {
      if (node.type !== "element" || node.tagName !== "img") return;

      const properties = (node.properties ?? {}) as Record<string, unknown>;
      const src = properties.src;
      if (typeof src !== "string" || !hasScheme(src)) return;
      // `data:` 不产生任何网络请求，而且**我们自己的图片解析器就用它**
      // （浏览器预览模式的资源就是内联 data URL），不能拦。
      if (/^data:/i.test(src)) return;

      const alt = properties.alt;
      node.tagName = "span";
      node.properties = { className: ["md-blocked-image"], title: src };
      node.children = [
        {
          type: "text",
          value:
            typeof alt === "string" && alt !== "" ? `远程图片未加载（${alt}）` : "远程图片未加载",
        },
      ];
    });
  };
}

/**
 * 给每个表格套一层滚动容器（R-17：宽表格横向滚动、表头吸顶）。
 *
 * 为什么要动树：Markdown 没有表达"表格容器"的语法，而 CSS 也无法给 `table` 凭空加父元素。
 * 若直接把 `overflow-x` 放在表格上，`display: table` 会失效、列宽计算全乱；
 * 若放在预览容器上，则整篇文章一起横向滚动（连段落都被拖走），体验明显更差。
 * 所以在这一层补上容器，并在样式里让表头相对该容器吸顶。
 */
function rehypeWrapTables() {
  return (tree: unknown): void => {
    const wrap = (node: Record<string, unknown>): void => {
      const children = node.children;
      if (!Array.isArray(children)) return;

      for (let index = 0; index < children.length; index += 1) {
        const child = children[index] as Record<string, unknown> | null;
        if (child === null || typeof child !== "object") continue;

        if (child.type === "element" && child.tagName === "table") {
          children[index] = {
            type: "element",
            tagName: "div",
            properties: { className: ["table-scroll"] },
            children: [child],
          };
          // 关键：包完就跳过，不能再走进刚创建的容器——
          // 否则容器的孩子仍是同一个 table，会被反复包成无限嵌套。
          // （表格里也不会再有表格，跳过不丢东西。）
          continue;
        }

        wrap(child);
      }
    };

    wrap(tree as Record<string, unknown>);
  };
}

/**
 * 把工作区内的相对路径图片换成**可加载的 URL**（R-18）。
 *
 * 解析器由调用方注入（见 `RenderOptions.imageSrc`），理由：渲染层不该知道
 * "工作区在哪、用什么协议取图"——那是存储层的事。渲染层只负责把"文档里的写法"
 * 交给一个纯函数，拿回一个 URL 或 null。
 *
 * 三类 src 分得很清楚：
 *   - **带协议的**（http/https/data:）不动：远程图片由 `rehypeBlockRemoteImages` 处理（R-20），
 *     `data:` 是安全的（不产生网络请求）；
 *   - **相对路径**：交给解析器；解析成功就替换，失败**保持原样**——
 *     浏览器会加载失败，界面统一显示占位（R-18 要求的"加载失败显示占位"），
 *     这比在渲染层伪造一个占位元素更诚实：源码里写的什么，失败时也照实提示什么。
 *   - 解析器返回的 URL 若与原文相同（内联 data URL 等），不做无谓赋值。
 */
function rehypeWorkspaceImages() {
  return (tree: unknown, file: { data?: Record<string, unknown> }): void => {
    const resolver = file.data?.imageSrc;
    if (typeof resolver !== "function") return;
    const resolve = resolver as (src: string) => string | null;

    walk(tree, (node) => {
      if (node.tagName !== "img") return;
      const properties = (node.properties ?? {}) as Record<string, unknown>;
      const src = properties.src;
      if (typeof src !== "string" || src === "" || hasScheme(src)) return;

      // Markdown 里写 `![x](我 的图.png)` 时，src 可能是百分号编码的；
      // 解码后再交给解析器，避免把 `%20` 当成文件名的一部分。
      let decoded = src;
      try {
        decoded = decodeURIComponent(src);
      } catch {
        decoded = src;
      }

      const resolved = resolve(decoded);
      if (typeof resolved === "string" && resolved !== src) properties.src = resolved;
    });
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  // trust: false —— 禁止 \href / \htmlClass / \includegraphics 等"能写进 DOM 的"宏，
  // 这是 KaTeX 自带的安全开关，必须保持关闭；throwOnError: false 让错误公式降级成红色片段
  .use(rehypeKatex, { trust: false, throwOnError: false, strict: false })
  .use(rehypeSlug)
  // ignoreMissing：文档里写了不认识的语言时要照常显示，不能抛错把整篇预览打掉
  .use(rehypeHighlight, { detect: false, ignoreMissing: true })
  // 顺序很重要：**先**拦远程图片（处理文档里原本写的 http(s)），**再**重写工作区相对路径。
  // 反过来的话，重写产生的 `mdasset://` 会被拦截器当成"远程图片"替换成占位——
  // 这个 bug 是被 render.test.ts 抓出来的。
  .use(rehypeBlockRemoteImages)
  .use(rehypeWorkspaceImages)
  .use(rehypeWrapTables)
  .use(rehypeScrubKatexStyles)
  .use(rehypeSanitize, schema)
  .use(rehypeStringify);

/** 渲染选项（每次调用传入，插件通过 vfile 的 data 读取，避免为每种上下文重建管线） */
export interface RenderOptions {
  /** 工作区内图片的 URL 解析器（R-18）；不传则相对图片保持原样 */
  imageSrc?: (src: string) => string | null;
}

/** 把 Markdown 渲染成**已经过白名单净化**的 HTML 片段。 */
export function renderMarkdown(source: string, options: RenderOptions = {}): string {
  if (source.trim() === "") return "";
  return String(processor.processSync({ value: source, data: { imageSrc: options.imageSrc } }));
}

/** 转义成可安全放进 `[id="..."]` 选择器的形式（不依赖 `CSS.escape`，jsdom 下更稳） */
function escapeAttributeValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * 把锚点归一成可读文本。
 *
 * 渲染后的 `href` 里非 ASCII 是百分号编码的（`#用法` → `#%E7%94%A8%E6%B3%95`），
 * 直接把它显示给用户会很难认，所以解码后只保留 `#` 后面的部分。
 */
export function normalizeAnchor(href: string): string {
  const raw = href.trim().replace(/^#/, "");
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * 把 `#foo` 解析成文档里真实存在的元素。
 *
 * 因为净化会给 id 加 `user-content-` 前缀，直接找 `foo` 是找不到的；
 * 但文档里也可能手写了带前缀的 id，所以两种都试。
 */
export function resolveAnchor(container: ParentNode, anchor: string): Element | null {
  const raw = normalizeAnchor(anchor);
  if (raw === "") return null;

  for (const id of [HEADING_ID_PREFIX + raw, raw]) {
    const found = container.querySelector(`[id="${escapeAttributeValue(id)}"]`);
    if (found) return found;
  }
  return null;
}
