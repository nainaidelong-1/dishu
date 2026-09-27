import { describe, expect, it } from "vitest";

import {
  activateDocumentInLayout,
  addDocumentToLayout,
  closeDocumentInLayout,
  closeSecondaryPane,
  documentReference,
  emptyDocumentLayout,
  parseDocumentLayout,
  paneForDocument,
  remapDocumentsInLayout,
  removeDocumentsFromLayout,
  splitDocumentLayout,
} from "./documentTabs";

const first = documentReference("C:\\docs", "guide.md");
const second = documentReference("C:\\docs", "notes.md");
const third = documentReference("C:\\docs", "todo.md");

describe("document tab layout", () => {
  it("opens documents in the focused pane and does not duplicate an open file", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout = addDocumentToLayout(layout, first, "secondary");

    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([first.id]);
    expect(layout.secondary.tabs.map((tab) => tab.id)).toEqual([second.id]);
    expect(layout.focusedPane).toBe("primary");
  });

  it("starts a split left-to-right with an empty, focused second pane", () => {
    const initial = addDocumentToLayout(emptyDocumentLayout(), first);
    const split = splitDocumentLayout(initial);

    expect(split.split).toBe(true);
    expect(split.direction).toBe("horizontal");
    expect(split.ratio).toBe(0.5);
    expect(split.secondary).toEqual({ tabs: [], activeId: null });
    expect(split.focusedPane).toBe("secondary");
  });

  it("activates an existing tab and its pane", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout = activateDocumentInLayout(layout, first.id);

    expect(layout.focusedPane).toBe("primary");
    expect(layout.primary.activeId).toBe(first.id);
    expect(paneForDocument(layout, first.id)).toBe("primary");
  });

  it("keeps a pane with remaining tabs and selects the neighboring tab after close", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    layout = addDocumentToLayout(layout, third);
    layout = closeDocumentInLayout(layout, second.id);

    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([first.id, third.id]);
    expect(layout.primary.activeId).toBe(third.id);
    expect(layout.views[second.id]).toBeUndefined();
  });

  it("collapses the split when its last secondary tab closes", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout = closeDocumentInLayout(layout, second.id);

    expect(layout.split).toBe(false);
    expect(layout.focusedPane).toBe("primary");
    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([first.id]);
  });

  it("promotes the secondary pane when the last primary tab closes", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout = closeDocumentInLayout(layout, first.id);

    expect(layout.split).toBe(false);
    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([second.id]);
    expect(layout.primary.activeId).toBe(second.id);
  });

  it("closes a whole pane and removes its view state", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout.views[second.id] = { ...layout.views[second.id], sourceScrollTop: 500 };
    layout = closeSecondaryPane(layout);

    expect(layout.split).toBe(false);
    expect(layout.secondary.tabs).toEqual([]);
    expect(layout.views[second.id]).toBeUndefined();
  });

  it("removes a group of paths and promotes the surviving pane", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, third);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout.views[second.id] = { ...layout.views[second.id], previewScrollTop: 250 };
    layout = removeDocumentsFromLayout(layout, (reference) => reference.path === "notes.md");

    expect(layout.split).toBe(false);
    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([first.id, third.id]);
    expect(layout.views[second.id]).toBeUndefined();
  });

  it("remaps renamed paths and their active/view keys", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    layout.views[first.id] = { ...layout.views[first.id], caretLine: 7 };
    layout = remapDocumentsInLayout(layout, "C:\\docs", "notes.md", "handbook.md");
    const renamed = documentReference("C:\\docs", "handbook.md");

    expect(layout.primary.activeId).toBe(renamed.id);
    expect(layout.primary.tabs[1]).toEqual(renamed);
    expect(layout.views[first.id].caretLine).toBe(7);
  });

  it("sanitizes persisted layout and prevents duplicate or malformed tabs", () => {
    const layout = parseDocumentLayout({
      split: true,
      direction: "vertical",
      ratio: 4,
      focusedPane: "secondary",
      primary: { tabs: [{ root: "C:\\docs", path: "guide.md" }, { root: "", path: "bad.md" }] },
      secondary: { tabs: [{ root: "c:/DOCS", path: "GUIDE.md" }, { root: "C:\\docs", path: "notes.md" }], activeId: "missing" },
      views: { [first.id]: { mode: "nonsense", sourceScrollTop: -5, selection: { from: 8, to: 2 } } },
    });

    expect(layout.primary.tabs).toHaveLength(1);
    expect(layout.secondary.tabs.map((tab) => tab.id)).toEqual([second.id]);
    expect(layout.secondary.activeId).toBe(second.id);
    expect(layout.direction).toBe("vertical");
    expect(layout.ratio).toBe(0.85);
    expect(layout.focusedPane).toBe("secondary");
    expect(layout.views[first.id]).toMatchObject({ mode: "split", sourceScrollTop: 0, selection: { from: 8, to: 8 } });
  });
});
