import { describe, expect, it } from "vitest";

import {
  activateDocumentInLayout,
  addDocumentToLayout,
  closeDocumentInLayout,
  closeSecondaryPane,
  documentReference,
  documentLayoutStorageKey,
  emptyDocumentLayout,
  moveDocumentTab,
  parseDocumentLayout,
  paneForDocument,
  remapDocumentsInLayout,
  removeDocumentsFromLayout,
  splitDocumentLayout,
  splitDocumentWithTab,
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

  it("stores each native window layout independently while retaining the main layout key", () => {
    expect(documentLayoutStorageKey("main")).toBe("mdreader.documents.v1");
    expect(documentLayoutStorageKey("document-a12bc3")).toBe("mdreader.documents.v1.document-a12bc3");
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

  it("reorders tabs within a pane while retaining the active document", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    layout = addDocumentToLayout(layout, third);
    layout = moveDocumentTab(layout, first.id, "primary", 2);

    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([second.id, third.id, first.id]);
    expect(layout.primary.activeId).toBe(third.id);
  });

  it("moves a tab into the other pane and selects its neighboring source tab", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, third);
    layout = moveDocumentTab(layout, second.id, "secondary", 1);

    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([first.id]);
    expect(layout.primary.activeId).toBe(first.id);
    expect(layout.secondary.tabs.map((tab) => tab.id)).toEqual([third.id, second.id]);
    expect(layout.secondary.activeId).toBe(second.id);
    expect(layout.focusedPane).toBe("secondary");
  });

  it("does not leave the primary pane empty when moving its last tab", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = splitDocumentLayout(layout);
    layout = addDocumentToLayout(layout, second);
    layout = closeDocumentInLayout(layout, first.id);
    const moved = moveDocumentTab(layout, second.id, "secondary", 0);

    expect(moved).toBe(layout);
    expect(moved.primary.tabs.map((tab) => tab.id)).toEqual([second.id]);
  });

  it.each([
    ["right", "horizontal", "primary", "secondary"],
    ["left", "horizontal", "secondary", "primary"],
    ["bottom", "vertical", "primary", "secondary"],
    ["top", "vertical", "secondary", "primary"],
  ] as const)("creates a %s split by moving the dragged tab to that edge", (edge, direction, remainingPaneId, draggedPaneId) => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    layout = addDocumentToLayout(layout, third);
    layout = splitDocumentWithTab(layout, second.id, edge);

    expect(layout.split).toBe(true);
    expect(layout.direction).toBe(direction);
    expect(layout[remainingPaneId].tabs.map((tab) => tab.id)).toEqual([first.id, third.id]);
    expect(layout[remainingPaneId].activeId).toBe(third.id);
    expect(layout[draggedPaneId].tabs.map((tab) => tab.id)).toEqual([second.id]);
    expect(layout[draggedPaneId].activeId).toBe(second.id);
    expect(layout.focusedPane).toBe(draggedPaneId);
  });

  it("keeps the only tab in place and opens an empty pane when dropped at an edge", () => {
    const layout = addDocumentToLayout(emptyDocumentLayout(), first);
    const split = splitDocumentWithTab(layout, first.id, "right");

    expect(split.split).toBe(true);
    expect(split.primary.tabs).toEqual([first]);
    expect(split.secondary.tabs).toEqual([]);
    expect(split.focusedPane).toBe("secondary");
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
    expect(layout.views[first.id]).toMatchObject({ mode: "preview", sourceScrollTop: 0, selection: { from: 8, to: 8 } });
  });
});
