import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_COPY_FEEDBACK_MS, CodeCopyButton } from "./CodeCopyButton";

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let writeText: ReturnType<typeof vi.fn>;
beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
});
afterEach(() => {
  vi.useRealTimers();
  if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

describe("code copy feedback", () => {
  it("offers a named button with a decorative copy icon and a live feedback region", () => {
    render(<CodeCopyButton text="hello" />);
    const button = screen.getByRole("button", { name: "复制代码" });
    expect(button).toHaveAttribute("data-state", "idle");
    expect(button).toHaveAttribute("aria-busy", "false");
    expect(button.querySelector("svg")).toHaveAttribute("data-icon", "copy");
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("shows pending state, prevents duplicate requests and reports success only after writing exact text", async () => {
    let resolve!: () => void;
    writeText.mockReturnValue(new Promise<void>(done => { resolve = done; }));
    const text = "第一行\n  const x = 1;\n\n";
    const notice = vi.fn();
    render(<CodeCopyButton text={text} onNotice={notice} />);
    const button = screen.getByRole("button", { name: "复制代码" });
    fireEvent.click(button);
    expect(button).toHaveTextContent("复制中…");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(text);
    expect(notice).not.toHaveBeenCalled();
    expect(screen.queryByText("已复制", { exact: true })).toBeNull();
    await act(async () => { resolve(); });
    expect(button).toHaveTextContent("已复制");
    expect(button).toBeEnabled();
    expect(button.querySelector("svg")).toHaveAttribute("data-icon", "check");
    expect(screen.getByRole("status")).toHaveTextContent("代码已复制到剪贴板");
    expect(notice).toHaveBeenCalledWith("代码已复制");
  });

  it("keeps success visible for two seconds and allows another copy", async () => {
    vi.useFakeTimers();
    render(<CodeCopyButton text="a" />);
    const button = screen.getByRole("button");
    await act(async () => { fireEvent.click(button); });
    act(() => { vi.advanceTimersByTime(CODE_COPY_FEEDBACK_MS - 1); });
    expect(button).toHaveTextContent("已复制");
    act(() => { vi.advanceTimersByTime(1); });
    expect(button).toHaveTextContent("复制代码");
    await act(async () => { fireEvent.click(button); });
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(button).toHaveTextContent("已复制");
  });

  it("shows persistent permission failure beside the button and permits a successful retry", async () => {
    vi.useFakeTimers();
    writeText.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
    const notice = vi.fn();
    render(<CodeCopyButton text="retry" onNotice={notice} />);
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    const button = screen.getByRole("button", { name: "重试复制" });
    expect(button).toHaveAttribute("data-state", "error");
    expect(screen.getByRole("status")).toHaveTextContent("剪贴板访问被拒绝");
    expect(screen.getByRole("status")).toHaveClass("is-error");
    expect(notice).not.toHaveBeenCalledWith("代码已复制");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(button).toHaveTextContent("重试复制");
    await act(async () => { fireEvent.click(button); });
    expect(button).toHaveTextContent("已复制");
    expect(screen.getByRole("status")).not.toHaveClass("is-error");
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it("does not claim success when the clipboard API is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    render(<CodeCopyButton text="unavailable" />);
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    expect(screen.getByRole("button", { name: "重试复制" })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("当前无法访问剪贴板");
    expect(screen.getByRole("status")).toHaveTextContent("Ctrl+C");
    expect(screen.queryByText("已复制", { exact: true })).toBeNull();
  });

  it("keeps each block's copy state independent", async () => {
    render(<><section data-testid="a"><CodeCopyButton text="a" /></section><section data-testid="b"><CodeCopyButton text="b" /></section></>);
    await act(async () => { fireEvent.click(within(screen.getByTestId("b")).getByRole("button")); });
    expect(within(screen.getByTestId("a")).getByRole("button")).toHaveTextContent("复制代码");
    expect(within(screen.getByTestId("b")).getByRole("button")).toHaveTextContent("已复制");
    expect(writeText).toHaveBeenCalledWith("b");
  });

  it("uses the latest notice callback and retains feedback across parent rerenders", async () => {
    let resolve!: () => void;
    writeText.mockReturnValue(new Promise<void>(done => { resolve = done; }));
    const first = vi.fn();
    const next = vi.fn();
    const { rerender } = render(<CodeCopyButton text="a" onNotice={first} />);
    fireEvent.click(screen.getByRole("button"));
    rerender(<CodeCopyButton text="a" onNotice={next} />);
    await act(async () => { resolve(); });
    expect(first).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith("代码已复制");
    expect(screen.getByRole("button")).toHaveTextContent("已复制");
  });

  it("disposes reset timers and does not announce late results after unmount", async () => {
    vi.useFakeTimers();
    const completed = render(<CodeCopyButton text="done" />);
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    expect(vi.getTimerCount()).toBe(1);
    completed.unmount();
    expect(vi.getTimerCount()).toBe(0);
    let resolve!: () => void;
    writeText.mockReturnValue(new Promise<void>(done => { resolve = done; }));
    const notice = vi.fn();
    const pending = render(<CodeCopyButton text="pending" onNotice={notice} />);
    fireEvent.click(screen.getByRole("button"));
    pending.unmount();
    await act(async () => { resolve(); });
    expect(notice).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
