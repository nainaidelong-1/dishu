/**
 * 状态栏（R-30）：工作区、当前文件、光标位置、字数、保存状态与最近一次操作的反馈。
 */

import type { RelPath } from "../storage/types";
import { countWords } from "../workspace/caret";
import { Icon } from "./Icon";

export interface StatusBarProps {
  workspaceName: string | null;
  filePath: RelPath | null;
  isDirty: boolean;
  externallyChanged: boolean;
  text: string;
  caret: { line: number; column: number };
  status: string;
}

export function StatusBar({
  workspaceName,
  filePath,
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
