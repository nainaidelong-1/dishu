import type { UnlistenFn } from "@tauri-apps/api/event";

/** 订阅 Tauri 原生文件拖放；浏览器拖放事件不包含本机路径。 */
export async function subscribeToDroppedPaths(
  onPath: (path: string) => void,
  onMultiplePaths: () => void,
): Promise<UnlistenFn> {
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type !== "drop") return;
    if (payload.paths.length !== 1) {
      if (payload.paths.length > 1) onMultiplePaths();
      return;
    }

    const [path] = payload.paths;
    if (path) onPath(path);
  });
}
