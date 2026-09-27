import { beforeEach, describe, expect, it } from "vitest";

import {
  clearPendingDocumentTransfer,
  DOCUMENT_WINDOW_REGISTRY_KEY,
  readDetachedWindowLabels,
  readPendingDocumentTransfer,
  registerDetachedWindow,
  unregisterDetachedWindow,
  withLatestDocumentScroll,
  writePendingDocumentTransfer,
  type DocumentTabTransfer,
} from "./documentWindowSession";

const transfer: DocumentTabTransfer = {
  transferId: "transfer-1",
  sourceWindowLabel: "main",
  targetWindowLabel: "document-a12bc3",
  reference: { id: "C:/notes\u0000draft.md", root: "C:/notes", path: "draft.md" },
  file: {
    workspaceRoot: "C:/notes",
    path: "draft.md",
    text: "unsaved draft",
    baselineText: "saved text",
    baselineEncoding: "utf-8",
    mtimeMs: 123,
    eol: "lf",
    encoding: "utf-8-bom",
  },
  view: {
    mode: "source",
    selection: { from: 2, to: 7 },
    caretLine: 1,
    caretColumn: 8,
    sourceScrollTop: 120,
    previewScrollTop: 0,
  },
  editorStateJson: { doc: "unsaved draft", history: { done: [], undone: [] } },
};

describe("document window session storage", () => {
  beforeEach(() => window.localStorage.clear());

  it("registers each detached window once and ignores invalid labels", () => {
    registerDetachedWindow("document-a12bc3");
    registerDetachedWindow("document-a12bc3");
    registerDetachedWindow("main");

    expect(readDetachedWindowLabels()).toEqual(["document-a12bc3"]);
    unregisterDetachedWindow("document-a12bc3");
    expect(readDetachedWindowLabels()).toEqual([]);
  });

  it("round trips a pending transfer with draft, encoding, view and history state", () => {
    writePendingDocumentTransfer(transfer);

    expect(readPendingDocumentTransfer("document-a12bc3")).toEqual(transfer);
    expect(readPendingDocumentTransfer("document-other")).toBeNull();
    clearPendingDocumentTransfer("document-a12bc3");
    expect(readPendingDocumentTransfer("document-a12bc3")).toBeNull();
  });

  it("ignores malformed saved window state", () => {
    window.localStorage.setItem(DOCUMENT_WINDOW_REGISTRY_KEY, "{broken");
    expect(readDetachedWindowLabels()).toEqual([]);

    window.localStorage.setItem("mdreader.pendingDocumentTransfer.v1.document-a12bc3", "{}");
    expect(readPendingDocumentTransfer("document-a12bc3")).toBeNull();
  });

  it("captures the live scroll positions while preserving saved positions when a view is unavailable", () => {
    expect(withLatestDocumentScroll(transfer.view, 480, 960)).toEqual({
      ...transfer.view,
      sourceScrollTop: 480,
      previewScrollTop: 960,
    });
    expect(withLatestDocumentScroll(transfer.view, undefined, Number.NaN)).toEqual(transfer.view);
  });
});
