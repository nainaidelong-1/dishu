import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type CloseEvent = { preventDefault: () => void };
type CloseHandler = (event: CloseEvent) => void | Promise<void>;

const mocked = vi.hoisted(() => ({
  closeHandler: null as CloseHandler | null,
  onCloseRequested: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: mocked.onCloseRequested,
    destroy: mocked.destroy,
  }),
}));

import { useCloseGuard } from "./useCloseGuard";

describe("useCloseGuard close lifecycle", () => {
  beforeEach(() => {
    mocked.closeHandler = null;
    mocked.onCloseRequested.mockReset().mockImplementation(async (handler: CloseHandler) => {
      mocked.closeHandler = handler;
      return vi.fn();
    });
    mocked.destroy.mockReset();
  });

  async function requestClose(event: CloseEvent): Promise<void> {
    await waitFor(() => expect(mocked.closeHandler).toBeTypeOf("function"));
    await act(async () => {
      await mocked.closeHandler?.(event);
    });
  }

  it("runs the close callback for a clean window without blocking the close", async () => {
    const onClose = vi.fn();
    renderHook(() => useCloseGuard(false, "tauri", vi.fn(), [], onClose));
    const event = { preventDefault: vi.fn() };

    await requestClose(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocked.destroy).not.toHaveBeenCalled();
  });

  it("runs the close callback only after discard is confirmed", async () => {
    const onClose = vi.fn();
    renderHook(() => useCloseGuard(true, "tauri", vi.fn().mockResolvedValue(true), [], onClose));
    const event = { preventDefault: vi.fn() };

    await requestClose(event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocked.destroy).toHaveBeenCalledOnce();
  });

  it("keeps the close callback untouched when discard is canceled", async () => {
    const onClose = vi.fn();
    renderHook(() => useCloseGuard(true, "tauri", vi.fn().mockResolvedValue(false), [], onClose));
    const event = { preventDefault: vi.fn() };

    await requestClose(event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(mocked.destroy).not.toHaveBeenCalled();
  });
});
