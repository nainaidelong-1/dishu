import { useEffect, useMemo, useState } from "react";
import { createIntegrationRuntime, type AssociationStatus } from "../runtime/integration";
import "./platformFeatures.css";

export interface SystemIntegrationProps { kind: "tauri" | "browser"; onNotice?(message: string): void }
export function SystemIntegration({ kind, onNotice }: SystemIntegrationProps) {
  const runtime = useMemo(() => createIntegrationRuntime(kind), [kind]);
  const [status, setStatus] = useState<AssociationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setStatus(null); setFailed(false); setMessage("");
    void runtime.status().then(value => { if (active) setStatus(value); }, error => { if (active) { setMessage(String(error)); setFailed(true); } });
    return () => { active = false; };
  }, [runtime]);
  async function act(action: "register" | "unregister" | "settings") {
    if (action === "settings" && status && !status.registered) {
      setFailed(false);
      setMessage("请先点击“注册打开方式”，让地书出现在 Windows 默认应用列表中。注册后再打开此页面选择文件类型。");
      return;
    }
    setBusy(true); setFailed(false); setMessage("");
    try {
      if (action === "settings") { await runtime.openDefaultSettings(); setMessage("已打开地书的 Windows 默认应用页面，可在 .md 等文件类型中选择地书"); }
      else {
        const result = await runtime[action](); setStatus(result);
        const message = action === "register" ? "已注册地书打开方式和默认应用列表，可在 Windows 设置中选择文件类型" : "已移除本程序的打开方式注册";
        setMessage(message); onNotice?.(message);
      }
    } catch (error) { setFailed(true); setMessage(String(error)); }
    finally { setBusy(false); }
  }
  return <section className="system-integration" aria-label="Windows 文件关联">
    <div className="platform-section-heading"><strong>Windows 文件关联</strong><span className={`platform-badge${status?.registered ? " is-ready" : ""}`}>{status === null ? failed ? "读取失败" : "正在读取" : status.registered ? "已注册" : status.supported ? "未注册" : "桌面版功能"}</span></div>
    <p>让 .md、.markdown、.mdown 和 .mkd 文件使用地书打开。默认应用由你在 Windows 设置中选择。</p>
    {status?.supported && <>
      <div className="platform-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => void act("register")}>{status.registered ? "更新打开方式" : "注册打开方式"}</button>
        <button type="button" className="btn btn-ghost" disabled={busy || (!status.registered && status.registeredExecutable !== status.executable)} onClick={() => void act("unregister")}>取消注册</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void act("settings")}>默认应用设置</button>
      </div>
      <small>移动 EXE 后，请在新位置重新注册。</small>
      {status.registeredExecutable && status.registeredExecutable !== status.executable && <small>已有注册位置：<span className="platform-path">{status.registeredExecutable}</span></small>}
    </>}
    {message && <p className={failed ? "platform-error" : "platform-result"} role={failed ? "alert" : "status"}>{message}</p>}
  </section>;
}
