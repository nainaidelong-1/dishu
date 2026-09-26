import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryStorageProvider } from "../storage/memory";
import { fuzzyMatch, indexFiles, QuickOpen } from "./QuickOpen";
import { DEFAULT_SETTINGS, parseSettings } from "../settings/settings";

describe("P0 navigation and settings", () => {
  it("fuzzy matching preserves character order and ignores case", () => {
    expect(fuzzyMatch("docs/ReadMe.md", "rdm")).toBe(true);
    expect(fuzzyMatch("docs/ReadMe.md", "zrd")).toBe(false);
    expect(fuzzyMatch("中文说明.md", "中明")).toBe(true);
  });
  it("indexes nested files across roots without requiring expanded trees", async () => {
    const provider = new MemoryStorageProvider({ "docs/deep/a.md": "a", "b.txt": "b" });
    const result = await indexFiles([{ root: "a", name: "A" }, { root: "b", name: "B" }], () => provider);
    expect(result).toHaveLength(4);
    expect(result.filter(item => item.path === "docs/deep/a.md")).toHaveLength(2);
    expect(await indexFiles([{ root: "a", name: "A" }], () => provider, () => true)).toEqual([]);
  });
  it("filters and opens a keyboard-selected result", async () => {
    const provider = new MemoryStorageProvider({ "docs/ReadMe.md": "a", "other.md": "b", "ReadMe.txt": "c" });
    const onOpen = vi.fn();
    const onClose = vi.fn();
    render(<QuickOpen roots={[{ root: "a", name: "A" }]} providerFor={() => provider} onlyMarkdown onOpen={onOpen} onClose={onClose} />);
    await screen.findByText("A/docs/ReadMe.md");
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "rdm" } });
    expect(screen.queryByText("A/ReadMe.txt")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith({ root: "a", path: "docs/ReadMe.md", label: "A/docs/ReadMe.md" });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
  it("migrates old settings and validates added values", () => {
    expect(parseSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ tabSize: 999, lineHeight: -4, verticalSplit: true, showTree: false, treeSort: "modified" })).toMatchObject({ tabSize: 8, lineHeight: 1.2, verticalSplit: true, showTree: false, treeSort: "modified" });
    expect(parseSettings({ lineHeight: NaN, tabSize: null, showOutline: "false" })).toMatchObject({ lineHeight: 1.8, tabSize: 2, showOutline: true });
  });
});
