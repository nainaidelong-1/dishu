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

import { useCallback, useMemo, useRef, type MouseEvent } from "react";

import { classifyLink, openExternalUrl } from "../markdown/links";
import { normalizeAnchor, renderMarkdown, resolveAnchor } from "../markdown/render";
import { useDebouncedValue } from "../markdown/useDebouncedValue";

/** 停止输入多久之后重算预览（R-21）。取值偏小：既避免逐字重算，又不让人觉得预览在迟滞。 */
export const PREVIEW_DEBOUNCE_MS = 120;

export interface PreviewPaneProps {
  markdown: string;
  /** 防抖时长；测试里可调小以缩短等待 */
  debounceMs?: number;
  /** 链接无法处理时的反馈。走状态栏，不弹窗、不打断阅读。 */
  onNotice?(message: string): void;
}

export function PreviewPane({
  markdown,
  debounceMs = PREVIEW_DEBOUNCE_MS,
  onNotice,
}: PreviewPaneProps) {
  // 防抖在这里而不是在调用方：调用方用 `key={文件路径}` 复用本组件，
  // 于是切换文件会重新挂载、立刻显示新文件内容（防抖 hook 的首帧不延迟），
  // 而"边打字边重算"被节流。两者各自的期望行为都满足。
  const settled = useDebouncedValue(markdown, debounceMs);
  const html = useMemo(() => renderMarkdown(settled), [settled]);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleClick = useCallback(
    async (event: MouseEvent<HTMLDivElement>): Promise<void> => {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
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

      onNotice?.(`暂不支持打开该链接：${href}`);
    },
    [onNotice],
  );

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
    </div>
  );
}
