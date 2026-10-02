/**
 * 运行环境探测与依赖装配。
 *
 * 应用有两种运行形态，`StorageProvider` 因此有两种来源：
 *
 * - **Tauri 外壳**（正式使用）：走原生文件系统，provider = `TauriStorageProvider`；
 * - **浏览器**（开发与端到端测试）：没有原生层可用，退化为内存实现，界面会显式标注
 *   "浏览器预览模式 · 文件操作仅在内存中；文档资料库使用浏览器本地存储"。
 *
 * 为什么保留浏览器形态：不是为了发布，而是为了让「打开工作区 → 编辑 → 保存」这条主链路
 * 能在真实浏览器里被自动化测试覆盖。真正的外壳级端到端需要 `tauri-driver` + 匹配 WebView2
 * 版本的驱动，属 P1（见 docs/spec.md 第 7 节）。
 */

import { MemoryStorageProvider } from "./memory";
import { createTauriStorageProvider, inspectExternalPath } from "./tauri";
import type { ExternalPathTarget } from "./types";
import type { StorageProvider } from "./types";

export type EnvironmentKind = "tauri" | "browser";

export interface WorkspaceEnvironment {
  kind: EnvironmentKind;
  /** 每次调用返回一个新的 provider，便于测试注入 */
  createProvider(): StorageProvider;
  /** 让用户挑多个目录；空数组表示用户取消 */
  pickDirectories(): Promise<string[]>;
  /** 解析拖入的绝对路径；目录成为工作区，文件打开于其所在工作区。 */
  resolveExternalPath(path: string): Promise<ExternalPathTarget>;
}

/** 浏览器形态下的虚拟工作区根路径 */
export const SAMPLE_WORKSPACE_ROOT = "memory://sample-workspace";

/** 示例图片：160×72 的渐变 PNG（很小，直接内联，避免示例工作区依赖外部文件） */
const DEMO_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAKAAAABICAIAAAD+ummVAAAD30lEQVR42u3a5VIiCgAF4H2cu93d3btnu7u7d6+KNKh4FFGQEBQVFUSwABFU0nis+xY7c2fOM3x/v3X/YG091jZgdSNWN2FlM1a2YHkrlrehvh31HajtRG0XqrtR3YPKXlT2obwf5QMoHUTpEJYOY+kIFo9i8RgWjmPhBIonUTyFwmkUzmD+LObPIX8e+QuYu4i5S8hdRu4KsleRBTLXkLmO2RuYvYmZW5i5jek7mL6LqXuYuo/JB5h8iPQjpB8j9QSpp5h4honnSL5A8iXGX2H8NRJvkHiL+DvE32PsA8Y+YvQTRj9j5AtGviL2DbHvGP6B4Z8Y+oWh3xj8g8F/EW1AtBEDTRgwoL8Z/UZETIiYEbYgbEWfDX12hBwIORFsQbAVgTYEXPC3w0/0dqC3Ez43fF3weuDtRk8Perzo9qG7Fx4/PAF0BdEVgrsP7jA6I+jsR8cAOqLgIDiE9mG0x+AagWsUbWNoi6M1gdZxtCTRMgFnCs40HJNwTME+DfsMbLOwZWDNwpqDZQ6WPMzzMBdgKsK0AOMijEtoLqG5DEMFhiqaamiqo3EZjStoWEXDOgELWMACFrCABSxgAQtYwAIWsIAFLGABC1jAAhawgAUsYAELWMACFrCABSxgAQtYwH8XmGvrubaBqxu5uokrm7myhctbubyN9e2s72BtJ2u7WN3N6h5W9rKyj+X9LB9g6SBLh7h0mEtHuHiUi8e4cJwLJ1g8yeIpFk6zcIbzZzl/jvnzzF/g3EXOXWLuMnNXmL3KLJi5xsx1zt7g7E3O3OLMbU7f4fRdTt3j1H1OPuDkQ6YfMf2YqSdMPeXEM048Z/IFky85/orjr5l4w8Rbxt8x/p5jHzj2kaOfOPqZI1848pWxb4x95/APDv/k0C8O/ebgHw7+y2gDo40caOKAgf3N7DcyYmLEzLCFYSv7bOyzM+RgyMlgC4OtDLQx4KK/nX6yt4O9nfS56eui10NvN3t62ONlt4/dvfT46QmwK8iuEN19dIfZGWFnPzsG2BElB8khtg+zPUbXCF2jbBtjW5ytCbaOsyXJlgk6U3Sm6ZikY4r2adpnaJulLUNrltYcLXO05Gmep7lAU5GmBRoXaVxic4nNZRoqNFTZVGNTnY3LbFxhwyoFLGABC1jAAhawgAUsYAELWMACFrCABSxgAQtYwAIWsIAFLGABC1jAAhawgAUsYAH/bWClO61KAQtYwAIWsIAFLGABC1jAAhawgAUsYAELWMACFrCABSxgAQtYwAIWsIAFLGABC1jAAhawgAUsYAELWMACFrCABSxgAQtYwAIWsIAFLGAB/1+A/wO6xjnfLhM0pwAAAABJRU5ErkJggg==";

/**
 * 浏览器预览模式的内置图片资源（R-18）。
 *
 * 内存形态没有磁盘可读，但图片这条链路仍然要能在浏览器里被端到端覆盖，
 * 所以示例工作区带一张真的图片（一张 160×72 的渐变 PNG，直接内联成 data URL）。
 * Tauri 形态走自定义协议，不走这里。
 */
export const SAMPLE_ASSETS: Record<string, string> = {
  "assets/demo.png": `data:image/png;base64,${DEMO_PNG_BASE64}`,
};

/**
 * 浏览器预览模式的内置示例内容。
 * 目录结构刻意做出一层以上嵌套，好在自动化测试里验证文件树的展开行为。
 */
export const SAMPLE_WORKSPACE: Record<string, string> = {
  "README.md": [
    "# 示例工作区",
    "",
    "你现在看到的是**浏览器预览模式**：工作区文件操作由内存实现，不会读写真实文件；草稿备份与文档记录可能写入浏览器本机存储。",
    "",
    "在 Tauri 外壳里运行时，同一套界面操作的是真实文件系统。",
    "",
    "## 图片渲染",
    "",
    "工作区内的相对路径图片按当前文档所在目录解析，点击可放大：",
    "",
    "![示例图片](assets/demo.png)",
    "",
    "找不到的图片会显示占位，而不是破图标：",
    "",
    "![缺失的图片](assets/missing.png)",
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
    "## 图片路径以本文档为基准",
    "",
    "这里用 `../assets/demo.png` 回到上一级去取图片：",
    "",
    "![示例图片](../assets/demo.png)",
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
      async pickDirectories() {
        // 动态导入：浏览器形态下永远不会加载这个原生插件
        const { open } = await import("@tauri-apps/plugin-dialog");
        const selected = await open({ directory: true, multiple: true });
        if (Array.isArray(selected)) return selected.map(String);
        return typeof selected === "string" ? [selected] : [];
      },
      resolveExternalPath: inspectExternalPath,
    };
  }

  return {
    kind: "browser",
    createProvider: () => new MemoryStorageProvider(SAMPLE_WORKSPACE, SAMPLE_ASSETS),
    async pickDirectories() {
      return [SAMPLE_WORKSPACE_ROOT];
    },
    async resolveExternalPath() {
      throw new Error("拖入本地路径仅在桌面版可用");
    },
  };
}
