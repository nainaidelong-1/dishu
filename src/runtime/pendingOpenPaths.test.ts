import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";

const { invokeMock, listenMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  listenMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/api/event", () => ({ listen: listenMock }));

import { PATHS_AVAILABLE_EVENT, subscribeToPendingOpenPaths } from "./pendingOpenPaths";

describe("单实例路径收件箱（R-34）", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    listenMock.mockReset();
    listenMock.mockResolvedValue(vi.fn());
  });

  it("先订阅通知，再依次处理首次启动队列", async () => {
    invokeMock.mockResolvedValue(["C:\\notes\\one.md", "C:\\notes\\two.md"]);
    const order: string[] = [];

    const inbox = await subscribeToPendingOpenPaths(async (path) => {
      order.push(path);
    }, vi.fn());

    expect(listenMock).toHaveBeenCalledWith(PATHS_AVAILABLE_EVENT, expect.any(Function));
    expect(invokeMock).toHaveBeenCalledWith("take_pending_open_paths");
    expect(order).toEqual(["C:\\notes\\one.md", "C:\\notes\\two.md"]);
    expect(inbox.initialPathCount).toBe(2);
  });

  it("收到新实例通知后再次清空原生队列", async () => {
    let notify: (() => void) | undefined;
    listenMock.mockImplementation(async (_name, callback) => {
      notify = callback;
      return vi.fn();
    });
    invokeMock.mockResolvedValueOnce([]).mockResolvedValueOnce(["D:\\draft.md"]);
    const onPath = vi.fn(async () => {});

    await subscribeToPendingOpenPaths(onPath, vi.fn());
    notify?.();

    await waitFor(() => expect(onPath).toHaveBeenCalledWith("D:\\draft.md"));
    expect(invokeMock).toHaveBeenCalledTimes(2);
  });
});
