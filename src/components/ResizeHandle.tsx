/**
 * 面板尺寸拖拽手柄（R-39）。
 *
 * 与 `SplitHandle`（R-36，分屏比例）同源，差别只有一个：这里调的是**像素尺寸**
 * （侧栏宽度、大纲高度），而那边是两个面板的比率。共用同一套经验：
 *
 * 1. **拖动过程不走 React**——直接写 CSS 变量。每帧 setState 会把文件树 + 编辑器 + 预览
 *    整棵树重渲染，拖起来会顿。
 * 2. **上下限既看配置也看容器**：除了配置里的 min/max，还要给"另一侧"留够空间
 *    （窗口窄的时候，侧栏不能把文档区挤没）。
 * 3. **拖动期间接管指针**：给容器加 `is-resizing`，禁掉文本选择并让子元素
 *    `pointer-events: none`，否则指针滑进文件树/编辑器就丢事件。
 * 4. 可聚焦、方向键可调、双击复位——与分隔条保持一致的操作习惯。
 */

import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { MutableRefObject } from "react";

export type ResizeOrientation = "vertical" | "horizontal";

/** 键盘一次调整的幅度；按住 Shift 加速 */
const STEP = 8;
const STEP_FAST = 32;

export function clampSize(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * 由指针位置算出尺寸。
 *
 * - `vertical`：手柄是竖条、左右拖动 → 尺寸 = 指针到容器左边的距离（侧栏宽度）；
 * - `horizontal`：手柄是横条、上下拖动 → 尺寸 = 容器底边到指针的距离（底部面板高度）。
 *
 * 上限还要被"另一侧至少留 otherMin"压一次，避免窗口变窄时把手柄拖过头。
 */
export function sizeFromPointer(
  orientation: ResizeOrientation,
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  min: number,
  max: number,
  otherMin: number,
): number {
  const raw =
    orientation === "vertical" ? clientX - rect.left : rect.top + rect.height - clientY;
  const extent = orientation === "vertical" ? rect.width : rect.height;
  const effectiveMax = Math.min(max, Math.max(min, extent - otherMin));
  return clampSize(raw, min, effectiveMax);
}

export interface ResizeHandleProps {
  /** vertical = 竖条（左右拖动改宽度）；horizontal = 横条（上下拖动改高度） */
  orientation: ResizeOrientation;
  /** 被调整尺寸的容器：拖动时需要它的实时矩形 */
  containerRef: MutableRefObject<HTMLElement | null>;
  /** 直接写入的 CSS 变量名，如 `--sidebar-w` */
  cssVariable: string;
  /** 当前值（px），用于 aria 与键盘步进 */
  value: number;
  min: number;
  max: number;
  /** 另一侧至少要留多少像素 */
  otherMin: number;
  /** 双击复位的目标值 */
  resetValue: number;
  label: string;
  testId: string;
  /** 拖动结束 / 键盘 / 双击后提交，用于持久化 */
  onCommit(value: number): void;
}

export function ResizeHandle({
  orientation,
  containerRef,
  cssVariable,
  value,
  min,
  max,
  otherMin,
  resetValue,
  label,
  testId,
  onCommit,
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const draftRef = useRef(value);
  const vertical = orientation === "vertical";

  const paint = useCallback(
    (next: number): void => {
      draftRef.current = next;
      // 直接改根元素上的变量：不走 React，拖动才跟手
      document.documentElement.style.setProperty(cssVariable, `${next}px`);
    },
    [cssVariable],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0) return;
      const container = containerRef.current;
      if (container === null) return;

      event.preventDefault();
      // jsdom 没有实现指针捕获，这里守卫一下；浏览器里它一定存在
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDragging(true);
      container.classList.add("is-resizing");
      draftRef.current = value;
    },
    [containerRef, value],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId) === false) return;
      const container = containerRef.current;
      if (container === null) return;
      paint(
        sizeFromPointer(
          orientation,
          event.clientX,
          event.clientY,
          container.getBoundingClientRect(),
          min,
          max,
          otherMin,
        ),
      );
    },
    [containerRef, max, min, orientation, otherMin, paint],
  );

  const endDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId) === false) return;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      containerRef.current?.classList.remove("is-resizing");
      setDragging(false);
      onCommit(draftRef.current);
    },
    [containerRef, onCommit],
  );

  const nudge = useCallback(
    (delta: number): void => {
      // 键盘步进只按配置上下限夹取：容器感知的"另一侧留白"是给指针拖拽用的，
      // 依赖实时矩形——容器隐藏时矩形为 0，会把键盘调整误夹到下限。
      onCommit(clampSize(value + delta, min, max));
    },
    [max, min, onCommit, value],
  );

  return (
    <div
      className={`resize-handle resize-handle-${orientation}${dragging ? " is-dragging" : ""}`}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-testid={testId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => onCommit(resetValue)}
      onKeyDown={(event) => {
        // →/↓ 变大，←/↑ 变小（横条时"向下拖"= 变高，所以方向键语义按"更大/更小"给）
        const bigger = vertical ? event.key === "ArrowRight" : event.key === "ArrowUp";
        const smaller = vertical ? event.key === "ArrowLeft" : event.key === "ArrowDown";
        if (!bigger && !smaller) return;
        event.preventDefault();
        const magnitude = event.shiftKey ? STEP_FAST : STEP;
        nudge(bigger ? magnitude : -magnitude);
      }}
    >
      <span className="resize-handle-grip" aria-hidden="true" />
    </div>
  );
}
