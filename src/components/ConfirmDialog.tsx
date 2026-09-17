/**
 * 应用内的确认对话框（R-06 删除 / R-11 离开保护）。
 *
 * 为什么不用原生对话框（`@tauri-apps/plugin-dialog` 的 `ask()`）：
 * 在真实文件系统验证中实测到——**没有点任何按钮，`ask()` 就返回了 true**，
 * 删除随即执行。对"把文件移进回收站"这种破坏性操作，确认被静默放行是不能接受的。
 * 换成应用内模态后：
 *   · 一定会阻塞到用户点击（Promise 由点击解析）；
 *   · 浏览器预览形态与桌面形态行为完全一致，端到端可以直接点按钮验证；
 *   · 文案与按钮样式跟随应用设计系统，不再受系统对话框外观影响。
 *
 * 挂在 `body` 上的 portal：确认框属于"界面"，不该被塞进预览区/编辑器容器里
 * （否则会被它们的滚动、层叠上下文、点击处理牵连）。
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ConfirmRequest {
  title: string;
  message: string;
  /** 确认按钮文案，要说清后果（如"移到回收站"），不要写"确定" */
  confirmLabel: string;
  cancelLabel?: string;
  /** 破坏性操作用红色确认按钮 */
  danger?: boolean;
}

export interface ConfirmDialogProps extends ConfirmRequest {
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = "取消",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // 默认焦点给"确认"，键盘用户 Tab/Enter 即可操作；Esc 走取消
    confirmRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  return (
    <div
      className="confirm-backdrop"
      data-testid="confirm-dialog"
      // 点背景＝取消（取消永远是安全的那一边）
      onClick={onCancel}
    >
      <div
        className="confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="confirm-title">{title}</h2>
        <p className="confirm-message">{message}</p>
        <div className="confirm-actions">
          <button
            type="button"
            className="btn"
            data-testid="confirm-cancel"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
            data-testid="confirm-ok"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ConfirmPrompt {
  /** 打开确认框；返回用户是否确认 */
  ask(request: ConfirmRequest): Promise<boolean>;
  /** 挂到界面里的节点（没有待确认时为 null） */
  node: ReactNode;
}

export function useConfirmPrompt(): ConfirmPrompt {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const ask = useCallback((next: ConfirmRequest): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setRequest(next);
    });
  }, []);

  const settle = useCallback((ok: boolean): void => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    resolve?.(ok);
  }, []);

  const node =
    request === null
      ? null
      : createPortal(
          <ConfirmDialog
            {...request}
            onConfirm={() => settle(true)}
            onCancel={() => settle(false)}
          />,
          document.body,
        );

  return { ask, node };
}
