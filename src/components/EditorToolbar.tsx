/**
 * 文档区工具栏（R-38）：格式设置 + 插入模块。
 *
 * 刻意不做成"所见即所得的工具栏"：本产品的编辑器是源码编辑器（需求 2.2 非目标明确排除 WYSIWYG），
 * 所以这里的每个按钮都是一条**插入/格式命令**，改动直接落到源码上，预览随后更新。
 *
 * 结构上只有两个下拉：「格式」（正文 / H1–H6）与「插入」（公式、表格、代码块…）。
 * 按钮文字显示当前行的实际格式，让人知道"现在按下去会发生什么"。
 */

import { useEffect, useRef, useState } from "react";

import type { EditorCommand, HeadingLevel } from "../editor/commands";

export interface EditorToolbarProps {
  /** 当前光标所在行的标题级别（0 表示正文） */
  headingLevel: HeadingLevel;
  /** 命令被调用；返回 false 表示该位置不支持（例如代码块里改标题） */
  onCommand(command: EditorCommand): void;
}

const HEADING_OPTIONS: Array<[HeadingLevel, string]> = [
  [0, "正文"],
  [1, "标题 1"],
  [2, "标题 2"],
  [3, "标题 3"],
  [4, "标题 4"],
  [5, "标题 5"],
  [6, "标题 6"],
];

const INSERT_OPTIONS: Array<[string, EditorCommand]> = [
  ["公式块", { type: "mathBlock" }],
  ["行内公式", { type: "inlineMath" }],
  ["表格", { type: "table" }],
  ["代码块", { type: "codeBlock" }],
  ["引用", { type: "quote" }],
  ["任务列表", { type: "taskList" }],
  ["链接", { type: "link" }],
  ["图片", { type: "image" }],
  ["分隔线", { type: "horizontalRule" }],
];

type MenuName = "heading" | "insert";

export function EditorToolbar({ headingLevel, onCommand }: EditorToolbarProps) {
  const [openMenu, setOpenMenu] = useState<MenuName | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // 点击别处 / 按 Esc 收起菜单
  useEffect(() => {
    if (openMenu === null) return;

    const onPointerDown = (event: PointerEvent): void => {
      if (rootRef.current?.contains(event.target as Node) !== true) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpenMenu(null);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const run = (command: EditorCommand): void => {
    onCommand(command);
    setOpenMenu(null);
  };

  return (
    <div className="editor-toolbar" ref={rootRef} data-testid="editor-toolbar">
      <div className="toolbar-menu-anchor">
        <button
          type="button"
          className="btn btn-ghost"
          aria-haspopup="menu"
          aria-expanded={openMenu === "heading"}
          onClick={() => setOpenMenu((open) => (open === "heading" ? null : "heading"))}
          data-testid="format-menu"
          title="设置标题格式（Ctrl+1…6 设标题，Ctrl+0 还原为正文）"
        >
          格式：{HEADING_OPTIONS.find(([level]) => level === headingLevel)?.[1] ?? "正文"}
        </button>

        {openMenu === "heading" ? (
          <div className="toolbar-menu" role="menu" aria-label="标题格式">
            {HEADING_OPTIONS.map(([level, label]) => (
              <button
                key={level}
                type="button"
                role="menuitemradio"
                aria-checked={headingLevel === level}
                className={`toolbar-menu-item${headingLevel === level ? " is-active" : ""}`}
                onClick={() => run({ type: "heading", level })}
                data-testid={`heading-${level}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="toolbar-menu-anchor">
        <button
          type="button"
          className="btn btn-ghost"
          aria-haspopup="menu"
          aria-expanded={openMenu === "insert"}
          onClick={() => setOpenMenu((open) => (open === "insert" ? null : "insert"))}
          data-testid="insert-menu"
          title="插入模块"
        >
          插入
        </button>

        {openMenu === "insert" ? (
          <div className="toolbar-menu" role="menu" aria-label="插入模块">
            {INSERT_OPTIONS.map(([label, command]) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                className="toolbar-menu-item"
                onClick={() => run(command)}
                data-testid={`insert-${command.type}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* 行内格式放在工具栏而不是快捷键：见 SourceEditor 里关于 Ctrl+B/I 被浏览器占用的说明 */}
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => run({ type: "wrap", marker: "**" })}
        title="加粗选中文本"
        data-testid="format-bold"
      >
        加粗
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => run({ type: "wrap", marker: "*" })}
        title="斜体"
        data-testid="format-italic"
      >
        斜体
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => run({ type: "link" })}
        title="插入链接"
        data-testid="format-link"
      >
        链接
      </button>

      <span className="editor-toolbar-hint">
        公式块 <kbd>Ctrl+Alt+M</kbd> · 标题 <kbd>Ctrl+1…6</kbd>
      </span>
    </div>
  );
}
