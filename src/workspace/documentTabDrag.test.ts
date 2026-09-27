import { describe, expect, it } from "vitest";

import { addDocumentToLayout, documentReference, emptyDocumentLayout, splitDocumentLayout } from "./documentTabs";
import { documentTabDropIntentAtPoint } from "./documentTabDrag";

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
});
