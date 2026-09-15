/**
 * 文件树（R-03 / R-04）。
 *
 * 刻意做成"数据由上层给"的受控组件：自己不管加载、不管展开状态，
 * 因此可以用纯 props 直接测试，也便于将来换成虚拟滚动。
 *
 * 无障碍取舍：没有使用 `role="tree"`——嵌套 `<ul>` 需要配套的 `group` 角色才合法，
 * 用错的 ARIA 比不用更糟。这里给目录按钮加 `aria-expanded`，语义已经足够。
 */

import type { DirEntry, RelPath } from "../storage/types";

export interface FileTreeProps {
  entriesFor(path: RelPath): DirEntry[];
  isExpanded(path: RelPath): boolean;
  currentPath: RelPath | null;
  onToggle(path: RelPath): void;
  onOpen(path: RelPath): void;
  /** 当前渲染的目录（相对工作区根）；默认根目录 */
  path?: RelPath;
  depth?: number;
}

export function FileTree({
  entriesFor,
  isExpanded,
  currentPath,
  onToggle,
  onOpen,
  path = "",
  depth = 0,
}: FileTreeProps) {
  const entries = entriesFor(path);

  if (entries.length === 0) {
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
      {entries.map((entry) => {
        const isDirectory = entry.kind === "directory";
        const expanded = isDirectory && isExpanded(entry.path);
        const isCurrent = entry.path === currentPath;

        return (
          <li key={entry.path}>
            <button
              type="button"
              className={`tree-item${isCurrent ? " is-current" : ""}`}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              aria-expanded={isDirectory ? expanded : undefined}
              onClick={() => (isDirectory ? onToggle(entry.path) : onOpen(entry.path))}
              data-testid={`tree-item-${entry.path}`}
            >
              <span className="tree-glyph" aria-hidden="true">
                {isDirectory ? (expanded ? "▾" : "▸") : "·"}
              </span>
              <span className="tree-label">{entry.name}</span>
            </button>

            {expanded ? (
              <FileTree
                entriesFor={entriesFor}
                isExpanded={isExpanded}
                currentPath={currentPath}
                onToggle={onToggle}
                onOpen={onOpen}
                path={entry.path}
                depth={depth + 1}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
