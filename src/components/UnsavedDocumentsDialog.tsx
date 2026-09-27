import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import type { DirtyDocumentReference } from "../workspace/confirm";

export type UnsavedDocumentsChoice = "save" | "discard" | "cancel";

export interface UnsavedDocumentsDialogProps {
  documents: DirtyDocumentReference[];
  onChoose(choice: UnsavedDocumentsChoice): void;
}

export function UnsavedDocumentsDialog({ documents, onChoose }: UnsavedDocumentsDialogProps) {
  const saveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    saveRef.current?.focus();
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
    <div className="confirm-backdrop" data-testid="unsaved-documents-dialog" onClick={() => onChoose("cancel")}>
      <section
        className="confirm-card unsaved-documents-card"
        role="alertdialog"
        aria-modal="true"
        aria-label="有未保存的文档"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="confirm-title">有未保存的文档</h2>
        <p className="confirm-message">保存、丢弃这些改动，或取消当前操作。</p>
        <ul className="unsaved-documents-list">
          {documents.map((item) => (
            <li key={`${item.workspaceRoot}\u0000${item.path}`} title={`${item.workspaceRoot} / ${item.path}`}>
              <span>{item.path}</span>
              <small>{item.workspaceRoot}</small>
            </li>
          ))}
        </ul>
        <div className="confirm-actions">
          <button type="button" className="btn" data-testid="cancel-unsaved-action" onClick={() => onChoose("cancel")}>
            取消
          </button>
          <button type="button" className="btn btn-danger" data-testid="discard-unsaved-documents" onClick={() => onChoose("discard")}>
            全部丢弃
          </button>
          <button ref={saveRef} type="button" className="btn btn-primary" data-testid="save-unsaved-documents" onClick={() => onChoose("save")}>
            全部保存
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
