import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";

import type { EditorCommand } from "../editor/commands";
import type { SourceRange } from "../markdown/sourceRanges";
import { Icon, type IconName } from "./Icon";

export interface SelectionToolbarAnchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface SelectionToolbarProps {
  anchor: SelectionToolbarAnchor;
  range: SourceRange;
  onCommand(command: EditorCommand, range: SourceRange): void;
}

const ACTIONS: Array<{ label: string; icon: IconName; command: EditorCommand; id: string }> = [
  { id: "bold", label: "加粗", icon: "bold", command: { type: "wrap", marker: "**" } },
  { id: "italic", label: "斜体", icon: "italic", command: { type: "wrap", marker: "*" } },
  { id: "strikethrough", label: "删除线", icon: "strikethrough", command: { type: "wrap", marker: "~~" } },
  { id: "inline-code", label: "行内代码", icon: "code", command: { type: "wrap", marker: "`" } },
  { id: "link", label: "链接", icon: "link", command: { type: "link" } },
  { id: "image", label: "图片", icon: "image", command: { type: "image" } },
  { id: "inline-math", label: "行内公式", icon: "math", command: { type: "inlineMath" } },
  { id: "clear", label: "清除行内格式", icon: "format-clear", command: { type: "clearInlineFormatting" } },
];

export function SelectionToolbar({ anchor, range, onCommand }: SelectionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; ready: boolean }>({ left: 0, top: 0, ready: false });

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;

    const place = (): void => {
      const bounds = toolbar.getBoundingClientRect();
      const margin = 8;
      const left = Math.max(margin, Math.min(
        (anchor.left + anchor.right - bounds.width) / 2,
        window.innerWidth - bounds.width - margin,
      ));
      const above = anchor.top - bounds.height - 9;
      const top = above >= margin
        ? above
        : Math.min(anchor.bottom + 9, window.innerHeight - bounds.height - margin);
      setPosition({ left, top: Math.max(margin, top), ready: true });
    };

    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(toolbar);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor]);

  const retainSelection = (event: PointerEvent<HTMLDivElement>): void => {
    // Keep the browser's preview selection alive until the formatting command
    // has been mapped back to the source document.
    event.preventDefault();
    event.stopPropagation();
  };

  const style: CSSProperties = {
    left: position.left,
    top: position.top,
    visibility: position.ready ? "visible" : "hidden",
  };

  return createPortal(
    <div
      ref={toolbarRef}
      className="preview-selection-toolbar"
      role="toolbar"
      aria-label="选中文字格式"
      data-testid="selection-toolbar"
      style={style}
      onPointerDown={retainSelection}
      onClick={event => event.stopPropagation()}
    >
      {ACTIONS.map((action, index) => (
        <span className="selection-toolbar-action" key={action.id}>
          {index === 4 || index === 6 || index === 7
            ? <span className="selection-toolbar-divider" aria-hidden="true" />
            : null}
          <button
            type="button"
            className="selection-toolbar-button"
            aria-label={action.label}
            title={action.label}
            data-testid={`selection-format-${action.id}`}
            onClick={() => onCommand(action.command, range)}
          >
            <Icon name={action.icon} size={15} />
          </button>
        </span>
      ))}
    </div>,
    document.body,
  );
}
