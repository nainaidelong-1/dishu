import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
vi.mock("./components/SourceEditor", () => import("./test/FakeSourceEditor"));
beforeEach(() => window.localStorage.clear());
describe("App search navigation", () => {
  it("opens current unsaved content and selects two hits in one existing document", async () => {
    render(<App />); fireEvent.click(screen.getByTestId("open-workspace"));
    fireEvent.click(await screen.findByTestId("tree-item-README.md"));
    const area = await screen.findByTestId("editor") as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: "needle first\nneedle second" } });
    fireEvent.keyDown(window, { key: "f", ctrlKey: true, shiftKey: true });
    fireEvent.change(screen.getByRole("textbox", { name: "搜索正文" }), { target: { value: "needle" } });
    fireEvent.click(await screen.findByRole("button", { name: "sample-workspace/README.md 第 1 行 第 1 列" }, { timeout: 5000 }));
    await waitFor(() => expect(area.selectionStart).toBe(0)); expect(area.selectionEnd).toBe(6);
    fireEvent.keyDown(window, { key: "f", ctrlKey: true, shiftKey: true });
    fireEvent.change(screen.getByRole("textbox", { name: "搜索正文" }), { target: { value: "needle" } });
    fireEvent.click(await screen.findByRole("button", { name: "sample-workspace/README.md 第 2 行 第 1 列" }, { timeout: 5000 }));
    await waitFor(() => expect(area.selectionStart).toBe(13)); expect(area.selectionEnd).toBe(19);
    expect(area.value).toBe("needle first\nneedle second");
    expect(screen.getAllByRole("tab", { name: /README.md/ })).toHaveLength(1);
  });
  it("opens a previously closed file from a body match in an unexpanded directory", async () => {
    render(<App />); fireEvent.click(screen.getByTestId("open-workspace"));
    await screen.findByTestId("tree-item-README.md");
    fireEvent.click(screen.getByRole("button", { name: "全文搜索" }));
    fireEvent.change(screen.getByRole("textbox", { name: "搜索正文" }), { target: { value: "状态栏显示" } });
    fireEvent.click(await screen.findByRole("button", { name: /sample-workspace\/docs\/advanced\/tips.md 第 4 行/ }, { timeout: 5000 }));
    const area = await screen.findByTestId("editor") as HTMLTextAreaElement;
    await waitFor(() => expect(area.value.slice(area.selectionStart, area.selectionEnd)).toBe("状态栏显示"));
  });
});
