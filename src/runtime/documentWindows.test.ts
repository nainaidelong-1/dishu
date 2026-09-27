import { describe, expect, it } from "vitest";

import { findNativeWindowAtPoint, isOutsideNativeWindow, nativePointToClientPoint, type NativeWindowBounds } from "./documentWindows";

const bounds: NativeWindowBounds[] = [
  { label: "main", position: { x: 100, y: 80 }, size: { width: 900, height: 700 }, outerPosition: { x: 92, y: 45 }, outerSize: { width: 916, height: 743 }, scaleFactor: 1 },
  { label: "document-a12bc3", position: { x: 1000, y: 80 }, size: { width: 900, height: 700 }, outerPosition: { x: 990, y: 45 }, outerSize: { width: 920, height: 743 }, scaleFactor: 1.25 },
];

describe("native document window drag targeting", () => {
  it("finds another window using physical screen coordinates", () => {
    expect(findNativeWindowAtPoint(bounds, 850, 300, 1.25, "main")?.label).toBe("document-a12bc3");
    expect(findNativeWindowAtPoint(bounds, 400, 300, 1, "main")).toBeNull();
  });

  it("converts screen points into the target webview's logical coordinates", () => {
    expect(nativePointToClientPoint(bounds[1], 850, 300, 1.25)).toEqual({ x: 50, y: 236 });
  });

  it("counts the native title bar as inside its window", () => {
    expect(isOutsideNativeWindow(bounds[0], 200, 60, 1)).toBe(false);
    expect(isOutsideNativeWindow(bounds[0], 50, 60, 1)).toBe(true);
    expect(isOutsideNativeWindow(bounds[0], 80, 100, 1)).toBe(false);
  });
});
