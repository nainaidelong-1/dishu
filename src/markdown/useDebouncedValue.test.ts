/**
 * 防抖取值测试（R-21）。
 *
 * 用假定时器，不真的等 120ms——否则测试会变慢且不稳定。
 * 重点验证两件事：**首帧不延迟**（打开文件时预览要立刻出现）与**停止输入后才更新**。
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDebouncedValue } from "./useDebouncedValue";

describe("useDebouncedValue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("首帧立刻返回传入值，不延迟", () => {
    const { result } = renderHook(() => useDebouncedValue("初始", 120));
    expect(result.current).toBe("初始");
  });

  it("连续变化期间保持旧值，停止后才更新", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 120),
      { initialProps: { value: "a" } },
    );

    rerender({ value: "ab" });
    expect(result.current, "刚变化时不应立刻更新").toBe("a");

    act(() => {
      vi.advanceTimersByTime(119);
    });
    expect(result.current, "未到时间不应更新").toBe("a");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe("ab");
  });

  it("在防抖窗口内反复变化只算最后一次", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 120),
      { initialProps: { value: "1" } },
    );

    rerender({ value: "12" });
    act(() => {
      vi.advanceTimersByTime(80);
    });
    rerender({ value: "123" });
    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(result.current, "中途不应被中间的输入打断并更新").toBe("1");

    act(() => {
      vi.advanceTimersByTime(40);
    });
    expect(result.current).toBe("123");
  });

  it("延迟为 0 时立即更新（测试与低配场景可关掉防抖）", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 0),
      { initialProps: { value: "a" } },
    );
    rerender({ value: "b" });
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(result.current).toBe("b");
  });

  it("卸载时清掉定时器，不留悬挂回调", () => {
    const { unmount, rerender } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 120),
      { initialProps: { value: "a" } },
    );
    rerender({ value: "b" });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
