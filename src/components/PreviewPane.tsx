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
  useRef,
  useState,
  type MouseEvent,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

import { classifyLink, openExternalUrl } from "../markdown/links";
import { normalizeAnchor, resolveAnchor } from "../markdown/render";
import { useRenderedMarkdown } from "../markdown/useRenderedMarkdown";
import { useDebouncedValue } from "../markdown/useDebouncedValue";
import { renderMermaidBlocks } from "../markdown/mermaid";
import { sourceRangeForPreviewSelection, syncPreviewToSource, type SourceRange } from "../markdown/sourceRanges";
import { CodeCopyButton } from "./CodeCopyButton";
import { isContextMenuKey, useContextMenu, type ContextMenuItem, type ContextMenuTrigger } from "./ContextMenu";
import { copyText } from "../runtime/clipboard";
import { applyTableCommand, tableCommandDisabled, tableContextAt, type TableCommand } from "../editor/tableCommands";
import type { EditorCommand } from "../editor/commands";
import { SelectionToolbar, type SelectionToolbarAnchor } from "./SelectionToolbar";

type EditableBlockKind = "paragraph" | "heading" | "list" | "quote" | "table-cell" | "code" | "formula";

/** 停止输入多久之后重算预览（R-21）。取值偏小：既避免逐字重算，又不让人觉得预览在迟滞。 */
export const PREVIEW_DEBOUNCE_MS = 120;

/** 大纲条目（R-22）。id 是净化后 DOM 里真实存在的 id，可直接用于滚动定位 */
export interface HeadingInfo {
  id: string;
  text: string;
  level: number;
}

export interface PreviewPaneProps {
  /** Source mappings and asynchronous diagrams are ready for position restoration. */
  onRendered?(source: string): void;
  onBookmark?(offset: number): void;
  contextMenuItems?: () => ContextMenuItem[];
  markdown: string;
  /** Current CodeMirror selection (R-40), measured in UTF-16 source offsets. */
  sourceRange?: SourceRange;
  /** A rendered preview selection translated back into the Markdown source. */
  onSourceSelection?(range: SourceRange): void;
  /** Apply one committed source edit through the active CodeMirror history stack. */
  onSourceEdit?(edit: { range: SourceRange; source: string }): void;
  /** Run a formatting command against an exact selection mapped from the preview. */
  onFormatCommand?(command: EditorCommand, range: SourceRange): void;
  /** Standalone fallback for PreviewPane consumers that do not own CodeMirror. */
  onChange?(markdown: string): void;
  onUndo?(): void;
  onRedo?(): void;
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
  onRendered,
  onBookmark,
  contextMenuItems,
  markdown,
  sourceRange,
  onSourceSelection,
  onChange,
  debounceMs = PREVIEW_DEBOUNCE_MS,
  onNotice,
  onOpenRelative,
  imageSrc,
  onHeadings,
  containerRef: externalContainerRef,
  onSourceEdit,
  onFormatCommand,
  onUndo,
  onRedo,
}: PreviewPaneProps) {
  const openContextMenu = useContextMenu();
  // 防抖在这里而不是在调用方：调用方用 `key={文件路径}` 复用本组件，
  // 于是切换文件会重新挂载、立刻显示新文件内容（防抖 hook 的首帧不延迟），
  // 而"边打字边重算"被节流。两者各自的期望行为都满足。
  const debounced = useDebouncedValue(markdown, debounceMs);
  const { html, source: settled, error: renderError } = useRenderedMarkdown(debounced, imageSrc);
  const [layoutReady, setLayoutReady] = useState<{ html: string; source: string; signal: AbortSignal } | null>(null);
  const internalRef = useRef<HTMLDivElement>(null);
  const containerRef = externalContainerRef ?? internalRef;
  /** 点击放大中的图片（R-18）；null 表示没有 */
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  const [codeControls, setCodeControls] = useState<Array<{ id: number; code: HTMLElement; bar: HTMLElement }>>([]);
  const codeControlsSequence = useRef(0);
  const [editingSession, setEditingSession] = useState<{
    element: HTMLElement;
    range: SourceRange;
    kind: EditableBlockKind;
    baseMarkdown: string;
    draft: string;
    style: CSSProperties;
  } | null>(null);
  const [selectionToolbar, setSelectionToolbar] = useState<{
    range: SourceRange;
    anchor: SelectionToolbarAnchor;
  } | null>(null);
  const editRef = useRef<{
    element: HTMLElement;
    range: SourceRange;
    kind: EditableBlockKind;
    baseMarkdown: string;
    draft: string;
    style: CSSProperties;
  } | null>(null);
  const currentPropsRef = useRef({ markdown, onChange, onSourceEdit, onNotice, onSourceSelection });
  currentPropsRef.current = { markdown, onChange, onSourceEdit, onNotice, onSourceSelection };

  const reportPreviewSelection = useCallback((): void => {
    if (settled !== markdown || editRef.current !== null) {
      setSelectionToolbar(null);
      return;
    }
    const container = containerRef.current;
    const selection = document.getSelection();
    if (!container || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setSelectionToolbar(null);
      return;
    }
    const domRange = selection.getRangeAt(0);
    const common = domRange.commonAncestorContainer;
    const commonElement = common.nodeType === Node.ELEMENT_NODE ? (common as Element) : common.parentElement;
    if (commonElement?.closest("[contenteditable='true']")) {
      setSelectionToolbar(null);
      return;
    }
    const range = sourceRangeForPreviewSelection(container);
    if (range) onSourceSelection?.(range);

    const endpointBlock = (node: Node): Element | null => {
      const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
      return element?.closest("p, h1, h2, h3, h4, h5, h6, li, td, th") ?? null;
    };
    const startBlock = endpointBlock(domRange.startContainer);
    const endBlock = endpointBlock(domRange.endContainer);
    const startElement = domRange.startContainer.nodeType === Node.ELEMENT_NODE
      ? domRange.startContainer as Element : domRange.startContainer.parentElement;
    const endElement = domRange.endContainer.nodeType === Node.ELEMENT_NODE
      ? domRange.endContainer as Element : domRange.endContainer.parentElement;
    const insideUnsupportedContent = !!startElement?.closest("pre, .katex, .mermaid")
      || !!endElement?.closest("pre, .katex, .mermaid");
    const rect = typeof domRange.getBoundingClientRect === "function" ? domRange.getBoundingClientRect() : null;
    if (range && range.to > range.from && selection.toString().trim() !== ""
      && !selection.toString().includes("\n") && startBlock && startBlock === endBlock
      && container.contains(startBlock) && !insideUnsupportedContent && rect && rect.width > 0 && rect.height > 0
      && onFormatCommand) {
      setSelectionToolbar({
        range,
        anchor: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      });
    } else {
      setSelectionToolbar(null);
    }
  }, [containerRef, markdown, onFormatCommand, onSourceSelection, settled]);

  useEffect(() => {
    document.addEventListener("selectionchange", reportPreviewSelection);
    const container = containerRef.current;
    let frame = 0;
    const scheduleUpdate = (): void => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(reportPreviewSelection);
    };
    container?.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      document.removeEventListener("selectionchange", reportPreviewSelection);
      container?.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [reportPreviewSelection]);

  const applySelectionFormat = useCallback((command: EditorCommand, range: SourceRange): void => {
    setSelectionToolbar(null);
    if (settled !== markdown) {
      onNotice?.("预览正在更新，请稍候再修改");
      return;
    }
    onFormatCommand?.(command, range);
  }, [markdown, onFormatCommand, onNotice, settled]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !sourceRange || settled !== markdown || editRef.current !== null) return;
    // Keep a selection originating in preview intact. Rewrapping its code text
    // between mouseup and click removes the click target and breaks double-click.
    const selected = sourceRangeForPreviewSelection(container);
    if (selected?.from === sourceRange.from && selected.to === sourceRange.to) return;
    syncPreviewToSource(container, sourceRange);
  }, [html, markdown, settled, sourceRange?.from, sourceRange?.to, containerRef, editingSession]);

  const finishEdit = useCallback((commit: boolean): void => {
    const session = editRef.current;
    if (!session) return;
    editRef.current = null;
    session.element.removeAttribute("data-md-editing");
    setEditingSession(null);
    const container = containerRef.current;

    const focusPreview = (): void => {
      if (container) window.requestAnimationFrame(() => {
        if (container.isConnected) container.focus();
      });
    };
    if (!commit) { focusPreview(); return; }

    const latest = currentPropsRef.current;
    if (latest.markdown !== session.baseMarkdown) {
      latest.onNotice?.("源码在预览编辑期间有更新，已取消这次预览编辑");
      focusPreview();
      return;
    }
    if (session.draft !== session.baseMarkdown.slice(session.range.from, session.range.to)) {
      if (latest.onSourceEdit) {
        latest.onSourceEdit({ range: session.range, source: session.draft });
      } else {
        const next = session.baseMarkdown.slice(0, session.range.from) + session.draft + session.baseMarkdown.slice(session.range.to);
        latest.onChange?.(next);
      }
      latest.onSourceSelection?.({ from: session.range.from, to: session.range.from + session.draft.length });
    }
    focusPreview();
  }, [containerRef]);

  const beginEditTarget = useCallback((rawTarget: EventTarget | null): void => {
    const target = rawTarget instanceof Element ? rawTarget : rawTarget instanceof Node ? rawTarget.parentElement : null;
    // KaTeX roots already carry the exact source range, but are spans rather than
    // Markdown blocks. Prefer the formula token so double-click edits only that TeX.
    const formula = target?.closest<HTMLElement>(
      '.katex[data-source-kind="token"], .katex-display[data-source-kind="token"]',
    ) ?? null;
    const block = formula ?? target?.closest<HTMLElement>('[data-editable="true"]') ?? null;
    if (!block || !containerRef.current?.contains(block)) return;
    setSelectionToolbar(null);
    if (settled !== markdown) {
      onNotice?.("预览正在更新，请稍候再编辑");
      return;
    }
    const kind = formula ? "formula" : block.getAttribute("data-edit-kind") as EditableBlockKind | null;
    if (!kind) return;

    // Most targets expose their complete source block so syntax such as `#`, `>` and
    // list markers can be edited too. A table cell is the smallest mapped source unit.
    let from = Number(formula
      ? block.getAttribute("data-source-start")
      : block.getAttribute("data-block-start") ?? block.getAttribute("data-edit-start"));
    let to = Number(formula
      ? block.getAttribute("data-source-end")
      : block.getAttribute("data-block-end") ?? block.getAttribute("data-edit-end"));
    if (kind === "table-cell") {
      const rawCell = settled.slice(from, to);
      let start = 0;
      let end = rawCell.length;
      if (rawCell[start] === "|") start += 1;
      if (rawCell[end - 1] === "|") end -= 1;
      while (start < end && /[ \t]/.test(rawCell[start] ?? "")) start += 1;
      while (end > start && /[ \t]/.test(rawCell[end - 1] ?? "")) end -= 1;
      if (start === end) {
        from = Number(block.getAttribute("data-edit-start"));
        to = Number(block.getAttribute("data-edit-end"));
      } else {
        from += start;
        to = from + (end - start);
      }
    }
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return;

    if (editRef.current) finishEdit(true);
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const blockRect = block.getBoundingClientRect();
    const left = Math.max(8, blockRect.left - containerRect.left + container.scrollLeft);
    const top = Math.max(8, blockRect.top - containerRect.top + container.scrollTop);
    const maxWidth = container.clientWidth > 0 ? Math.max(180, container.clientWidth - left - 16) : Math.max(280, blockRect.width);
    const style: CSSProperties = {
      left,
      top,
      width: Math.min(Math.max(blockRect.width, 280), maxWidth),
      minHeight: Math.max(blockRect.height + 24, kind === "code" ? 120 : 64),
    };
    const session = {
      element: block,
      range: { from, to },
      kind,
      baseMarkdown: settled,
      draft: settled.slice(from, to),
      style,
    };
    block.dataset.mdEditing = "true";
    editRef.current = session;
    setEditingSession(session);
  }, [containerRef, finishEdit, markdown, onNotice, settled]);
  const beginEdit = useCallback((event: MouseEvent<HTMLDivElement>) => beginEditTarget(event.target), [beginEditTarget]);

  const showContextMenu = (event: ContextMenuTrigger): void => {
    const container = containerRef.current;
    const target = event.target instanceof Element ? event.target : null;
    if (!container || target?.closest("textarea, input, button")) return;
    const selection = window.getSelection();
    const selected = selection?.anchorNode && selection.focusNode
      && container.contains(selection.anchorNode) && container.contains(selection.focusNode) ? selection.toString() : "";
    const editable = target?.closest('[data-editable="true"], .katex[data-source-kind="token"], .katex-display[data-source-kind="token"]');
    const code = target?.closest("pre")?.querySelector("code")?.textContent;
    const href = target?.closest("a")?.getAttribute("href");
    const sharedItems = contextMenuItems?.() ?? [];
    const cell = target?.closest<HTMLTableCellElement>("td, th");
    const tableElement = cell?.closest("table");
    const header = tableElement?.querySelector("th[data-block-start]");
    const table = cell && header && cell.parentElement instanceof HTMLTableRowElement
      ? tableContextAt(settled, Number(header.getAttribute("data-block-start")), cell.parentElement.rowIndex, cell.cellIndex) : null;
    const tableItems: ContextMenuItem[] = table ? ([
      ["row-before", "在上方插入行"], ["row-after", "在下方插入行"], ["row-delete", "删除当前行"],
      ["column-before", "在左侧插入列"], ["column-after", "在右侧插入列"], ["column-delete", "删除当前列"],
      ["align-left", "当前列左对齐"], ["align-center", "当前列居中"], ["align-right", "当前列右对齐"],
    ] as [TableCommand, string][]).map(([command, label]) => {
      const reason = tableCommandDisabled(table, command);
      return { id: `table-${command}`, label: reason ? `${label}（${reason}）` : label,
        disabled: !!reason || settled !== markdown || !!editRef.current || !(onSourceEdit || onChange),
        danger: command.endsWith("-delete"), onSelect: () => {
          const latest = currentPropsRef.current;
          // A menu can stay open across a source update. Never apply old offsets
          // to the new document, even if its original button was enabled.
          if (latest.markdown !== settled || editRef.current) {
            latest.onNotice?.("源码已更新，请重新打开表格菜单");
            return;
          }
          const edit = applyTableCommand(table, command);
          if (!edit) return;
          if (latest.onSourceEdit) latest.onSourceEdit(edit);
          else latest.onChange?.(latest.markdown.slice(0, edit.range.from) + edit.source + latest.markdown.slice(edit.range.to));
          latest.onSourceSelection?.({ from: edit.range.from, to: edit.range.from });
        } };
    }) : [];
    const items: ContextMenuItem[] = [
      ...(onBookmark ? [{ id: "bookmark-block", label: "为此处添加书签", icon: "book" as const, disabled: settled !== markdown, onSelect: () => {
        const mapped = target?.closest("[data-source-start]") ?? editable;
        const offset = Number(mapped?.getAttribute("data-source-start") ?? editable?.getAttribute("data-block-start") ?? editable?.getAttribute("data-edit-start") ?? 0);
        onBookmark(Number.isFinite(offset) ? offset : 0);
      } }] : []),
      { id: "edit-block", label: "编辑此区块", icon: "edit", disabled: !editable || settled !== markdown || !(onSourceEdit || onChange), onSelect: () => beginEditTarget(target) },
      ...(tableItems.length ? [{ separator: true } as const, ...tableItems, { separator: true } as const] : []),
      ...(code !== undefined && code !== null ? [{ id: "copy-code", label: "复制代码", icon: "code" as const, onSelect: () => { void copyText(code, onNotice, "代码已复制"); } }] : []),
      ...(href ? [{ id: "copy-link", label: "复制链接地址", icon: "link" as const, onSelect: () => { void copyText(href, onNotice, "链接地址已复制"); } }] : []),
      { id: "copy-selection", label: "复制选中文字", icon: "copy", shortcut: "Ctrl+C", disabled: !selected, onSelect: () => { void copyText(selected, onNotice, "选中文字已复制"); } },
      { id: "select-all", label: "全选正文", shortcut: "Ctrl+A", onSelect: () => {
        const article = container.querySelector("article");
        if (!article) return;
        const range = document.createRange();
        range.selectNodeContents(article);
        const nextSelection = window.getSelection();
        nextSelection?.removeAllRanges();
        nextSelection?.addRange(range);
        reportPreviewSelection();
      } },
      ...(sharedItems.length ? [{ separator: true } as const, ...sharedItems] : []),
    ];
    openContextMenu?.(event, "预览快捷菜单", items);
  };

  const handleEditChange = useCallback((event: ChangeEvent<HTMLTextAreaElement>): void => {
    const session = editRef.current;
    if (!session) return;
    const next = { ...session, draft: event.currentTarget.value };
    editRef.current = next;
    setEditingSession(next);
  }, []);

  const handleEditBlur = useCallback((_event: FocusEvent<HTMLTextAreaElement>): void => {
    finishEdit(true);
  }, [finishEdit]);

  const handleEditKeyDown = useCallback((event: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      finishEdit(false);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      finishEdit(true);
    }
  }, [finishEdit]);

  const handlePreviewKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (editRef.current && event.target instanceof HTMLTextAreaElement) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) onRedo?.();
      else onUndo?.();
    } else if (key === "y") {
      event.preventDefault();
      onRedo?.();
    }
  }, [onRedo, onUndo]);

  useEffect(() => {
    const session = editRef.current;
    if (session && markdown !== session.baseMarkdown) finishEdit(false);
  }, [finishEdit, markdown]);

  useEffect(() => () => {
    editRef.current?.element.removeAttribute("data-md-editing");
  }, []);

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
      for (const name of ["data-source-start", "data-source-end", "data-source-kind"]) {
        const value = image.getAttribute(name);
        if (value !== null) placeholder.setAttribute(name, value);
      }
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
    if (layoutReady && !layoutReady.signal.aborted && layoutReady.html === html
      && layoutReady.source === settled && settled === markdown) onRendered?.(settled);
  }, [html, settled, markdown, layoutReady, onRendered]);

  // Diagrams can expand the document asynchronously. Restore a reading position
  // only after this HTML/source batch has its final diagrams or error fallbacks.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const request = new AbortController();
    const ready = (): void => {
      if (!request.signal.aborted && container.isConnected) setLayoutReady({ html, source: settled, signal: request.signal });
    };
    void renderMermaidBlocks(container, { signal: request.signal }).then(ready).catch(error => {
      if (request.signal.aborted || !container.isConnected) return;
      currentPropsRef.current.onNotice?.(`图表预览处理失败：${String(error)}`);
      ready();
    });
    return () => request.abort();
    // Callback/mode changes must not redraw diagrams on the same rendered DOM.
    // A completed task's aborted signal also prevents stale A→B→A readiness.
  }, [html, settled]);

  // Controls live outside editable code so labels never become document text.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const controls: Array<{ id: number; code: HTMLElement; bar: HTMLElement }> = [];
    for (const pre of container.querySelectorAll("pre")) {
      const code = pre.querySelector("code");
      if (!code) continue;
      const bar = document.createElement("div");
      bar.className = "code-controls";
      const label = document.createElement("span");
      label.textContent = Array.from(code.classList).find(name => name.startsWith("language-"))?.slice(9) || "text";
      bar.append(label);
      pre.before(bar);
      controls.push({ id: ++codeControlsSequence.current, code, bar });
    }
    setCodeControls(controls);
    return () => controls.forEach(control => control.bar.remove());
  }, [html, containerRef]);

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
      onMouseUp={reportPreviewSelection}
      onKeyUp={reportPreviewSelection}
      onDoubleClick={beginEdit}
      onContextMenu={showContextMenu}
      onKeyDown={(event) => { if (isContextMenuKey(event)) showContextMenu(event); else handlePreviewKeyDown(event); }}
    >
      {renderError ? <p role="alert">{renderError}</p> : null}
      {settled !== markdown ? <span role="status">预览更新中…</span> : null}
      {html === "" ? (
        <p className="preview-empty">这个文件是空的。</p>
      ) : (
        <article
          className="markdown-body"
          // 净化在 renderMarkdown 内完成，此处只负责挂载
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}

      {codeControls.map(({ id, code, bar }) => createPortal(
        <CodeCopyButton text={code.textContent ?? ""} onNotice={onNotice} />, bar, String(id),
      ))}

      {editingSession ? (
        <textarea
          className="preview-source-edit"
          data-testid="preview-source-editor"
          aria-label="区块 Markdown 源码"
          spellCheck={false}
          autoFocus
          style={editingSession.style}
          value={editingSession.draft}
          onChange={handleEditChange}
          onBlur={handleEditBlur}
          onKeyDown={handleEditKeyDown}
        />
      ) : null}

      {selectionToolbar && !editingSession ? (
        <SelectionToolbar
          anchor={selectionToolbar.anchor}
          range={selectionToolbar.range}
          onCommand={applySelectionFormat}
        />
      ) : null}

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
