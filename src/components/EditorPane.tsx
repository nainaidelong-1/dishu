/**
 * 文档区（R-08 / R-10 / R-11 / R-12 的界面部分，外加 R-16/R-19/R-20 的预览）。
 *
 * 三种视图模式：源码 / 分屏 / 预览。分屏是默认——本工具的第一场景是"看项目文档"，
 * 同时看到源码与结果是这个场景下最省事的默认。
 *
 * 源码仍用原生 `<textarea>` 承载：这是刻意的过渡选择——它让"打开 → 编辑 → 保存"
 * 这条主链路现在就能端到端跑通与测试；接入 CodeMirror 6 时只替换本组件内部，
 * 上层状态（脏标记、冲突处理、保存流程、预览）完全复用，不是白做的。
 * 代价也如实承认：源码视图目前**没有语法高亮与行号**（R-08 只到"能编辑"）。
 */

import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { caretPosition } from "../workspace/caret";
import type { OpenFileState } from "../workspace/useWorkspace";
import { PreviewPane } from "./PreviewPane";

export type ViewMode = "source" | "split" | "preview";

const MARKDOWN_EXTENSIONS = [".md", ".markdown", ".mdown", ".mkd"];

/** 是否是 Markdown 文件——决定默认视图模式（非 Markdown 没有渲染的意义） */
export function isMarkdownPath(path: string): boolean {
  const lower = path.toLowerCase();
  return MARKDOWN_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export interface EditorPaneProps {
  file: OpenFileState | null;
  isDirty: boolean;
  /** 磁盘上的内容已被外部修改（R-12） */
  externallyChanged: boolean;
  busy: boolean;
  onChange(text: string): void;
  onSave(): void;
  onReload(): void;
  onOverwrite(): void;
  onCaretChange(position: { line: number; column: number }): void;
  /** 预览区里链接相关的中性反馈 */
  onNotice?(message: string): void;
}

export function EditorPane({
  file,
  isDirty,
  externallyChanged,
  busy,
  onChange,
  onSave,
  onReload,
  onOverwrite,
  onCaretChange,
  onNotice,
}: EditorPaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<ViewMode>("split");

  // 切换文件时把光标位置复位到开头，避免沿用上一个文档的位置
  useEffect(() => {
    onCaretChange({ line: 1, column: 1 });
  }, [file?.path, onCaretChange]);

  // 换文件时复位视图模式：非 Markdown 直接给源码视图
  useEffect(() => {
    if (file === null) return;
    setMode(isMarkdownPath(file.path) ? "split" : "source");
  }, [file?.path]);

  if (!file) {
    return (
      <section className="document" aria-label="文档区">
        {/* 空状态要给一个视觉锚点与一句可执行的下一步，不然只是一大片空白 */}
        <div className="document-empty">
          <span className="empty-glyph" aria-hidden="true" />
          <p className="empty-title">还没有打开文档</p>
          <p className="empty-hint">从左侧文件树里选一个文件开始。</p>
        </div>
      </section>
    );
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    onChange(event.target.value);
    onCaretChange(caretPosition(event.target.value, event.target.selectionStart ?? 0));
  };

  const reportCaret = (): void => {
    const element = textareaRef.current;
    if (!element) return;
    onCaretChange(caretPosition(file.text, element.selectionStart ?? 0));
  };

  const notUtf8 = file.encoding.toLowerCase() !== "utf-8";
  const markdown = isMarkdownPath(file.path);

  return (
    <section className="document" aria-label="文档区">
      <div className="doc-toolbar">
        <span className="doc-path" data-testid="current-path" title={file.path}>
          {file.path}
          {isDirty ? (
            <span className="dot-dirty" data-testid="dirty-dot" title="有未保存的改动">
              ●
            </span>
          ) : null}
        </span>

        <span className="doc-meta">
          <span className="chip" data-testid="eol-chip">
            行尾 {file.eol === "crlf" ? "CRLF" : "LF"}
          </span>
          <span className={`chip${notUtf8 ? " chip-warn" : ""}`} data-testid="encoding-chip">
            {file.encoding}
          </span>
        </span>

        {/* 视图切换：用分段控件而不是三个按钮，视觉上是一个整体的"开关" */}
        <div className="segmented" role="group" aria-label="视图模式">
          {(
            [
              ["source", "源码"],
              ["split", "分屏"],
              ["preview", "预览"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`segmented-item${mode === value ? " is-active" : ""}`}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              disabled={!markdown && value !== "source"}
              title={!markdown && value !== "source" ? "只有 Markdown 文件有渲染预览" : undefined}
              data-testid={`view-${value}`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onSave}
          disabled={busy || !isDirty}
          data-testid="save"
        >
          保存
        </button>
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

      <div className={`doc-body doc-body-${mode}`} data-testid="doc-body" data-mode={mode}>
        {mode === "preview" ? null : (
          <textarea
            ref={textareaRef}
            className="editor-area"
            aria-label="文档源码"
            spellCheck={false}
            value={file.text}
            onChange={handleChange}
            onSelect={reportCaret}
            onKeyUp={reportCaret}
            onClick={reportCaret}
            data-testid="editor"
          />
        )}

        {mode === "source" || !markdown ? null : (
          // key 用路径：换文件时重新挂载，预览立刻显示新文件，且滚动位置回到顶部
          <PreviewPane
            key={file.path}
            markdown={file.text}
            onNotice={onNotice}
          />
        )}
      </div>
    </section>
  );
}
