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
    setBusy(true); setFailed(false); setMessage("");
    try {
      if (action === "settings") { await runtime.openDefaultSettings(); setMessage("已打开 Windows 默认应用设置，搜索 .md 并选择 mdreader"); }
      else {
        const result = await runtime[action](); setStatus(result);
        const message = action === "register" ? "已注册 mdreader 打开方式，可在 Windows 中设为默认应用" : "已移除本程序的打开方式注册";
        setMessage(message); onNotice?.(message);
      }
    } catch (error) { setFailed(true); setMessage(String(error)); }
    finally { setBusy(false); }
  }
  return <section className="system-integration" aria-label="Windows 文件关联">
    <div className="platform-section-heading"><strong>Windows 文件关联</strong><span className={`platform-badge${status?.registered ? " is-ready" : ""}`}>{status === null ? failed ? "读取失败" : "正在读取" : status.registered ? "已注册" : status.supported ? "未注册" : "桌面版功能"}</span></div>
    <p>让 .md、.markdown、.mdown 和 .mkd 文件使用 mdreader 打开。默认应用由你在 Windows 设置中选择。</p>
    {status?.supported && <>
      <div className="platform-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => void act("register")}>{status.registered ? "更新打开方式" : "注册打开方式"}</button>
        <button type="button" className="btn btn-ghost" disabled={busy || (!status.registered && status.registeredExecutable !== status.executable)} onClick={() => void act("unregister")}>取消注册</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void act("settings")}>默认应用设置</button>
      </div>
      <small>移动 EXE 后，请在新位置重新注册。</small>
      {status.registeredExecutable && !status.registered && <small>已有注册位置：<span className="platform-path">{status.registeredExecutable}</span></small>}
    </>}
    {message && <p className={failed ? "platform-error" : "platform-result"} role={failed ? "alert" : "status"}>{message}</p>}
  </section>;
}
