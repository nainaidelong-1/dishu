import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DocumentTransferConflictDialog } from "./DocumentTransferConflictDialog";

describe("document transfer conflict dialog", () => {
  it("lets the user choose the source draft, target draft or cancel", () => {
    const onChoose = vi.fn();
    render(<DocumentTransferConflictDialog path="draft.md" onChoose={onChoose} />);

    fireEvent.click(screen.getByTestId("keep-source-document"));
    fireEvent.click(screen.getByTestId("keep-target-document"));
    fireEvent.click(screen.getByTestId("cancel-document-transfer"));

    expect(onChoose.mock.calls).toEqual([["source"], ["target"], ["cancel"]]);
  });
});
