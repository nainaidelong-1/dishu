import { beforeEach, describe, expect, it, vi } from "vitest";

const { onDragDropEventMock, getCurrentWebviewMock } = vi.hoisted(() => ({
  onDragDropEventMock: vi.fn(),
  getCurrentWebviewMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/webview", () => ({ getCurrentWebview: getCurrentWebviewMock }));

import { subscribeToDroppedPaths } from "./openPathEvents";

describe("Tauri 文件拖放（R-33）", () => {
  beforeEach(() => {
    onDragDropEventMock.mockReset();
    getCurrentWebviewMock.mockReset();
    getCurrentWebviewMock.mockReturnValue({ onDragDropEvent: onDragDropEventMock });
    onDragDropEventMock.mockResolvedValue(vi.fn());
  });

  it("只在 drop 阶段把单个绝对路径交给工作区", async () => {
    let handle: ((event: { payload: { type: string; paths?: string[] } }) => void) | undefined;
    onDragDropEventMock.mockImplementation((callback) => {
      handle = callback;
      return vi.fn();
    });
    const onPath = vi.fn();
    const onMultiple = vi.fn();

    await subscribeToDroppedPaths(onPath, onMultiple);

    handle?.({ payload: { type: "enter", paths: ["C:\\notes\\draft.md"] } });
    handle?.({ payload: { type: "drop", paths: ["C:\\notes\\draft.md"] } });

    expect(onPath).toHaveBeenCalledOnce();
    expect(onPath).toHaveBeenCalledWith("C:\\notes\\draft.md");
    expect(onMultiple).not.toHaveBeenCalled();
  });

  it("一次拖入多个路径时不擅自选择其中一个", async () => {
    let handle: ((event: { payload: { type: string; paths?: string[] } }) => void) | undefined;
    onDragDropEventMock.mockImplementation((callback) => {
      handle = callback;
      return vi.fn();
    });
    const onPath = vi.fn();
    const onMultiple = vi.fn();

    await subscribeToDroppedPaths(onPath, onMultiple);
    handle?.({ payload: { type: "drop", paths: ["C:\\a.md", "C:\\b.md"] } });

    expect(onPath).not.toHaveBeenCalled();
    expect(onMultiple).toHaveBeenCalledOnce();
  });
});
