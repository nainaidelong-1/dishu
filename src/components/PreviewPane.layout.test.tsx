import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MermaidResult } from "../markdown/mermaid";
import { PreviewPane } from "./PreviewPane";

const { renderDiagrams } = vi.hoisted(() => ({ renderDiagrams: vi.fn() }));
vi.mock("../markdown/mermaid", () => ({ renderMermaidBlocks: renderDiagrams }));

interface DiagramTask {
  container: HTMLElement;
  signal: AbortSignal;
  resolve(result: MermaidResult): void;
}

let tasks: DiagramTask[];
beforeEach(() => {
  tasks = [];
  renderDiagrams.mockReset();
  renderDiagrams.mockImplementation((container: HTMLElement, { signal }: { signal: AbortSignal }) => new Promise<MermaidResult>(resolve => {
    tasks.push({ container, signal, resolve });
  }));
});

async function complete(task: DiagramTask, result = { rendered: 0, failed: 0 }): Promise<void> {
  await act(async () => { task.resolve(result); await Promise.resolve(); });
}

describe("PreviewPane layout readiness", () => {
  it("waits for a delayed diagram's final DOM before notifying position restoration", async () => {
    const markdown = "# Diagram\n\n```mermaid\ngraph TD; A-->B\n```\n\n## Continue here";
    const ready = vi.fn(() => expect(screen.getByTestId("preview").querySelector(".mermaid-diagram svg")).not.toBeNull());
    render(<PreviewPane markdown={markdown} debounceMs={0} onRendered={ready} />);
    expect(screen.getByRole("heading", { name: "Continue here" })).toBeInTheDocument();
    expect(tasks).toHaveLength(1);
    expect(ready).not.toHaveBeenCalled();
    const diagram = document.createElement("div");
    diagram.className = "mermaid-diagram";
    diagram.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="900"></svg>';
    tasks[0].container.querySelector("pre")!.append(diagram);
    await complete(tasks[0], { rendered: 1, failed: 0 });
    expect(ready).toHaveBeenCalledExactlyOnceWith(markdown);
  });

  it("reports normal readiness when there are no diagrams", async () => {
    const markdown = "# Plain text\n\nNo diagram resources needed";
    const ready = vi.fn();
    renderDiagrams.mockResolvedValue({ rendered: 0, failed: 0 });
    render(<PreviewPane markdown={markdown} debounceMs={0} onRendered={ready} />);
    await waitFor(() => expect(ready).toHaveBeenCalledExactlyOnceWith(markdown));
  });

  it("does not treat an aborted old diagram task as current layout readiness", async () => {
    const old = "# Old\n\n```mermaid\ngraph TD; A-->B\n```";
    const current = "# Current\n\n```mermaid\ngraph TD; C-->D\n```";
    const ready = vi.fn();
    const { rerender } = render(<PreviewPane markdown={old} debounceMs={0} onRendered={ready} />);
    const oldTask = tasks[0];
    rerender(<PreviewPane markdown={current} debounceMs={0} onRendered={ready} />);
    await screen.findByRole("heading", { name: "Current" });
    expect(tasks).toHaveLength(2);
    expect(oldTask.signal.aborted).toBe(true);
    await complete(oldTask, { rendered: 1, failed: 0 });
    expect(ready).not.toHaveBeenCalled();
    await complete(tasks[1], { rendered: 1, failed: 0 });
    expect(ready).toHaveBeenCalledExactlyOnceWith(current);
  });

  it("does not reuse completed A readiness after A→B→A while the newest diagrams are pending", async () => {
    const a = "# A\n\n```mermaid\ngraph TD; A-->B\n```";
    const b = "# B\n\n```mermaid\ngraph TD; B-->C\n```";
    const ready = vi.fn();
    const { rerender } = render(<PreviewPane markdown={a} debounceMs={0} onRendered={ready} />);
    await complete(tasks[0], { rendered: 1, failed: 0 });
    expect(ready).toHaveBeenCalledExactlyOnceWith(a);
    ready.mockClear();
    rerender(<PreviewPane markdown={b} debounceMs={0} onRendered={ready} />);
    await screen.findByRole("heading", { name: "B" });
    rerender(<PreviewPane markdown={a} debounceMs={0} onRendered={ready} />);
    await screen.findByRole("heading", { name: "A" });
    expect(tasks).toHaveLength(3);
    expect(tasks[0].signal.aborted).toBe(true);
    expect(tasks[1].signal.aborted).toBe(true);
    expect(ready).not.toHaveBeenCalled();
    await complete(tasks[1], { rendered: 1, failed: 0 });
    expect(ready).not.toHaveBeenCalled();
    await complete(tasks[2], { rendered: 1, failed: 0 });
    expect(ready).toHaveBeenCalledExactlyOnceWith(a);
  });

  it("uses a changed callback after layout completion without rerendering the diagrams", async () => {
    const markdown = "# Stable\n\n```mermaid\ngraph TD; A-->B\n```";
    const first = vi.fn(), pending = vi.fn(), current = vi.fn();
    const { rerender } = render(<PreviewPane markdown={markdown} debounceMs={0} onRendered={first} />);
    rerender(<PreviewPane markdown={markdown} debounceMs={0} onRendered={pending} />);
    expect(renderDiagrams).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(pending).not.toHaveBeenCalled();
    await complete(tasks[0], { rendered: 1, failed: 0 });
    expect(first).not.toHaveBeenCalled();
    expect(pending).toHaveBeenCalledExactlyOnceWith(markdown);
    rerender(<PreviewPane markdown={markdown} debounceMs={0} onRendered={current} />);
    expect(current).toHaveBeenCalledExactlyOnceWith(markdown);
    expect(renderDiagrams).toHaveBeenCalledTimes(1);
    expect(tasks[0].signal.aborted).toBe(false);
  });

  it("keeps the old preview non-ready for a new source during its debounce interval", async () => {
    const ready = vi.fn();
    const { rerender } = render(<PreviewPane markdown="# Old" debounceMs={120} onRendered={ready} />);
    rerender(<PreviewPane markdown="# New" debounceMs={120} onRendered={ready} />);
    expect(screen.getByRole("heading", { name: "Old" })).toBeInTheDocument();
    await complete(tasks[0]);
    expect(ready).not.toHaveBeenCalled();
    await screen.findByRole("heading", { name: "New" });
    expect(tasks).toHaveLength(2);
    await complete(tasks[1]);
    expect(ready).toHaveBeenCalledExactlyOnceWith("# New");
  });

  it("does not notify readiness after the pane has unmounted", async () => {
    const ready = vi.fn();
    const { unmount } = render(<PreviewPane markdown="# Closed" debounceMs={0} onRendered={ready} />);
    const task = tasks[0];
    unmount();
    expect(task.signal.aborted).toBe(true);
    await complete(task);
    expect(ready).not.toHaveBeenCalled();
  });
});
