/**
 * 渲染预览（R-16 / R-17 / R-19 / R-20）。
 *
 * 这里是"打开 md 只看到纯文本"这个问题的修复点：源码由 `<textarea>` 显示，
 * 渲染结果由本组件显示，两者共用同一份 `workspace.file.text`，因此编辑与预览永远一致。
 *
 * 关于 `dangerouslySetInnerHTML`：传入的 HTML **已经过 `rehype-sanitize` 白名单净化**
 * （见 `../markdown/render.ts`，且该管线有专门的注入测试盯着）。这是 React 之外唯一的
 * 注入点，所以净化必须是这条路径上的最后一步——改动管线顺序时务必先看那段注释。
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type MutableRefObject,
} from "react";
import { createPortal } from "react-dom";

import { classifyLink, openExternalUrl } from "../markdown/links";
import { normalizeAnchor, renderMarkdown, resolveAnchor } from "../markdown/render";
import { useDebouncedValue } from "../markdown/useDebouncedValue";

/** 停止输入多久之后重算预览（R-21）。取值偏小：既避免逐字重算，又不让人觉得预览在迟滞。 */
export const PREVIEW_DEBOUNCE_MS = 120;

/** 大纲条目（R-22）。id 是净化后 DOM 里真实存在的 id，可直接用于滚动定位 */
export interface HeadingInfo {
  id: string;
  text: string;
  level: number;
}

export interface PreviewPaneProps {
  markdown: string;
  /** 防抖时长；测试里可调小以缩短等待 */
  debounceMs?: number;
  /** 链接无法处理时的反馈。走状态栏，不弹窗、不打断阅读。 */
  onNotice?(message: string): void;
  /** 工作区内相对链接：由上层解析为工作区路径并打开（R-19） */
  onOpenRelative?(href: string): void;
  /** 工作区内图片的 URL 解析器（R-18）；由上层按"当前文件所在目录"提供 */
  imageSrc?(src: string): string | null;
  /** 渲染完成后回调标题列表（R-22 大纲的数据源） */
  onHeadings?(headings: HeadingInfo[]): void;
  /**
   * 外部持有的滚动容器引用。大纲点击（在侧栏里）需要滚动预览，
   * 而预览容器在本组件内部——让调用方把 ref 传进来即可共享。
   */
  containerRef?: MutableRefObject<HTMLDivElement | null>;
}

export function PreviewPane({
  markdown,
  debounceMs = PREVIEW_DEBOUNCE_MS,
  onNotice,
  onOpenRelative,
  imageSrc,
  onHeadings,
  containerRef: externalContainerRef,
}: PreviewPaneProps) {
  // 防抖在这里而不是在调用方：调用方用 `key={文件路径}` 复用本组件，
  // 于是切换文件会重新挂载、立刻显示新文件内容（防抖 hook 的首帧不延迟），
  // 而"边打字边重算"被节流。两者各自的期望行为都满足。
  const settled = useDebouncedValue(markdown, debounceMs);
  const html = useMemo(() => renderMarkdown(settled, { imageSrc }), [settled, imageSrc]);
  const internalRef = useRef<HTMLDivElement>(null);
  const containerRef = externalContainerRef ?? internalRef;
  /** 点击放大中的图片（R-18）；null 表示没有 */
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);

  const handleClick = useCallback(
    async (event: MouseEvent<HTMLDivElement>): Promise<void> => {
      const target = event.target as HTMLElement | null;

      // 图片点击放大（R-18）：放大层是界面自己的东西，不碰文档内容
      if (target?.tagName === "IMG") {
        const element = target as HTMLImageElement;
        if (!element.classList.contains("md-image-missing")) {
          setZoom({ src: element.currentSrc || element.src, alt: element.alt });
        }
        return;
      }

      const anchor = target?.closest("a");
      if (anchor === null || anchor === undefined) return;

      const href = anchor.getAttribute("href") ?? "";

      // 不论哪一类都先拦下默认行为：让 webview 自己导航走会把整个应用界面替换掉，
      // 用户只能重开应用。这是预览区最容易踩的坑。
      event.preventDefault();

      const kind = classifyLink(href);

      if (kind === "anchor") {
        const found = containerRef.current ? resolveAnchor(containerRef.current, href) : null;
        if (found) {
          found.scrollIntoView({ block: "start", behavior: "smooth" });
        } else {
          // 用解码后的可读形式提示：渲染后的 href 里非 ASCII 是百分号编码的
          onNotice?.(`找不到锚点：#${normalizeAnchor(href)}`);
        }
        return;
      }

      if (kind === "external") {
        const opened = await openExternalUrl(href);
        if (!opened) onNotice?.(`无法打开外部链接：${href}`);
        return;
      }

      if (kind === "relative") {
        // 指向工作区内的文件（R-19）：由上层解析并打开
        onOpenRelative?.(href);
        return;
      }

      onNotice?.(`暂不支持打开该链接：${href}`);
    },
    [onNotice, onOpenRelative, containerRef],
  );

  // 图片加载失败 → 换成占位（R-18）。
  // 用**捕获阶段**监听：`error` 事件不冒泡，只有在捕获阶段才能委托到容器上。
  // 直接替换 DOM 节点而不是走 React 状态：这块 HTML 是 dangerouslySetInnerHTML 注入的，
  // React 并不管理这些节点；替换后下次渲染会自然重建。
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    const onError = (event: Event): void => {
      const element = event.target as HTMLElement | null;
      if (element === null || element.tagName !== "IMG") return;

      const image = element as HTMLImageElement;
      if (image.dataset.mdFailed === "1") return;
      image.dataset.mdFailed = "1";

      const placeholder = document.createElement("span");
      placeholder.className = "md-image-missing";
      placeholder.setAttribute("role", "img");
      placeholder.textContent = "图片无法加载";
      const path = document.createElement("code");
      // 用 textContent 而不是 innerHTML：路径来自文档，不能当 HTML 解析
      path.textContent = image.getAttribute("src") ?? "";
      placeholder.append("：", path);

      image.replaceWith(placeholder);
    };

    container.addEventListener("error", onError, true);
    return () => container.removeEventListener("error", onError, true);
  }, [html, containerRef]);

  // 大纲数据源（R-22）：直接从渲染结果里取标题，保证 id 与 DOM 完全一致——
  // 若在源码上自行推 id，得复刻 rehype-slug 的命名规则，CJK/标点的边角很容易对不上。
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      onHeadings?.([]);
      return;
    }
    const nodes = Array.from(container.querySelectorAll("h1, h2, h3, h4, h5, h6"));
    onHeadings?.(
      nodes.map((node) => ({
        id: node.id,
        text: node.textContent ?? "",
        level: Number(node.tagName.slice(1)),
      })),
    );
  }, [html, containerRef, onHeadings]);

  useEffect(() => {
    if (zoom === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setZoom(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [zoom]);

  return (
    <div
      className="preview"
      ref={containerRef}
      onClick={(event) => {
        void handleClick(event);
      }}
      data-testid="preview"
      aria-label="渲染预览"
      tabIndex={0}
    >
      {html === "" ? (
        <p className="preview-empty">这个文件是空的。</p>
      ) : (
        <article
          className="markdown-body"
          // 净化在 renderMarkdown 内完成，此处只负责挂载
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}

      {zoom === null
        ? null
        : createPortal(
            // 挂在 body 上而不是预览容器里：否则点击放大层会先冒泡到预览的点击处理，
            // 又被"点图片就放大"这一支重新打开（关不掉的 bug，被端到端抓出来）
            <div
              className="image-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={zoom.alt === "" ? "图片预览" : `图片预览：${zoom.alt}`}
              data-testid="image-lightbox"
              onClick={() => setZoom(null)}
            >
              <img src={zoom.src} alt={zoom.alt} />
              <p className="image-lightbox-hint">点击任意处或按 Esc 关闭</p>
            </div>,
            document.body,
          )}
    </div>
  );
}
