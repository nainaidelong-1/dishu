import { invoke } from "@tauri-apps/api/core";
import type { DocumentDraft } from "../workspace/documentArchive";
export async function downloadRecovery(kind: "tauri" | "browser", draft: DocumentDraft): Promise<boolean> {
  const name = `恢复-${draft.path.split(/[\\/]/).pop()!.replace(/\.[^.]*$/, "")}.md`;
  const text = draft.eol === "crlf" ? draft.text.replace(/\r?\n/g, "\r\n") : draft.text;
  if (kind === "tauri") return invoke<boolean>("save_recovered_document", { text, name });
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name;
  anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); return true;
}
