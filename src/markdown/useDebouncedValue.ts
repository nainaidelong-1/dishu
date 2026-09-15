/**
 * 防抖取值（R-21：预览更新做防抖，长文档输入时不阻塞）。
 *
 * 为什么不用 `useDeferredValue`：它保证的是"不阻塞"，但不保证"少渲染"——
 * 逐字输入时预览仍会跟着重算，长文档下每次都跑一遍 Markdown 管线是浪费。
 * 这里要的是明确的节流效果：停止输入 `delayMs` 之后才更新。
 *
 * 首帧不做延迟：打开文件时预览应当立刻出现，而不是先空一下。
 */

import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    if (delayMs <= 0) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
