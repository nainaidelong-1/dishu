/**
 * 文档区（R-08 / R-10 / R-11 / R-12 的界面部分，外加 R-16/R-19/R-20 的预览）。
 *
 * 三种视图模式：源码 / 分屏 / 预览。分屏是默认——本工具的第一场景是"看项目文档"，
 * 同时看到源码与结果是这个场景下最省事的默认。
 *
 * 源码视图由 `SourceEditor`（CodeMirror 6）承载：语法高亮、行号、当前行高亮、
 * 多光标、括号与引号配对。它与预览共用同一份 `workspace.file.text`，因此编辑与预览永远一致。
 * 分工要清楚：`SourceEditor` 只负责"编辑文本"，脏标记、冲突处理与保存流程
 * 仍在本组件与状态机里——这也是当初坚持先把主链路跑通的价值所在。
 */

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";

import type { OpenFileState } from "../workspace/useWorkspace";
import { PreviewPane, type HeadingInfo } from "./PreviewPane";
import { SourceEditor, type SourceEditorHandle } from "./SourceEditor";
import { EditorToolbar } from "./EditorToolbar";
import { Icon } from "./Icon";
import { headingLevelOfLine, type EditorCommand } from "../editor/commands";
import { SplitHandle, splitColumns } from "./SplitHandle";
import type { EditorState } from "@codemirror/state";
import { TEXT_ENCODING_OPTIONS, type TextEncoding } from "../storage/types";
import type { SourceRange } from "../markdown/sourceRanges";
import { DEFAULT_DOCUMENT_VIEW, type DocumentViewState } from "../workspace/documentTabs";
import { isContextMenuKey, useContextMenu, type ContextMenuItem, type ContextMenuTrigger } from "./ContextMenu";
import { copyText } from "../runtime/clipboard";
import { scrollPreviewToOffset } from "../workspace/readingDom";
import { resolveAnchor } from "../markdown/render";

export type ViewMode = "source" | "split" | "preview";

const MARKDOWN_EXTENSIONS = [".md", ".markdown", ".mdown", ".mkd"];

/** 是否是 Markdown 文件——决定默认视图模式（非 Markdown 没有渲染的意义） */
export function isMarkdownPath(path: string): boolean {
  const lower = path.toLowerCase();
  return MARKDOWN_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export interface EditorPaneProps {
  previewRestoreOffset?: number;
  replacement?: { requestId: number; text: string };
  onReplacementHandled?(requestId: number): void;
  previewHeading?: string | null;
  onPreviewHeadingHandled?(heading: string): void;
  onBookmark?(offset?: number): void;
  onExport?(format: "html" | "pdf" | "png" | "docx", range?: SourceRange): void;
  exportBusy?: boolean;
  onQuickOpen?(): void;
  onOpenWorkspace?(): void;
  tabSize?: number;
  verticalSplit?: boolean;
  onVerticalSplitChange?(): void;
  readDisk?(): Promise<string>;
  file: OpenFileState | null;
  documentId?: string;
  viewState?: DocumentViewState;
  onViewStateChange?(state: DocumentViewState): void;
  navigation?: { requestId: number; range: SourceRange };
  onNavigationHandled?(requestId: number): void;
  isDirty: boolean;
  /** 磁盘上的内容已被外部修改（R-12） */
  externallyChanged: boolean;
  busy: boolean;
  /** 视图模式受控于调用方（App）：大纲点击等交互需要跨组件切换视图 */
  mode: ViewMode;
  onModeChange(mode: ViewMode): void;
  onChange(text: string): void;
  /** Per-document CodeMirror state retains undo history while tabs and modes change. */
  editorState?: EditorState;
  editorStateJSON?: unknown;
  onEditorStateChange?(state: EditorState): void;
  onEncodingChange(encoding: TextEncoding): void;
  onSave(): void;
  onReload(): void;
  onOverwrite(): void;
  onCaretChange(position: { line: number; column: number }): void;
  /** 预览区里链接相关的中性反馈 */
  onNotice?(message: string): void;
  /** 工作区内相对链接：交给上层解析为工作区路径并打开（R-19） */
  onOpenRelative?(href: string): void;
  /** 工作区内图片的 URL 解析器（R-18） */
  imageSrc?(src: string): string | null;
  /** 预览容器的引用：侧栏大纲点击时要滚动预览（R-22） */
  previewRef?: MutableRefObject<HTMLDivElement | null>;
  /** 预览渲染完成后回调标题列表（R-22 大纲的数据源） */
  onHeadings?(headings: HeadingInfo[]): void;
  /** 分屏比例：源码侧占比（R-36） */
  splitRatio: number;
  onSplitRatioChange(ratio: number): void;
}

export function EditorPane({
  replacement,
  onReplacementHandled,
  previewRestoreOffset,
  previewHeading,
  onPreviewHeadingHandled,
  onBookmark,
  onExport,
  exportBusy = false,
  onQuickOpen,
  onOpenWorkspace,
  tabSize = 2,
  verticalSplit = false,
  onVerticalSplitChange,
  readDisk,
  file,
  documentId = file?.path ?? "empty",
  viewState = DEFAULT_DOCUMENT_VIEW,
  onViewStateChange,
  navigation,
  onNavigationHandled,
  isDirty,
  externallyChanged,
  busy,
  mode,
  onModeChange,
  onChange,
  editorState,
  editorStateJSON,
  onEditorStateChange,
  onEncodingChange,
  onSave,
  onReload,
  onOverwrite,
  onCaretChange,
  onNotice,
  onOpenRelative,
  imageSrc,
  previewRef,
  onHeadings,
  splitRatio,
  onSplitRatioChange,
}: EditorPaneProps) {
  const openContextMenu = useContextMenu();
  const [diskText, setDiskText] = useState<string | null>(null);
  const compareRequest = useRef(0);
  useEffect(() => { compareRequest.current++; setDiskText(null); }, [file?.path, externallyChanged]);
  // 分屏容器（grid）的引用：分隔条拖动时直接改它的 grid-template-columns，
  // 不走 React 状态，避免每帧重渲染整棵树
  const bodyRef = useRef<HTMLDivElement>(null);
  // 工具栏要知道"当前行是什么格式"：光标行由本组件维护（上层只关心行列号的展示）
  const editorRef = useRef<SourceEditorHandle>(null);
  const appliedReplacement = useRef<number | null>(null);
  useEffect(() => {
    if (!replacement || appliedReplacement.current === replacement.requestId || !file) return;
    if (editorRef.current?.replaceRange({ from: 0, to: file.text.length }, replacement.text)) {
      appliedReplacement.current = replacement.requestId;
      onReplacementHandled?.(replacement.requestId);
    }
  }, [replacement, file, onReplacementHandled]);
  const [sourceRange, setSourceRange] = useState<SourceRange>(viewState.selection);
  const appliedNavigation = useRef<number | null>(null);
  const pendingPreviewNavigation = useRef<SourceRange | null>(null);
  const readyPreviewSource = useRef<string | null>(null);
  const currentSource = useRef(file?.text);
  currentSource.current = file?.text;
  const previewRestoreOffsetRef = useRef(previewRestoreOffset);
  previewRestoreOffsetRef.current = previewRestoreOffset;
  const previewRestore = useRef({ documentId, mode, pending: true });
  if (previewRestore.current.documentId !== documentId || previewRestore.current.mode !== mode) {
    previewRestore.current = { documentId, mode, pending: true };
  }
  const [caretLine, setCaretLine] = useState(viewState.caretLine);
  const viewStateRef = useRef(viewState);
  const onViewStateChangeRef = useRef(onViewStateChange);
  viewStateRef.current = viewState;
  onViewStateChangeRef.current = onViewStateChange;
  const patchViewState = useCallback((change: Partial<DocumentViewState>): void => {
    const next = { ...viewStateRef.current, ...change };
    // Selection, caret and scroll callbacks can share one CodeMirror update.
    // Merge the next callback into this immediate state, before React renders.
    viewStateRef.current = next;
    onViewStateChangeRef.current?.(next);
  }, []);
  const handleCaretChange = useCallback(
    (position: { line: number; column: number }): void => {
      setCaretLine(position.line);
      onCaretChange(position);
      patchViewState({ caretLine: position.line, caretColumn: position.column });
    },
    [onCaretChange, patchViewState],
  );
  const handleSourceSelection = useCallback((range: SourceRange): void => {
    setSourceRange((current) => current.from === range.from && current.to === range.to ? current : range);
    patchViewState({ selection: range });
  }, [patchViewState]);
  const handlePreviewSelection = useCallback((range: SourceRange): void => {
    handleSourceSelection(range);
  }, [handleSourceSelection]);
  const handlePreviewSourceEdit = useCallback((edit: { range: SourceRange; source: string }): void => {
    if (!editorRef.current?.replaceRange(edit.range, edit.source)) {
      onNotice?.("源码编辑器尚未就绪，请稍后重试");
    }
  }, [onNotice]);
  const handlePreviewFormatCommand = useCallback((command: EditorCommand, range: SourceRange): void => {
    const done = editorRef.current?.runCommand(command, range);
    if (done === false) {
      onNotice?.(command.type === "clearInlineFormatting"
        ? "当前选中文字没有可清除的行内格式"
        : "当前位置不支持该格式");
    }
  }, [onNotice]);
  const handlePreviewUndo = useCallback((): void => { editorRef.current?.undo(); }, []);
  const handlePreviewRedo = useCallback((): void => { editorRef.current?.redo(); }, []);
  // 切换标签时恢复该文档独立保存的光标和源码选区。
  useEffect(() => {
    setCaretLine(viewState.caretLine);
    setSourceRange(viewState.selection);
    onCaretChange({ line: viewState.caretLine, column: viewState.caretColumn });
  }, [documentId]);

  useEffect(() => {
    if (!navigation || appliedNavigation.current === navigation.requestId) return;
    if (sourceRange.from !== navigation.range.from || sourceRange.to !== navigation.range.to) {
      setSourceRange(navigation.range);
      return;
    }
    appliedNavigation.current = navigation.requestId;
    editorRef.current?.selectRange(navigation.range);
    if (mode !== "source") {
      const container = previewRef?.current;
      pendingPreviewNavigation.current = navigation.range;
      if (!previewRestore.current.pending && readyPreviewSource.current === file?.text
        && container && scrollPreviewToOffset(container, navigation.range.from)) pendingPreviewNavigation.current = null;
      if (mode === "preview") container?.focus();
      else editorRef.current?.focus();
    } else editorRef.current?.focus();
    onNavigationHandled?.(navigation.requestId);
  }, [navigation?.requestId, sourceRange.from, sourceRange.to, documentId, onNavigationHandled, mode, previewRef]);

  const handlePreviewReady = useCallback((source: string): void => {
    const container = previewRef?.current;
    if (!container?.querySelector("article")) return;
    readyPreviewSource.current = source;
    const restore = previewRestore.current;
    window.requestAnimationFrame(() => {
      if (!container.isConnected || previewRestore.current !== restore || currentSource.current !== source) return;
      if (restore.pending) {
        const view = viewStateRef.current;
        if (view.previewScrollTop > 0) container.scrollTo?.({ top: view.previewScrollTop, behavior: "instant" });
        else if ((previewRestoreOffsetRef.current ?? view.selection.from) > 0) scrollPreviewToOffset(container, previewRestoreOffsetRef.current ?? view.selection.from);
        restore.pending = false;
      }
      const range = pendingPreviewNavigation.current;
      if (range && scrollPreviewToOffset(container, range.from)) pendingPreviewNavigation.current = null;
      // Explicit links and outline clicks take precedence over a saved position.
      // Run after initial restoration so its animation frame cannot reset the jump.
      if (previewHeading) {
        const target = resolveAnchor(container, `#${previewHeading}`);
        if (target) {
          target.scrollIntoView({ block: "start", behavior: "smooth" });
          onPreviewHeadingHandled?.(previewHeading);
        }
      }
    });
  }, [previewRef, previewHeading, onPreviewHeadingHandled, mode]);

  useEffect(() => {
    const container = previewRef?.current;
    if (!container || mode === "source") return;
    let pending = false;
    let timer: number | null = null;
    const onScroll = (): void => {
      if (previewRestore.current.pending) return;
      if (pending) return;
      pending = true;
      timer = window.setTimeout(() => {
        timer = null;
        pending = false;
        patchViewState({ previewScrollTop: container.scrollTop });
      }, 100);
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", onScroll);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [documentId, file?.path, mode, previewRef, patchViewState]);

  // 工具栏要显示"当前行是什么格式"。必须放在下面的提前返回**之前**——
  // 放在返回之后会违反 Hooks 规则（没有打开文件时 hook 数量不同），React 会直接报错。
  const currentLine = useMemo(() => file?.text.split("\n")[caretLine - 1] ?? "", [
    file?.text,
    caretLine,
  ]);

  if (!file) {
    return (
      <section className="document" aria-label="文档区">
        {/* 空状态要给一个视觉锚点与一句可执行的下一步，不然只是一大片空白 */}
        <div className="document-empty">
          <div className="empty-start-card" data-motion-surface>
          <div className="empty-illustration" aria-hidden="true">
            <span className="empty-page empty-page--back" />
            <span className="empty-page empty-page--front"><span /><span /><span /><span /></span>
            <span className="empty-glyph"><Icon name="document" size={28} /></span>
            <span className="empty-code-badge"><Icon name="code" size={17} />Markdown</span>
          </div>
          <p className="empty-title">还没有打开文档</p>
          <p className="empty-hint">从左侧文件树选择文件，或用 Ctrl+P 搜索。</p>
          <div className="empty-actions">
            {onQuickOpen ? <button className="btn btn-primary" type="button" onClick={onQuickOpen} data-testid="empty-quick-open"><Icon name="search" />快速打开文件<kbd aria-hidden="true">Ctrl P</kbd></button> : null}
            {onOpenWorkspace ? <button className="btn btn-ghost" type="button" onClick={onOpenWorkspace} data-testid="empty-open-workspace"><Icon name="new-folder" />选择文件夹</button> : null}
          </div>
          </div>
        </div>
      </section>
    );
  }

  const notUtf8 = !["utf-8", "utf-8-bom"].includes(file.encoding.toLowerCase());
  const markdown = isMarkdownPath(file.path);
  const effectiveMode = markdown ? mode : "source";
  const documentMenuItems = (): ContextMenuItem[] => {
    const history = editorRef.current?.getHistoryStatus() ?? { canUndo: false, canRedo: false };
    return [
    { id: "undo", label: "撤销", shortcut: "Ctrl+Z", disabled: !history.canUndo, onSelect: handlePreviewUndo },
    { id: "redo", label: "重做", shortcut: "Ctrl+Y", disabled: !history.canRedo, onSelect: handlePreviewRedo },
    { separator: true },
    { id: "source", label: "切换到源码", icon: "code", disabled: mode === "source", onSelect: () => onModeChange("source") },
    { id: "preview", label: "切换到预览", icon: "preview", disabled: !markdown || mode === "preview", onSelect: () => onModeChange("preview") },
    { id: "split", label: "源码与预览分屏", icon: "split", disabled: !markdown || mode === "split", onSelect: () => onModeChange("split") },
    { separator: true },
    ...(onBookmark ? [{ id: "bookmark", label: "添加当前位置书签", icon: "book" as const, shortcut: "Ctrl+Shift+B", onSelect: () => onBookmark() }] : []),
    { id: "save", label: "保存文档", icon: "save", shortcut: "Ctrl+S", disabled: busy || !isDirty, onSelect: onSave },
    ];
  };
  const showSourceMenu = (event: ContextMenuTrigger): void => {
    // Search inputs and preview's inline textarea retain their standard text menu.
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("input, select, button")) return;
    const selected = editorRef.current?.getSelectionText() ?? "";
    openContextMenu?.(event, "源码快捷菜单", [
      { id: "copy", label: "复制选中文字", icon: "copy", shortcut: "Ctrl+C", disabled: selected.length === 0,
        onSelect: () => { void copyText(selected, onNotice, "选中文字已复制"); } },
      { id: "select-all", label: "全选源码", shortcut: "Ctrl+A", onSelect: () => editorRef.current?.selectAll() },
      { separator: true },
      { id: "bold", label: "加粗", icon: "bold", shortcut: "Ctrl+B", onSelect: () => editorRef.current?.runCommand({ type: "wrap", marker: "**" }) },
      { id: "italic", label: "斜体", icon: "italic", shortcut: "Ctrl+I", onSelect: () => editorRef.current?.runCommand({ type: "wrap", marker: "*" }) },
      { separator: true },
      ...documentMenuItems(),
    ]);
  };

  return (
    <section className="document" aria-label="文档区">
      <div className="doc-toolbar" data-testid="document-toolbar">
        <EditorToolbar
          headingLevel={headingLevelOfLine(currentLine)}
          compact={mode === "preview"}
          embedded
          onCommand={(command: EditorCommand) => {
            const done = editorRef.current?.runCommand(command);
            if (done === false) onNotice?.("当前位置不支持该格式（例如围栏代码块内）");
          }}
        />

        <div className="doc-controls" role="group" aria-label="文档操作">
          {onBookmark ? <button type="button" className="btn reading-bookmark-button" aria-label="添加书签" data-testid="add-bookmark"
            data-ui-hint="添加当前位置书签" data-ui-shortcut="Ctrl Shift B" onClick={() => onBookmark()}><Icon name="book" size={15} /></button> : null}
          <span className="doc-meta">
            <span className={`chip encoding-chip${notUtf8 ? " chip-warn" : ""}`} data-motion-surface
              aria-disabled={busy || undefined} title="选择保存时使用的文件编码（UTF-8、GBK 等）">
              <select
                className="encoding-select"
                aria-label="文件编码"
                data-testid="encoding-chip"
                value={file.encoding}
                disabled={busy}
                onChange={(event) => onEncodingChange(event.target.value as TextEncoding)}
              >
                {TEXT_ENCODING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Icon name="chevron" size={12} className="encoding-chevron" />
            </span>
          </span>

          {/* 当前视图与箭头组成紧凑下拉；原生 select 保留键盘与辅助功能操作。 */}
          {effectiveMode === "split" ? <button className="btn" onClick={onVerticalSplitChange} aria-label="切换分屏方向">{verticalSplit ? "左右分屏" : "上下分屏"}</button> : null}
          <span className="doc-view-switch" data-view={effectiveMode} data-motion-surface
            title={markdown ? "切换文档视图（Ctrl+\\）" : "只有 Markdown 文件支持分屏和渲染预览"}>
            <Icon name={effectiveMode === "source" ? "code" : effectiveMode === "split" ? "split" : "preview"} size={14} className="view-current-icon" />
            <select className="view-mode-select" aria-label="视图模式" data-testid="view-mode-select"
              data-ui-hint={markdown ? "切换源码、分屏或预览" : "此文件仅支持源码视图"} data-ui-shortcut={markdown ? "Ctrl \\" : undefined}
              value={effectiveMode} onChange={(event) => {
                const next = event.target.value as ViewMode;
                if (next === "source" || (markdown && (next === "split" || next === "preview"))) onModeChange(next);
              }}>
              {(
                [
                  ["source", "源码"],
                  ["split", "分屏"],
                  ["preview", "预览"],
                ] as const
              ).map(([value, label]) => (
                <option key={value} value={value} disabled={!markdown && value !== "source"}
                  data-testid={`view-${value}`}>
                  {label}
                </option>
              ))}
            </select>
            <Icon name="chevron" size={12} className="view-chevron" />
          </span>

          {onExport && markdown ? <button type="button" className="btn doc-export-button" aria-label="导出当前文档" data-testid="export-document" disabled={exportBusy}
            onClick={event => openContextMenu?.(event, "导出当前文档", [
              { id: "html", label: "独立 HTML", icon: "document", onSelect: () => onExport("html") },
              { id: "pdf", label: "PDF 文档", icon: "document", onSelect: () => onExport("pdf") },
              { id: "docx", label: "Word 文档（可编辑公式）", icon: "document", onSelect: () => onExport("docx") },
              { id: "png", label: "PNG 长图 · 全文", icon: "document", onSelect: () => onExport("png") },
              { id: "png-selection", label: "PNG 长图 · 选中内容", icon: "document", disabled: sourceRange.from === sourceRange.to, onSelect: () => onExport("png", sourceRange) },
            ])}>
            <Icon name="document" size={14}/><span>{exportBusy ? "导出中…" : "导出"}</span><Icon name="chevron" size={12}/>
          </button> : null}
          <button
            type="button"
            className="btn btn-primary doc-save-button"
            onClick={onSave}
            disabled={busy || !isDirty}
            title={externallyChanged ? "磁盘文件已变化，请先处理冲突提示" : isDirty ? "保存（有未保存的改动）" : "已保存"}
            data-testid="save"
            data-save-state={externallyChanged ? "conflict" : isDirty ? "modified" : "saved"}
            data-ui-hint={externallyChanged ? "请先处理磁盘文件冲突" : "保存文档"} data-ui-shortcut="Ctrl S"
          >
            <Icon name={externallyChanged ? "alert" : isDirty ? "save" : "check"} size={14} />{isDirty || externallyChanged ? "保存" : "已保存"}
          </button>
        </div>
      </div>

      {notUtf8 ? (
        <p className="hint hint-warn" data-testid="encoding-warning">
          该文件不是 UTF-8（探测为 {file.encoding}）。保存时会按原编码写回；若内容出现该编码无法
          表示的字符，保存会被拒绝而不会损坏文件。
        </p>
      ) : null}

      {externallyChanged ? (
        <div className="banner banner-warn" role="alert" data-testid="conflict-banner">
          <span>磁盘上的这个文件已被其他程序修改。你的改动尚未丢失，请选择处理方式。</span>
          <span className="banner-actions">
            <button type="button" className="btn" onClick={() => {
              const request = ++compareRequest.current;
              void readDisk?.().then(text => { if (request === compareRequest.current) setDiskText(text); }).catch(error => onNotice?.(`读取磁盘版本失败：${String(error)}`));
            }}>并排对比</button>
            <button type="button" className="btn" onClick={onReload} data-testid="reload-from-disk">
              加载磁盘版本
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={onOverwrite}
              data-testid="overwrite-disk"
            >
              以我为准覆盖
            </button>
          </span>
        </div>
      ) : null}

      {diskText !== null ? <section className="conflict-comparison" aria-label="版本对比">
        <header>版本对比（只读）<button className="btn" onClick={() => setDiskText(null)}>关闭对比</button></header>
        <div><label>我的版本<textarea readOnly value={file.text} aria-label="我的版本" /></label><label>磁盘版本<textarea readOnly value={diskText} aria-label="磁盘版本" /></label></div>
      </section> : null}

      <div
        className={`doc-body doc-body-${mode}${verticalSplit && mode === "split" ? " doc-body-vertical" : ""}`}
        data-testid="doc-body"
        data-mode={mode}
        ref={bodyRef}
        style={mode === "split" && markdown ? verticalSplit ? { gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: splitColumns(splitRatio) } : { gridTemplateColumns: splitColumns(splitRatio) } : undefined}
      >
        <div className="editor-slot" hidden={mode === "preview"} aria-hidden={mode === "preview"}
          onContextMenu={showSourceMenu} onKeyDown={(event) => { if (isContextMenuKey(event)) showSourceMenu(event); }}>
          <SourceEditor
            tabSize={tabSize}
            ref={editorRef}
            value={file.text}
            path={file.path}
            onChange={onChange}
            editorState={editorState}
            editorStateJSON={editorStateJSON}
            onEditorStateChange={onEditorStateChange}
            onCaretChange={handleCaretChange}
            onSelectionChange={handleSourceSelection}
            selection={sourceRange}
            scrollTop={viewState.sourceScrollTop}
            onScrollTopChange={(scrollTop) => patchViewState({ sourceScrollTop: scrollTop })}
          />
        </div>

        {mode === "split" && markdown ? (
          <SplitHandle
            vertical={verticalSplit}
            containerRef={bodyRef}
            ratio={splitRatio}
            onChange={onSplitRatioChange}
          />
        ) : null}

        {mode === "source" || !markdown ? null : (
          // key 用路径：换文件时重新挂载，预览立刻显示新文件，且滚动位置回到顶部
          <PreviewPane
          key={documentId}
            markdown={file.text}
            sourceRange={sourceRange}
            onSourceSelection={handlePreviewSelection}
            onSourceEdit={handlePreviewSourceEdit}
            onFormatCommand={handlePreviewFormatCommand}
            onUndo={handlePreviewUndo}
            onRedo={handlePreviewRedo}
            contextMenuItems={documentMenuItems}
            containerRef={previewRef}
            onHeadings={onHeadings}
            onRendered={handlePreviewReady}
            onBookmark={onBookmark}
            onNotice={onNotice}
            onOpenRelative={onOpenRelative}
            imageSrc={imageSrc}
          />
        )}
      </div>
    </section>
  );
}
