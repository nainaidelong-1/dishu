/**
 * 编辑区（R-08 / R-10 / R-11 / R-12 的界面部分）。
 *
 * 当前用原生 `<textarea>` 承载编辑：这是刻意的过渡选择——它让"打开 → 编辑 → 保存"
 * 这条主链路现在就能端到端跑通与测试；等接入 CodeMirror 6 时只替换本组件内部，
 * 上层状态（脏标记、冲突处理、保存流程）完全复用，不是白做的。
 */

import { useEffect, useRef, type ChangeEvent } from "react";

import { caretPosition } from "../workspace/caret";
import type { OpenFileState } from "../workspace/useWorkspace";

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
}: EditorPaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 切换文件时把光标位置复位到开头，避免沿用上一个文档的位置
  useEffect(() => {
    onCaretChange({ line: 1, column: 1 });
  }, [file?.path, onCaretChange]);

  if (!file) {
    return (
      <section className="editor" aria-label="编辑区">
        <p className="editor-empty">从左侧文件树里选一个文件开始。</p>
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

  return (
    <section className="editor" aria-label="编辑区">
      <div className="editor-bar">
        <span className="editor-path" data-testid="current-path" title={file.path}>
          {file.path}
          {isDirty ? (
            <span className="dot-dirty" data-testid="dirty-dot" title="有未保存的改动">
              ●
            </span>
          ) : null}
        </span>

        <span className="editor-meta">
          <span className="chip" data-testid="eol-chip">
            行尾 {file.eol === "crlf" ? "CRLF" : "LF"}
          </span>
          <span className={`chip${notUtf8 ? " chip-warn" : ""}`} data-testid="encoding-chip">
            {file.encoding}
          </span>
        </span>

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

      <textarea
        ref={textareaRef}
        className="editor-area"
        aria-label="文档内容"
        spellCheck={false}
        value={file.text}
        onChange={handleChange}
        onSelect={reportCaret}
        onKeyUp={reportCaret}
        onClick={reportCaret}
        data-testid="editor"
      />
    </section>
  );
}
