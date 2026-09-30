import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export const CODE_COPY_FEEDBACK_MS = 2000;
type CopyState = "idle" | "copying" | "copied" | "error";

/** Each code block owns its feedback, independently of the document status bar. */
export function CodeCopyButton({ text, onNotice }: { text: string; onNotice?(message: string): void }) {
  const [state, setState] = useState<CopyState>("idle");
  const [failure, setFailure] = useState("");
  const busy = useRef(false);
  const mounted = useRef(true);
  const resetTimer = useRef<number | null>(null);
  const noticeRef = useRef(onNotice);
  noticeRef.current = onNotice;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    };
  }, []);

  const copy = async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    setFailure("");
    setState("copying");
    const supported = typeof navigator.clipboard?.writeText === "function";
    try {
      if (!supported) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      if (!mounted.current) return;
      setState("copied");
      resetTimer.current = window.setTimeout(() => {
        resetTimer.current = null;
        if (mounted.current) setState("idle");
      }, CODE_COPY_FEEDBACK_MS);
      noticeRef.current?.("代码已复制");
    } catch (error) {
      if (!mounted.current) return;
      const denied = error !== null && typeof error === "object" && "name" in error && error.name === "NotAllowedError";
      const reason = !supported ? "当前无法访问剪贴板"
        : denied ? "剪贴板访问被拒绝"
        : "未能写入剪贴板";
      const message = `${reason}，请重试或选中代码按 Ctrl+C`;
      setFailure(message);
      setState("error");
      noticeRef.current?.(`复制失败：${message}`);
    } finally {
      busy.current = false;
    }
  };

  const label = state === "copying" ? "复制中…" : state === "copied" ? "已复制" : state === "error" ? "重试复制" : "复制代码";
  const message = state === "copied" ? "代码已复制到剪贴板" : state === "error" ? failure : state === "copying" ? "正在复制代码" : "";
  return <div className="code-copy-control">
    <button type="button" className="code-copy-button" data-state={state}
      aria-busy={state === "copying"} disabled={state === "copying"}
      title={state === "error" ? failure : state === "copied" ? "代码已复制到剪贴板" : "复制这段代码"}
      onClick={() => void copy()}>
      <Icon name={state === "copied" ? "check" : state === "error" ? "alert" : "copy"} size={14} />
      <span>{label}</span>
    </button>
    <span className={`code-copy-feedback${state === "error" ? " is-error" : ""}`}
      role="status" aria-live="polite" aria-atomic="true">{message}</span>
  </div>;
}
