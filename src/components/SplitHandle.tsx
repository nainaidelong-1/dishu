/**
 * 分屏分隔条（R-36）。
 *
 * 设计要点：
 *
 * 1. **拖动过程不走 React**。每一帧都 `setState` 会把整棵树（源码编辑器 + 预览 + 大纲）
 *    重渲染一遍，拖起来会顿。这里拖动时**直接改容器的 `grid-template-columns`**，
 *    只在 `pointerup` 时把最终比例交回去持久化。
 * 2. **最小宽度按容器实宽换算**成比例上下限，而不是写死 20%/80%——
 *    窗口很窄时固定比例会把某一侧压到 100px 以下。
 * 3. **拖动期间给容器加 `is-resizing` 类**：禁掉文本选择，并让预览区 `pointer-events: none`。
 *    否则指针一旦滑进预览/编辑器上，事件就被对方拿走，拖拽会中途断掉。
 * 4. 分隔条本身可聚焦、可用方向键调整（a11y），双击复位均分。
 */

import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { MutableRefObject } from "react";

/** 每侧至少保留的像素宽度 */
export const MIN_SIDE_PX = 240;

/** 比例上下限：即便容器很窄也不会把一侧压没 */
export const MIN_SPLIT_RATIO = 0.15;
export const MAX_SPLIT_RATIO = 0.85;

/** 键盘一次调整的幅度；按住 Shift 加速 */
const KEY_STEP = 0.02;
const KEY_STEP_FAST = 0.1;

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

/**
 * 由指针位置算出比例。两侧都要留够 MIN_SIDE_PX，因此在窄容器里
 * 可用的比例区间会自动收窄；容器窄到连两侧最小宽度都放不下时退回 0.5。
 */
export function ratioFromPointer(clientX: number, rect: { left: number; width: number }): number {
  if (rect.width <= 0) return 0.5;

  const minRatio = Math.max(MIN_SPLIT_RATIO, MIN_SIDE_PX / rect.width);
  const maxRatio = Math.min(MAX_SPLIT_RATIO, 1 - MIN_SIDE_PX / rect.width);
  if (minRatio >= maxRatio) return 0.5;

  const raw = (clientX - rect.left) / rect.width;
  return Math.min(maxRatio, Math.max(minRatio, raw));
}

/** 生成 grid 列定义。handle 占固定宽度，两侧按比例分剩余空间 */
export function splitColumns(ratio: number): string {
  const clamped = clampSplitRatio(ratio);
  // 必须收敛精度：`1 - 0.7` 在浮点下是 0.30000000000000004，
  // 直接拼进 CSS 会得到又长又荒谬的列定义（也让断言无法书写）
  const left = Math.round(clamped * 10000) / 10000;
  const right = Math.round((1 - clamped) * 10000) / 10000;
  return `minmax(0, ${left}fr) var(--split-handle-w) minmax(0, ${right}fr)`;
}

export interface SplitHandleProps {
  vertical?: boolean;
  label?: string;
  testId?: string;
  /** 分屏容器（grid）的引用：拖动时需要它的实时宽度 */
  containerRef: MutableRefObject<HTMLDivElement | null>;
  /** 当前比例（0–1，表示源码侧占比） */
  ratio: number;
  /** 拖动结束/键盘调整后提交，用于持久化 */
  onChange(ratio: number): void;
}

export function SplitHandle({ containerRef, ratio, onChange, vertical = false, label, testId = "split-handle" }: SplitHandleProps) {
  const [dragging, setDragging] = useState(false);
  const draftRef = useRef(ratio);

  const paint = useCallback(
    (next: number): void => {
      const container = containerRef.current;
      if (container === null) return;
      draftRef.current = next;
      if (vertical) container.style.gridTemplateRows = splitColumns(next);
      else container.style.gridTemplateColumns = splitColumns(next);
    },
    [containerRef, vertical],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      // 只响应主键；避免右键菜单打断
      if (event.button !== 0) return;
      const container = containerRef.current;
      if (container === null) return;

      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
      container.classList.add("is-resizing");
      draftRef.current = ratio;
    },
    [containerRef, ratio],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const container = containerRef.current;
      if (container === null) return;
      const rect = container.getBoundingClientRect();
      paint(ratioFromPointer(vertical ? event.clientY : event.clientX, vertical ? { left: rect.top, width: rect.height } : rect));
    },
    [containerRef, paint, vertical],
  );

  const endDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      event.currentTarget.releasePointerCapture(event.pointerId);
      const container = containerRef.current;
      container?.classList.remove("is-resizing");
      setDragging(false);
      onChange(draftRef.current);
    },
    [containerRef, onChange],
  );

  const nudge = useCallback(
    (delta: number): void => {
      onChange(clampSplitRatio(ratio + delta));
    },
    [onChange, ratio],
  );

  return (
    <div
      className={`split-handle${dragging ? " is-dragging" : ""}`}
      role="separator"
      aria-orientation={vertical ? "horizontal" : "vertical"}
      aria-label={label ?? (vertical ? "调整源码与预览的高度比例" : "调整源码与预览的宽度比例")}
      aria-valuenow={Math.round(clampSplitRatio(ratio) * 100)}
      aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
      aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
      tabIndex={0}
      data-testid={testId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => onChange(0.5)}
      onKeyDown={(event) => {
        if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) {
          event.preventDefault();
          nudge(event.shiftKey ? -KEY_STEP_FAST : -KEY_STEP);
        } else if (event.key === (vertical ? "ArrowDown" : "ArrowRight")) {
          event.preventDefault();
          nudge(event.shiftKey ? KEY_STEP_FAST : KEY_STEP);
        }
      }}
    >
      <span className="split-handle-grip" aria-hidden="true" />
    </div>
  );
}
