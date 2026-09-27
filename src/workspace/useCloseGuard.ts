/**
 * 关闭窗口时的离开保护（R-11）。
 *
 * Tauri 形态：`onCloseRequested` 先拦下关闭事件，确认后才真正 `destroy()`——
 * 因此 capabilities 里需要 `core:window:allow-destroy` 与 `dialog:allow-ask`。
 * 浏览器预览形态：`beforeunload`（浏览器会弹自己的确认框；能否触发取决于用户手势，
 * 这层只是尽力而为，真正的数据安全由 Tauri 形态的对话框保证）。
 */

import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef } from "react";

import type { WorkspaceEnvironment } from "../storage/environment";
import type { ConfirmDiscard, DirtyDocumentReference } from "./confirm";

export function useCloseGuard(
  shouldConfirm: boolean,
  kind: WorkspaceEnvironment["kind"],
  confirmDiscard: ConfirmDiscard,
  documents: DirtyDocumentReference[],
  onCloseConfirmed?: () => void,
): void {
  // 事件回调注册一次，用 ref 读最新状态，避免频繁重绑
  const stateRef = useRef({ shouldConfirm, confirmDiscard, documents, onCloseConfirmed });
  stateRef.current = { shouldConfirm, confirmDiscard, documents, onCloseConfirmed };

  useEffect(() => {
    if (kind === "tauri") {
      let disposed = false;
      let unlisten: (() => void) | undefined;

      void getCurrentWindow()
        .onCloseRequested(async (event) => {
          if (!stateRef.current.shouldConfirm) {
            stateRef.current.onCloseConfirmed?.();
            return;
          }
          event.preventDefault();
          const confirmed = await stateRef.current.confirmDiscard(stateRef.current.documents);
          if (confirmed) {
            stateRef.current.onCloseConfirmed?.();
            getCurrentWindow().destroy();
          }
        })
        .then((dispose) => {
          if (disposed) dispose();
          else unlisten = dispose;
        });

      return () => {
        disposed = true;
        unlisten?.();
      };
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!stateRef.current.shouldConfirm) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [kind]);
}
