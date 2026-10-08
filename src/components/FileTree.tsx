/**
 * 文件树（R-03 / R-04 / R-06）。
 *
 * 刻意做成"数据由上层给"的受控组件：自己不管加载、不管展开状态，
 * 因此可以用纯 props 直接测试，也便于将来换成虚拟滚动。
 * 编辑状态（新建/重命名的输入框）也由上层持有——侧栏的「新建」按钮在树之外，
 * 状态放在一处才不会出现"两个地方都能开始编辑"的错乱。
 *
 * 无障碍取舍：没有使用 `role="tree"`——嵌套 `<ul>` 需要配套的 `group` 角色才合法，
 * 用错的 ARIA 比不用更糟。这里给目录按钮加 `aria-expanded`，语义已经足够。
 */

import { useEffect, useRef, useState } from "react";

import { extensionOf, validateEntryName } from "../storage/paths";
import { Icon } from "./Icon";
import type { DirEntry, RelPath } from "../storage/types";
import type { TreeEntryKind } from "../workspace/useWorkspace";
import { isContextMenuKey, type ContextMenuTrigger } from "./ContextMenu";

/** 文件树里正在进行的一次编辑（R-06） */
export type TreeEdit =
  | { kind: "create"; parent: RelPath; entryKind: TreeEntryKind; markdown?: boolean; defaultMarkdown?: boolean; workspaceRoot?: string }
  | { kind: "rename"; path: RelPath; currentName: string; workspaceRoot?: string };

export interface FileTreeProps {
  entriesFor(path: RelPath): DirEntry[];
  isExpanded(path: RelPath): boolean;
  currentPath: RelPath | null;
  onToggle(path: RelPath): void;
  onOpen(path: RelPath): void;
  /** 当前渲染的目录（相对工作区根）；默认根目录 */
  path?: RelPath;
  depth?: number;
  /** 正在进行的编辑；null 表示没有 */
  edit?: TreeEdit | null;
  onEditChange?(next: TreeEdit | null): void;
  onCreate?(parent: RelPath, name: string, kind: TreeEntryKind): void;
  onCreateMarkdown?(parent: RelPath): void;
  onRename?(path: RelPath, newName: string): void;
  onRemove?(path: RelPath): void;
  onContextMenu?(event: ContextMenuTrigger, entry: DirEntry): void;
}

/**
 * 行内名字输入框。
 *
 * 本地校验（`validateEntryName`）是关键：大多数非法名字能在敲回车之前就说清楚，
 * 而不是提交后弹一个后端错误。Enter 提交、Esc 取消是文件管理器的通用约定。
 */
function EntryNameInput({
  initialValue,
  placeholder,
  testId,
  depth,
  onCommit,
  onCancel,
  markdown = false,
  defaultMarkdown = false,
}: {
  initialValue: string;
  placeholder: string;
  testId: string;
  depth: number;
  onCommit(name: string): void;
  onCancel(): void;
  markdown?: boolean;
  defaultMarkdown?: boolean;
}) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    // 重命名时全选原名：直接输入即替换，按 → 可保留后缀
    inputRef.current?.select();
  }, []);

  const commit = (): void => {
    const name = markdown && value.trim() !== "" && !/\.md$/i.test(value)
      ? `${value}.md`
      : defaultMarkdown && value.trim() !== "" && extensionOf(value) === ""
        ? `${value}.md`
        : value;
    const invalid = validateEntryName(name);
    if (invalid !== null) {
      setError(invalid);
      return;
    }
    onCommit(name);
  };

  return (
    <span className="tree-edit" style={{ paddingLeft: `${8 + depth * 14}px` }}>
      <input
        ref={inputRef}
        className={`tree-edit-input${error === null ? "" : " is-invalid"}`}
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        aria-invalid={error !== null}
        data-testid={testId}
        onChange={(event) => {
          setValue(event.target.value);
          if (error !== null) setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        onBlur={onCancel}
      />
      {error === null ? null : (
        <span className="tree-edit-error" role="alert" data-testid={`${testId}-error`}>
          {error}
        </span>
      )}
    </span>
  );
}

export function FileTree({
  entriesFor,
  isExpanded,
  currentPath,
  onToggle,
  onOpen,
  path = "",
  depth = 0,
  edit = null,
  onEditChange,
  onCreate,
  onCreateMarkdown,
  onRename,
  onRemove,
  onContextMenu,
}: FileTreeProps) {
  const entries = entriesFor(path);
  const creatingHere = edit?.kind === "create" && edit.parent === path;
  const actionsAvailable = onCreateMarkdown !== undefined || onRename !== undefined || onRemove !== undefined;

  if (entries.length === 0 && !creatingHere) {
    return path === "" ? (
      <p className="tree-empty">没有可显示的文件</p>
    ) : (
      <p className="tree-empty tree-empty-nested" style={{ paddingLeft: `${10 + depth * 14}px` }}>
        （空目录）
      </p>
    );
  }

  return (
    <ul className="tree">
      {creatingHere ? (
        <li>
          <EntryNameInput
            initialValue={edit.markdown || edit.defaultMarkdown ? "新建文档.md" : ""}
            placeholder={edit.markdown
              ? "Markdown 文件名（自动补全 .md）"
              : edit.defaultMarkdown
                ? "文件名（默认 .md；可写 .txt 等扩展名）"
                : edit.entryKind === "directory" ? "新文件夹名" : "新文件名"}
            testId="tree-create-input"
            depth={depth}
            markdown={edit.markdown}
            defaultMarkdown={edit.defaultMarkdown}
            onCommit={(name) => onCreate?.(path, name, edit.entryKind)}
            onCancel={() => onEditChange?.(null)}
          />
        </li>
      ) : null}

      {entries.map((entry) => {
        const isDirectory = entry.kind === "directory";
        const expanded = isDirectory && isExpanded(entry.path);
        const isCurrent = entry.path === currentPath;
        const renaming = edit?.kind === "rename" && edit.path === entry.path;

        return (
          <li key={entry.path}>
            <div className="tree-row">
              {renaming ? (
                <EntryNameInput
                  initialValue={edit.currentName}
                  placeholder="新名字"
                  testId="tree-rename-input"
                  depth={depth}
                  onCommit={(name) => onRename?.(entry.path, name)}
                  onCancel={() => onEditChange?.(null)}
                />
              ) : (
                <button
                  type="button"
                  className={`tree-item${isCurrent ? " is-current" : ""}`}
                  style={{ paddingLeft: `${8 + depth * 14}px` }}
                  aria-expanded={isDirectory ? expanded : undefined}
                  onClick={() => (isDirectory ? onToggle(entry.path) : onOpen(entry.path))}
                  data-testid={`tree-item-${entry.path}`}
                  onContextMenu={(event) => onContextMenu?.(event, entry)}
                  onKeyDown={(event) => { if (isContextMenuKey(event)) onContextMenu?.(event, entry); }}
                >
                  <span className="tree-glyph" aria-hidden="true">
                    <Icon name={isDirectory ? (expanded ? "folder-open" : "folder") : "document"} size={15} />
                  </span>
                  <span className="tree-label">{entry.name}</span>
                </button>
              )}

              {actionsAvailable && !renaming ? (
                <span className="tree-actions">
                  {isDirectory && onCreateMarkdown ? (
                    <button
                      type="button"
                      className="tree-action"
                      title={`在 ${entry.name} 中新建 Markdown 文件`}
                      aria-label={`在 ${entry.name} 中新建 Markdown 文件`}
                      data-ui-hint="新建 Markdown 文件"
                      data-testid={`tree-new-markdown-${entry.path || "root"}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onCreateMarkdown(entry.path);
                      }}
                    >
                      <Icon name="document-plus" size={13} />
                    </button>
                  ) : null}
                  {onRename === undefined ? null : (
                    <button
                      type="button"
                      className="tree-action"
                      title={`重命名 ${entry.name}`}
                      aria-label={`重命名 ${entry.name}`}
                      data-ui-hint={`重命名 ${entry.name}`}
                      data-testid={`tree-rename-${entry.path}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onEditChange?.({ kind: "rename", path: entry.path, currentName: entry.name });
                      }}
                    >
                      <Icon name="edit" size={13} />
                    </button>
                  )}
                  {onRemove === undefined ? null : (
                    <button
                      type="button"
                      className="tree-action tree-action-danger"
                      title={`删除 ${entry.name}`}
                      aria-label={`删除 ${entry.name}`}
                      data-ui-hint={`删除 ${entry.name}`}
                      data-testid={`tree-remove-${entry.path}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onRemove(entry.path);
                      }}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </span>
              ) : null}
            </div>

            {expanded ? (
              <FileTree
                entriesFor={entriesFor}
                isExpanded={isExpanded}
                currentPath={currentPath}
                onToggle={onToggle}
                onOpen={onOpen}
                path={entry.path}
                depth={depth + 1}
                edit={edit}
                onEditChange={onEditChange}
                onCreate={onCreate}
                onCreateMarkdown={onCreateMarkdown}
                onRename={onRename}
                onRemove={onRemove}
                onContextMenu={onContextMenu}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
