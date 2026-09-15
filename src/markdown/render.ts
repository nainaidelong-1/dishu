/**
 * Markdown → 安全 HTML（R-16 / R-17 / R-19 / R-20 / R-21）。
 *
 * 为什么不用 `markdown-it` 一步出 HTML：本项目要长期养（需求文档已定 AST 路线），
 * 保留 AST 才能接 TOC、脚注、双链等后续能力，而且"净化"必须作用在**节点树**上而不是字符串上。
 *
 * 管线顺序（顺序本身是安全约定，改动前先想清楚）：
 *   remark-parse            源码 → mdast
 *   remark-gfm              GFM：表格、任务列表、删除线、自动链接
 *   remark-rehype           mdast → hast；allowDangerousHtml 让文档里的内联 HTML 进入树
 *   rehype-raw              把 raw 节点解析成真实节点（**只有这一步之后，内联 HTML 才可被过滤**）
 *   rehype-slug             给标题加 id，供页内 #锚点跳转
 *   rehype-highlight        代码高亮（lowlight，全部本地打包，满足 NFR-02 离线）
 *   rehypeBlockRemoteImages 远程图片不自动加载
 *   rehype-sanitize         **白名单净化，必须是最后一步**（R-20）
 *   rehype-stringify        hast → HTML 字符串
 *
 * 关于 `allowDangerousHtml`：它本身不安全，**必须**与 `rehype-raw` + `rehype-sanitize` 一起用。
 * 只打开它而不加 `rehype-raw` 时，raw 节点会绕过净化被原样输出——那才是真正的漏洞。
 * 本文件三者齐备，且 `render.test.ts` 里有专门的注入用例盯着。
 */

import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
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
 * 净化白名单：基于 `rehype-sanitize` 默认 schema（对齐 GitHub 的规则）做**最小扩展**。
 *
 * 为什么要扩展：默认规则下 `span` 不允许任何属性、标题不允许 `id`，
 * 于是「代码高亮的 `hljs-*` 类名」与「页内锚点」会**静默失效**——
 * 页面看起来正常，样式和跳转却不生效，属于很难发现的问题。
 */
const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    // 高亮产生的 span 只放行 hljs / hljs-*，以及我们自己的占位类名；其余一律丢弃
    span: [["className", /^(hljs(-|$)|md-blocked-image)/]],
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
  },
  clobberPrefix: HEADING_ID_PREFIX,
} as typeof defaultSchema;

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

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSlug)
  // ignoreMissing：文档里写了不认识的语言时要照常显示，不能抛错把整篇预览打掉
  .use(rehypeHighlight, { detect: false, ignoreMissing: true })
  .use(rehypeBlockRemoteImages)
  .use(rehypeWrapTables)
  .use(rehypeSanitize, schema)
  .use(rehypeStringify);

/** 把 Markdown 渲染成**已经过白名单净化**的 HTML 片段。 */
export function renderMarkdown(source: string): string {
  if (source.trim() === "") return "";
  return String(processor.processSync(source));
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
