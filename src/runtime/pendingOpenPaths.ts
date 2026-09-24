import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const PATHS_AVAILABLE_EVENT = "app://open-paths-available";

export interface PendingPathInbox {
  unlisten: UnlistenFn;
  initialPathCount: number;
}

/** 先接上通知，再读取原生队列，避免启动期间到达的路径丢失。 */
export async function subscribeToPendingOpenPaths(
  onPath: (path: string) => Promise<void>,
  onError: (error: unknown) => void,
): Promise<PendingPathInbox> {
  let active = true;
  let paused = true;
  let draining = false;
  let requested = false;

  const drain = async (): Promise<void> => {
    if (!active || paused || draining) return;
    draining = true;
    try {
      while (active && requested) {
        requested = false;
        let paths: string[];
        try {
          paths = await invoke<string[]>("take_pending_open_paths");
        } catch (error) {
          onError(error);
          return;
        }

        for (const path of paths) {
          if (!active) break;
          try {
            await onPath(path);
          } catch (error) {
            onError(error);
          }
        }
      }
    } finally {
      draining = false;
      if (active && !paused && requested) void drain();
    }
  };

  const unlisten = await listen(PATHS_AVAILABLE_EVENT, () => {
    requested = true;
    void drain();
  });

  let initialPaths: string[];
  try {
    initialPaths = await invoke<string[]>("take_pending_open_paths");
    for (const path of initialPaths) {
      if (!active) break;
      try {
        await onPath(path);
      } catch (error) {
        onError(error);
      }
    }
  } catch (error) {
    active = false;
    unlisten();
    throw error;
  }

  paused = false;
  void drain();
  return { unlisten: () => { active = false; unlisten(); }, initialPathCount: initialPaths.length };
}
