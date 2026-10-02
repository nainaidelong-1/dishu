import { invoke } from "@tauri-apps/api/core";

export interface GitEntry { path: string; oldPath: string | null; indexStatus: string; worktreeStatus: string }
export interface GitStatus { available: boolean; reason: string | null; branch: string; entries: GitEntry[]; truncated: boolean }
export interface GitDiff { path: string; text: string; binary: boolean; truncated: boolean }
export interface GitRuntime {
  status(root: string): Promise<GitStatus>;
  diff(root: string, path: string): Promise<GitDiff>;
}
export function createGitRuntime(kind: "tauri" | "browser"): GitRuntime {
  if (kind === "browser") return {
    status: async () => ({ available: false, reason: "Git 查看仅在桌面版可用", branch: "", entries: [], truncated: false }),
    diff: async () => { throw new Error("Git 查看仅在桌面版可用"); },
  };
  return { status: root => invoke("git_status", { root }), diff: (root, path) => invoke("git_diff", { root, path }) };
}
export function gitEntryLabel(entry: GitEntry): string {
  const { indexStatus: index, worktreeStatus: work } = entry;
  if (index === "?" && work === "?") return "未跟踪";
  if (index === "U" || work === "U" || (index === "A" && work === "A") || (index === "D" && work === "D")) return "冲突";
  const parts: string[] = [];
  if (index !== " ") parts.push(`已暂存${index === "A" ? "新增" : index === "D" ? "删除" : index === "R" ? "重命名" : "修改"}`);
  if (work !== " ") parts.push(work === "D" ? "已删除" : work === "R" ? "已重命名" : "已修改");
  return parts.join(" · ") || "无改动";
}
