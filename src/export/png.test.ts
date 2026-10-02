import { describe, it, expect } from "vitest";
import { pngDimensions } from "./png";
describe("long PNG limits", () => {
  it("rounds fractional height without clipping", () => expect(pngDimensions(1080, 2000.4)).toEqual({ width: 1080, height: 2001 }));
  it("rejects excessive, empty and invalid canvases", () => {
    for (const [width, height] of [[0, 10], [1080, 32768], [8193, 10], [1080, 30000], [NaN, 2], [2, Infinity]]) expect(() => pngDimensions(width, height)).toThrow("上限");
  });
});
