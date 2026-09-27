import { describe, expect, it } from "vitest";

import { addDocumentToLayout, documentReference, emptyDocumentLayout, splitDocumentLayout } from "./documentTabs";
import { applyDocumentTabDrop, documentTabDropIntentAtPoint, previewDocumentTabDrop } from "./documentTabDrag";

function setRect(element: HTMLElement, rect: { left: number; top: number; width: number; height: number }): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    value: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }),
  });
}

describe("pointer tab drop targeting", () => {
  it("chooses the insertion position on either half of a tab", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), documentReference("C:/docs", "one.md"));
    layout = addDocumentToLayout(layout, documentReference("C:/docs", "two.md"));
    const wrap = document.createElement("div");
    wrap.className = "document-tab-wrap";
    wrap.dataset.paneId = "primary";
    wrap.dataset.tabIndex = "0";
    const button = document.createElement("button");
    button.setAttribute("role", "tab");
    setRect(button, { left: 0, top: 0, width: 100, height: 36 });
    wrap.append(button);

    expect(documentTabDropIntentAtPoint(layout, "primary", button, 25, 10)).toEqual({ kind: "insert", paneId: "primary", index: 0 });
    expect(documentTabDropIntentAtPoint(layout, "primary", button, 75, 10)).toEqual({ kind: "insert", paneId: "primary", index: 1 });
  });

  it("ignores the dragged tab placeholder so a live reorder stays at its last target", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), documentReference("C:/docs", "one.md"));
    layout = addDocumentToLayout(layout, documentReference("C:/docs", "two.md"));
    const dragged = layout.primary.tabs[0];
    const wrap = document.createElement("div");
    wrap.className = "document-tab-wrap";
    wrap.dataset.paneId = "primary";
    wrap.dataset.tabIndex = "1";
    wrap.dataset.documentId = dragged.id;
    const button = document.createElement("button");
    button.setAttribute("role", "tab");
    setRect(button, { left: 100, top: 0, width: 100, height: 36 });
    wrap.append(button);

    expect(documentTabDropIntentAtPoint(layout, "primary", button, 110, 10, dragged.id)).toBeNull();
  });

  it("uses the nearest tab when the pointer crosses an empty part of the tab strip", () => {
    let layout = addDocumentToLayout(emptyDocumentLayout(), documentReference("C:/docs", "one.md"));
    layout = addDocumentToLayout(layout, documentReference("C:/docs", "two.md"));
    const dragged = layout.primary.tabs[0];
    const strip = document.createElement("div");
    strip.className = "document-tabs";
    strip.dataset.paneId = "primary";
    const sourcePlaceholder = document.createElement("div");
    sourcePlaceholder.className = "document-tab-wrap";
    sourcePlaceholder.dataset.paneId = "primary";
    sourcePlaceholder.dataset.tabIndex = "0";
    sourcePlaceholder.dataset.documentId = dragged.id;
    setRect(sourcePlaceholder, { left: 0, top: 0, width: 100, height: 36 });
    const nextTab = document.createElement("div");
    nextTab.className = "document-tab-wrap";
    nextTab.dataset.paneId = "primary";
    nextTab.dataset.tabIndex = "1";
    nextTab.dataset.documentId = layout.primary.tabs[1].id;
    setRect(nextTab, { left: 200, top: 0, width: 100, height: 36 });
    strip.append(sourcePlaceholder, nextTab);
    const gap = document.createElement("div");
    strip.append(gap);

    expect(documentTabDropIntentAtPoint(layout, "primary", gap, 150, 10, dragged.id)).toEqual({ kind: "insert", paneId: "primary", index: 1 });
  });

  it("creates an edge split and moves across an existing pane", () => {
    const first = documentReference("C:/docs", "one.md");
    const second = documentReference("C:/docs", "two.md");
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    const panel = document.createElement("section");
    panel.className = "document-panel";
    panel.dataset.paneId = "primary";
    const content = document.createElement("div");
    panel.append(content);
    setRect(panel, { left: 0, top: 0, width: 1000, height: 500 });
    expect(documentTabDropIntentAtPoint(layout, "primary", content, 990, 250)).toEqual({ kind: "panel", paneId: "primary", position: "right" });

    layout = splitDocumentLayout(layout);
    const secondaryPanel = document.createElement("section");
    secondaryPanel.className = "document-panel";
    secondaryPanel.dataset.paneId = "secondary";
    const secondaryContent = document.createElement("div");
    secondaryPanel.append(secondaryContent);
    expect(documentTabDropIntentAtPoint(layout, "primary", secondaryContent, 500, 250)).toEqual({ kind: "panel", paneId: "secondary", position: "center" });
    expect(documentTabDropIntentAtPoint(layout, "secondary", secondaryContent, 500, 250)).toBeNull();
  });

  it("previews tab order and pane moves before the final drop", () => {
    const first = documentReference("C:/docs", "one.md");
    const second = documentReference("C:/docs", "two.md");
    const third = documentReference("C:/docs", "three.md");
    let layout = addDocumentToLayout(emptyDocumentLayout(), first);
    layout = addDocumentToLayout(layout, second);
    layout = addDocumentToLayout(layout, third);

    const reordered = previewDocumentTabDrop(layout, first.id, { kind: "insert", paneId: "primary", index: 3 });
    expect(reordered.primary.tabs.map((tab) => tab.id)).toEqual([second.id, third.id, first.id]);
    expect(layout.primary.tabs.map((tab) => tab.id)).toEqual([first.id, second.id, third.id]);
    expect(applyDocumentTabDrop(reordered, first.id, { kind: "insert", paneId: "primary", index: 3 })).toBe(reordered);

    const split = previewDocumentTabDrop(layout, third.id, { kind: "panel", paneId: "primary", position: "right" });
    expect(split).toBe(layout);
    expect(applyDocumentTabDrop(layout, third.id, { kind: "panel", paneId: "primary", position: "right" }).split).toBe(true);
  });
});
