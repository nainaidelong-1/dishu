/**
 * 状态栏（R-30）：工作区、当前文件、光标位置、字数、保存状态与最近一次操作的反馈。
 */

import type { Eol, RelPath } from "../storage/types";
import { countWords } from "../workspace/caret";
import { Icon } from "./Icon";

export interface StatusBarProps {
  workspaceName: string | null;
  filePath: RelPath | null;
  eol: Eol | null;
  isDirty: boolean;
  externallyChanged: boolean;
  text: string;
  caret: { line: number; column: number };
  status: string;
}

export function StatusBar({
  workspaceName,
  filePath,
  eol,
  isDirty,
  externallyChanged,
  text,
  caret,
  status,
}: StatusBarProps) {
  const saveState = !filePath ? "—" : isDirty ? "未保存" : "已保存";

  return (
    <footer className="statusbar" data-testid="statusbar">
      <span className="status-item" data-testid="status-workspace">
        {workspaceName ?? "未打开工作区"}
      </span>
      <span className="status-item" title={filePath ?? undefined} data-testid="status-path">
        {filePath ?? "—"}
      </span>
      <span className="status-item" data-testid="status-caret">
        行 {caret.line}，列 {caret.column}
      </span>
      <span className="status-item" data-testid="status-words">
        {countWords(text)} 字
      </span>
      {filePath && eol ? <span className="status-item status-eol" data-testid="status-eol"
        title={eol === "crlf"
          ? "CRLF：回车与换行两个字符，Windows 文件常见的换行格式。保存时保留原格式。"
          : "LF：一个换行字符，Linux/macOS 文件常见的换行格式。保存时保留原格式。"}>
        换行：{eol === "crlf" ? "CRLF" : "LF"}
      </span> : null}
      <span
        className={`status-item${isDirty ? " is-dirty" : ""}${externallyChanged ? " is-warn" : ""}`}
        data-testid="status-save-state"
      >
        {filePath && !isDirty && !externallyChanged ? <Icon name="check" size={12} /> : null}
        {externallyChanged ? "磁盘已变更" : saveState}
      </span>
      <span className="status-item status-message" data-testid="status-message">
        {status}
      </span>
    </footer>
  );
}
