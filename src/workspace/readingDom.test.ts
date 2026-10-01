import { describe, expect, it, vi } from "vitest";
import { previewReadingOffset, scrollPreviewToOffset } from "./readingDom";

describe("preview reading anchors", () => {
  it("captures the first visible source span and skips offscreen and hidden nodes", () => {
    const host = document.createElement("div");
    host.innerHTML = '<p data-source-start="0" data-source-end="10">old</p><span data-source-start="12" data-source-end="15">hidden</span><p data-source-start="20" data-source-end="40">visible</p>';
    vi.spyOn(host, "getBoundingClientRect").mockReturnValue({ top: 100, bottom: 400 } as DOMRect);
    const nodes = host.children;
    vi.spyOn(nodes[0], "getBoundingClientRect").mockReturnValue({ top: 0, bottom: 90, height: 90 } as DOMRect);
    vi.spyOn(nodes[1], "getBoundingClientRect").mockReturnValue({ top: 0, bottom: 0, height: 0 } as DOMRect);
    vi.spyOn(nodes[2], "getBoundingClientRect").mockReturnValue({ top: 120, bottom: 150, height: 30 } as DOMRect);
    expect(previewReadingOffset(host, 7)).toBe(20);
    expect(previewReadingOffset(null, 7)).toBe(7);
  });
  it("jumps to mapped source and falls back to the nearest remaining block", () => {
    const host = document.createElement("div");
    host.innerHTML = '<p data-source-start="5" data-source-end="15">first</p><p data-source-start="20" data-source-end="40">second</p>';
    const first = vi.fn(); const last = vi.fn();
    (host.children[0] as HTMLElement).scrollIntoView = first;
    (host.children[1] as HTMLElement).scrollIntoView = last;
    expect(scrollPreviewToOffset(host, 9)).toBe(true);
    expect(first).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
    scrollPreviewToOffset(host, 100);
    expect(last).toHaveBeenCalled();
    expect(scrollPreviewToOffset(document.createElement("div"), 0)).toBe(false);
  });
});
