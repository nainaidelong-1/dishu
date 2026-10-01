/** Source anchors stay useful when preview width or document content changes. */
function mappedNodes(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>("[data-source-start][data-source-end]"));
}

export function previewReadingOffset(container: HTMLElement | null, fallback = 0): number {
  if (!container) return fallback;
  const viewport = container.getBoundingClientRect();
  const node = mappedNodes(container).find(candidate => {
    const rect = candidate.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > viewport.top + 8 && rect.top < viewport.bottom;
  });
  const offset = Number(node?.getAttribute("data-source-start"));
  return node && Number.isFinite(offset) ? Math.max(0, offset) : fallback;
}

export function scrollPreviewToOffset(container: HTMLElement, offset: number): boolean {
  const nodes = mappedNodes(container);
  const node = nodes.find(candidate => {
    const from = Number(candidate.getAttribute("data-source-start"));
    const to = Number(candidate.getAttribute("data-source-end"));
    return from <= offset && to >= offset;
  }) ?? nodes.find(candidate => Number(candidate.getAttribute("data-source-start")) >= offset) ?? nodes[nodes.length - 1];
  if (!node) return false;
  node.scrollIntoView?.({ block: "start", behavior: "instant" });
  return true;
}
