import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon } from "./Icon";

describe("local UI icons", () => {
  it("keeps decorative icons out of accessible names and keyboard focus", () => {
    const { container } = render(<Icon name="search" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("stroke", "currentColor");
    expect(svg).toHaveAttribute("stroke-width", "1.7");
  });

  it("uses local paths and explicit dimensions without remote resources", () => {
    const { container } = render(<Icon name="folder" size={20} className="test-folder" />);
    expect(container.querySelector("svg")).toHaveClass("ui-icon", "test-folder");
    expect(container.querySelector("svg")).toHaveAttribute("width", "20");
    expect(container.querySelector("svg")).toHaveAttribute("height", "20");
    expect(container.querySelector("path")).toHaveAttribute("d");
    expect(container.querySelector("use, image, img")).toBeNull();
  });

  it("provides a local document-plus glyph for Markdown creation actions", () => {
    const { container } = render(<Icon name="document-plus" size={14} />);
    expect(container.querySelector("svg")).toHaveAttribute("data-icon", "document-plus");
    expect(container.querySelector("path")?.getAttribute("d")).toContain("M18 12v6");
  });

  it("updates the glyph without changing its visual weight", () => {
    const { container, rerender } = render(<Icon name="document" />);
    const documentPath = container.querySelector("path")!.getAttribute("d");
    rerender(<Icon name="save" />);
    expect(container.querySelector("svg")).toHaveAttribute("data-icon", "save");
    expect(container.querySelector("path")!.getAttribute("d")).not.toBe(documentPath);
    expect(container.querySelector("svg")).toHaveAttribute("stroke-width", "1.7");
  });
});
