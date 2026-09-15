/**
 * 运行环境探测与依赖装配。
 *
 * 应用有两种运行形态，`StorageProvider` 因此有两种来源：
 *
 * - **Tauri 外壳**（正式使用）：走原生文件系统，provider = `TauriStorageProvider`；
 * - **浏览器**（开发与端到端测试）：没有原生层可用，退化为内存实现，界面会显式标注
 *   "浏览器预览模式 · 数据仅在内存中"。
 *
 * 为什么保留浏览器形态：不是为了发布，而是为了让「打开工作区 → 编辑 → 保存」这条主链路
 * 能在真实浏览器里被自动化测试覆盖。真正的外壳级端到端需要 `tauri-driver` + 匹配 WebView2
 * 版本的驱动，属 P1（见 docs/spec.md 第 7 节）。
 */

import { MemoryStorageProvider } from "./memory";
import { createTauriStorageProvider } from "./tauri";
import type { StorageProvider } from "./types";

export type EnvironmentKind = "tauri" | "browser";

export interface WorkspaceEnvironment {
  kind: EnvironmentKind;
  /** 每次调用返回一个新的 provider，便于测试注入 */
  createProvider(): StorageProvider;
  /** 让用户挑一个目录；返回 null 表示用户取消 */
  pickDirectory(): Promise<string | null>;
}

/** 浏览器形态下的虚拟工作区根路径 */
export const SAMPLE_WORKSPACE_ROOT = "memory://sample-workspace";

/**
 * 浏览器预览模式的内置示例内容。
 * 目录结构刻意做出一层以上嵌套，好在自动化测试里验证文件树的展开行为。
 */
export const SAMPLE_WORKSPACE: Record<string, string> = {
  "README.md": [
    "# 示例工作区",
    "",
    "你现在看到的是**浏览器预览模式**：数据只存在于内存中，不会写入磁盘。",
    "",
    "在 Tauri 外壳里运行时，同一套界面操作的是真实文件系统。",
    "",
  ].join("\n"),
  "docs/guide.md": [
    "# 使用说明",
    "",
    "## 打开工作区",
    "",
    "点击左上角「打开工作区」按钮。",
    "",
    "## 保存",
    "",
    "按 `Ctrl+S`，或点工具栏的保存按钮。",
    "",
  ].join("\n"),
  "docs/advanced/tips.md": [
    "# 小技巧",
    "",
    "- 工具栏可切换「只看 .md」",
    "- 状态栏显示当前文件与光标位置",
    "",
  ].join("\n"),
  "notes.txt": "这个文件不是 Markdown；关掉「只看 .md」才会出现在树里。\n",
};

/** 是否运行在 Tauri 外壳中（Tauri 2 会注入 `__TAURI_INTERNALS__`） */
export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function createEnvironment(): WorkspaceEnvironment {
  if (isTauriRuntime()) {
    return {
      kind: "tauri",
      createProvider: createTauriStorageProvider,
      async pickDirectory() {
        // 动态导入：浏览器形态下永远不会加载这个原生插件
        const { open } = await import("@tauri-apps/plugin-dialog");
        const selected = await open({ directory: true, multiple: false });
        return typeof selected === "string" ? selected : null;
      },
    };
  }

  return {
    kind: "browser",
    createProvider: () => new MemoryStorageProvider(SAMPLE_WORKSPACE),
    async pickDirectory() {
      return SAMPLE_WORKSPACE_ROOT;
    },
  };
}
