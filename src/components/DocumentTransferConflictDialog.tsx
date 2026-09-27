import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export type DocumentTransferConflictChoice = "source" | "target" | "cancel";

interface DocumentTransferConflictDialogProps {
  path: string;
  onChoose(choice: DocumentTransferConflictChoice): void;
}

export function DocumentTransferConflictDialog({ path, onChoose }: DocumentTransferConflictDialogProps) {
  const sourceRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    sourceRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onChoose("cancel");
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [onChoose]);

  return createPortal(
    <div className="confirm-backdrop" data-testid="document-transfer-conflict" onClick={() => onChoose("cancel")}>
      <section
        className="confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-label="文档草稿冲突"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="confirm-title">目标窗口已有不同草稿</h2>
        <p className="confirm-message">{path} 在两个窗口中都有未保存改动。请选择要保留的内容。</p>
        <div className="confirm-actions document-transfer-conflict-actions">
          <button type="button" className="btn" data-testid="keep-target-document" onClick={() => onChoose("target")}>
            保留当前窗口草稿
          </button>
          <button type="button" className="btn" data-testid="cancel-document-transfer" onClick={() => onChoose("cancel")}>
            取消拖动
          </button>
          <button ref={sourceRef} type="button" className="btn btn-primary" data-testid="keep-source-document" onClick={() => onChoose("source")}>
            保留拖入窗口草稿
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
