/**
 * 文档区工具栏（R-38）：格式设置 + 插入模块。
 *
 * 刻意不做成"所见即所得的工具栏"：本产品的编辑器是源码编辑器（需求 2.2 非目标明确排除 WYSIWYG），
 * 所以这里的每个按钮都是一条**插入/格式命令**，改动直接落到源码上，预览随后更新。
 *
 * 「格式」显示当前行级别，「插入」添加模块，「文字样式」调整选中文字。
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { EditorCommand, HeadingLevel } from "../editor/commands";
import { Icon } from "./Icon";

export interface EditorToolbarProps {
  /** 当前光标所在行的标题级别（0 表示正文） */
  headingLevel: HeadingLevel;
  /** 预览模式只显示适用于所选文本的行内格式 */
  compact?: boolean;
  /** 与视图、编码和保存操作共用一行，不再显示单独的快捷键提示行。 */
  embedded?: boolean;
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

type MenuName = "heading" | "insert" | "text-style";

const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const TEXT_COLORS = [
  ["red", "红色", "light-dark(#b3261e, #f2b8b5)"],
  ["orange", "橙色", "light-dark(#8b5000, #ffb86b)"],
  ["yellow", "黄色", "light-dark(#705c00, #f1df8a)"],
  ["green", "绿色", "light-dark(#146c2e, #81c995)"],
  ["blue", "蓝色", "light-dark(#0b57d0, #a8c7fa)"],
  ["purple", "紫色", "light-dark(#6750a4, #d0bcff)"],
  ["pink", "粉色", "light-dark(#9c4146, #ffb2b7)"],
] as const;

export function EditorToolbar({ headingLevel, onCommand, compact = false, embedded = false }: EditorToolbarProps) {
  const [openMenu, setOpenMenu] = useState<MenuName | null>(null);
  const [fontSizeValue, setFontSizeValue] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  // 合并后工具栏会在窄面板中换行，弹窗仍应贴着触发按钮并完整留在该面板内。
  useLayoutEffect(() => {
    if (!embedded || openMenu === null) return;
    const root = rootRef.current;
    const boundary = root?.closest<HTMLElement>(".doc-toolbar");
    const popup = root?.querySelector<HTMLElement>(".toolbar-menu, .toolbar-format-popover");
    const anchor = popup?.parentElement;
    if (!boundary || !popup || !anchor) return;

    const position = (): void => {
      const bounds = boundary.getBoundingClientRect();
      const anchorBounds = anchor.getBoundingClientRect();
      popup.style.maxWidth = `${Math.max(0, boundary.clientWidth - 16)}px`;
      const width = popup.offsetWidth;
      const preferredLeft = openMenu === "text-style" ? anchorBounds.right - width : anchorBounds.left;
      const left = Math.max(bounds.left + 8, Math.min(preferredLeft, bounds.right - width - 8));
      popup.style.right = "auto";
      popup.style.left = `${left - anchorBounds.left}px`;
    };
    position();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(position);
    observer?.observe(boundary);
    window.addEventListener("resize", position);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [compact, embedded, openMenu]);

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

  const run = (command: EditorCommand, closeMenu = true): void => {
    onCommand(command);
    if (closeMenu) setOpenMenu(null);
  };

  return (
    <div className={`editor-toolbar${embedded ? " editor-toolbar--embedded" : ""}`} ref={rootRef}
      role="toolbar" aria-label="文字格式" data-compact={compact} data-testid="editor-toolbar">
      {!compact ? <>
      <div className="toolbar-menu-anchor">
        <button
          type="button"
          className="btn btn-ghost"
          aria-haspopup="menu"
          aria-expanded={openMenu === "heading"}
          onClick={() => setOpenMenu((open) => (open === "heading" ? null : "heading"))}
          data-testid="format-menu"
          title="设置标题格式（Ctrl+1…6 设标题，Ctrl+0 还原为正文）"
          data-ui-hint="设置标题级别或正文格式"
        >
          <Icon name="outline" size={14} />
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
          data-ui-hint="插入公式、表格或代码块"
        >
          <Icon name="plus" size={14} />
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

      <div className="toolbar-divider" aria-hidden="true" />
      </> : null}

      {/* 行内格式放在工具栏而不是快捷键：见 SourceEditor 里关于 Ctrl+B/I 被浏览器占用的说明 */}
      <button
        type="button"
        className="btn btn-ghost toolbar-icon-button"
        onClick={() => run({ type: "wrap", marker: "**" })}
        aria-label="加粗"
        title="加粗选中文本"
        data-ui-hint="加粗选中文字"
        data-testid="format-bold"
      >
        <Icon name="bold" size={17} />
      </button>
      <button
        type="button"
        className="btn btn-ghost toolbar-icon-button"
        onClick={() => run({ type: "wrap", marker: "*" })}
        aria-label="斜体"
        title="斜体"
        data-ui-hint="将选中文字设为斜体"
        data-testid="format-italic"
      >
        <Icon name="italic" size={17} />
      </button>
      <button
        type="button"
        className="btn btn-ghost toolbar-icon-button"
        onClick={() => run({ type: "wrapTag", tag: "u" })}
        aria-label="下划线"
        title="为选中文本添加或移除下划线"
        data-ui-hint="添加或移除下划线"
        data-testid="format-underline"
      >
        <Icon name="underline" size={17} />
      </button>
      <button
        type="button"
        className="btn btn-ghost toolbar-icon-button"
        onClick={() => run({ type: "link" })}
        aria-label="链接"
        title="插入链接"
        data-ui-hint="插入链接"
        data-testid="format-link"
      >
        <Icon name="link" size={16} />
      </button>

      <div className="toolbar-menu-anchor toolbar-style-anchor">
        <button
          type="button"
          className="btn btn-ghost toolbar-style-trigger"
          aria-haspopup="dialog"
          aria-expanded={openMenu === "text-style"}
          onClick={() => setOpenMenu((open) => (open === "text-style" ? null : "text-style"))}
          data-testid="text-style-menu"
          title="修改字号、文字颜色或高亮"
          data-ui-hint="字号 · 颜色 · 高亮"
        >
          <span className="toolbar-style-trigger-mark" aria-hidden="true">A</span>
          <span>文字样式</span>
          <span className="toolbar-chevron" aria-hidden="true">⌄</span>
        </button>

        {openMenu === "text-style" ? (
          <section className="toolbar-format-popover" role="dialog" aria-label="文字样式" data-testid="text-style-popover">
            <div className="toolbar-format-section">
              <label className="toolbar-format-label" htmlFor="toolbar-font-size">字号</label>
              <select
                id="toolbar-font-size"
                className="toolbar-font-size-select"
                value={fontSizeValue}
                onChange={(event) => {
                  const value = event.target.value;
                  setFontSizeValue("");
                  run({ type: "textStyle", property: "font-size", value: value === "reset" ? null : `${value}px` }, false);
                }}
                data-testid="format-font-size"
              >
                <option value="">选择字号</option>
                {FONT_SIZES.map((size) => <option key={size} value={size}>{size}px</option>)}
                <option value="reset">恢复默认</option>
              </select>
            </div>

            <div className="toolbar-format-section">
              <span className="toolbar-format-label">文字颜色</span>
              <div className="toolbar-color-row" role="group" aria-label="文字颜色">
                {TEXT_COLORS.map(([name, label, value]) => (
                  <button
                    key={name}
                    type="button"
                    className={`toolbar-color-swatch toolbar-color-swatch-${name}`}
                    style={{ backgroundColor: value }}
                    aria-label={label}
                    title={label}
                    onClick={() => run({ type: "textStyle", property: "color", value }, false)}
                    data-testid={`format-color-${name}`}
                  />
                ))}
                <label className="toolbar-custom-color" title="自定义颜色">
                  <input
                    type="color"
                    aria-label="自定义文字颜色"
                    defaultValue="#0b57d0"
                    onChange={(event) => run({ type: "textStyle", property: "color", value: event.target.value }, false)}
                    data-testid="format-color-custom"
                  />
                  <span aria-hidden="true">＋</span>
                </label>
                <button
                  type="button"
                  className="toolbar-color-reset"
                  onClick={() => run({ type: "textStyle", property: "color", value: null }, false)}
                  data-testid="format-color-reset"
                >
                  默认
                </button>
              </div>
            </div>

            <div className="toolbar-format-section toolbar-format-emphasis">
              <button
                type="button"
                className="toolbar-emphasis-button"
                onClick={() => run({ type: "wrapTag", tag: "mark" }, false)}
                data-testid="format-highlight"
              >
                <span className="toolbar-highlight-glyph" aria-hidden="true">ab</span>
                高亮
              </button>
              <span className="toolbar-format-caption">为选中文字添加柔和底色</span>
            </div>
          </section>
        ) : null}
      </div>

      {!compact && !embedded ? (
        <span className="editor-toolbar-hint">
          公式块 <kbd>Ctrl+Alt+M</kbd> · 标题 <kbd>Ctrl+1…6</kbd>
        </span>
      ) : null}
    </div>
  );
}
