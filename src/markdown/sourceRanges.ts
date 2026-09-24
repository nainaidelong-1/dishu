/** UTF-16 source offsets shared by CodeMirror and the rendered preview. */
export interface SourceRange {
  from: number;
  to: number;
}

type BoundarySide = "start" | "end";

function numericAttribute(element: Element, name: string): number | null {
  const value = element.getAttribute(name);
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const result: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    result.push(node as Text);
    node = walker.nextNode();
  }
  return result;
}

function textOffsetWithin(root: Node, target: Node, offset: number): number | null {
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node === target) return total + Math.min(offset, node.textContent?.length ?? 0);
    total += node.textContent?.length ?? 0;
    node = walker.nextNode();
  }
  if (target === root && root.nodeType === Node.ELEMENT_NODE) {
    const children = root.childNodes;
    const childOffset = Math.max(0, Math.min(offset, children.length));
    total = 0;
    for (let index = 0; index < childOffset; index += 1) total += children[index]?.textContent?.length ?? 0;
    return total;
  }
  return null;
}

function sourceMapFor(element: Element): number[] | null {
  const raw = element.getAttribute("data-source-map");
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every((item) => typeof item === "number") ? value : null;
  } catch {
    return null;
  }
}

function sourceAt(element: Element, visibleOffset: number): number | null {
  const from = numericAttribute(element, "data-source-start");
  const to = numericAttribute(element, "data-source-end");
  if (from === null || to === null) return null;

  const map = sourceMapFor(element);
  const textLength = element.textContent?.length ?? 0;
  const index = Math.max(0, Math.min(visibleOffset, textLength));
  if (!map) return Math.min(to, from + index);
  const mapped = map[Math.min(index, map.length - 1)];
  return typeof mapped === "number" ? Math.max(from, Math.min(to, mapped)) : null;
}

function textOffsetForSource(element: Element, sourceOffset: number, side: BoundarySide): number {
  const from = numericAttribute(element, "data-source-start") ?? 0;
  const map = sourceMapFor(element);
  const textLength = element.textContent?.length ?? 0;
  if (!map) return Math.max(0, Math.min(textLength, sourceOffset - from));

  if (side === "start") {
    const index = map.findIndex((offset) => offset >= sourceOffset);
    return index === -1 ? textLength : index;
  }
  let index = map.length - 1;
  while (index > 0 && (map[index] ?? 0) > sourceOffset) index -= 1;
  return Math.max(0, Math.min(textLength, index));
}

function codeElementFor(node: Node, container: Element): Element | null {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  const code = element?.closest("code[data-source-kind]") ?? null;
  return code && container.contains(code) ? code : null;
}

function endpointToSource(
  container: Element,
  node: Node,
  offset: number,
  side: BoundarySide,
): number | null {
  const code = codeElementFor(node, container);
  if (code) {
    const sourceStart = numericAttribute(code, "data-source-start");
    const local = textOffsetWithin(code, node, offset);
    const sourceEnd = numericAttribute(code, "data-source-end");
    if (sourceStart !== null && local !== null && sourceEnd !== null) {
      return Math.max(sourceStart, Math.min(sourceEnd, sourceStart + local));
    }
  }

  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  const token = element?.closest('[data-source-kind="token"]') ?? null;
  if (token && container.contains(token)) {
    return numericAttribute(token, side === "start" ? "data-source-start" : "data-source-end");
  }
  const sourceText = element?.closest(".md-source-text") ?? null;
  if (sourceText && container.contains(sourceText)) {
    const local = textOffsetWithin(sourceText, node, offset);
    if (local !== null) return sourceAt(sourceText, local);
  }

  const block = element?.closest("[data-block-start]") ?? null;
  return block && container.contains(block)
    ? numericAttribute(block, side === "start" ? "data-block-start" : "data-block-end")
    : null;
}

/** Convert the user's rendered-text selection into its Markdown source range. */
export function previewSelectionToSource(container: Element, selection: Selection | null): SourceRange | null {
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;

  const from = endpointToSource(container, range.startContainer, range.startOffset, "start");
  const to = endpointToSource(container, range.endContainer, range.endOffset, "end");
  if (from === null || to === null) return null;
  return { from: Math.min(from, to), to: Math.max(from, to) };
}

function wrapTextRange(root: Node, from: number, to: number): void {
  if (to <= from) return;
  const nodes = textNodes(root);
  let cursor = 0;
  for (const original of nodes) {
    const length = original.textContent?.length ?? 0;
    const start = Math.max(0, from - cursor);
    const end = Math.min(length, to - cursor);
    cursor += length;
    if (end <= start) continue;

    let selected = original;
    if (end < length) selected.splitText(end);
    if (start > 0) selected = selected.splitText(start);
    const highlight = document.createElement("span");
    highlight.className = "md-source-selection";
    highlight.dataset.mdSelectionHighlight = "true";
    selected.parentNode?.insertBefore(highlight, selected);
    highlight.append(selected);
  }
}

function clearSourceHighlights(container: Element): void {
  for (const active of Array.from(container.querySelectorAll(".md-source-active-block"))) {
    active.classList.remove("md-source-active-block");
  }
  for (const active of Array.from(container.querySelectorAll(".md-source-active-token"))) {
    active.classList.remove("md-source-active-token");
  }
  for (const highlight of Array.from(container.querySelectorAll("[data-md-selection-highlight='true']"))) {
    highlight.replaceWith(...Array.from(highlight.childNodes));
  }
}

function activeBlockForSource(container: Element, range: SourceRange): Element | null {
  const target = range.from;
  return Array.from(container.querySelectorAll("[data-block-start][data-block-end]"))
    .filter((element) => {
      const from = numericAttribute(element, "data-block-start");
      const to = numericAttribute(element, "data-block-end");
      return from !== null && to !== null && from <= target && target <= to;
    })
    .sort((left, right) => {
      const leftSize = (numericAttribute(left, "data-block-end") ?? 0) - (numericAttribute(left, "data-block-start") ?? 0);
      const rightSize = (numericAttribute(right, "data-block-end") ?? 0) - (numericAttribute(right, "data-block-start") ?? 0);
      return leftSize - rightSize;
    })[0] ?? null;
}

function highlightMappedText(container: Element, element: Element, range: SourceRange): void {
  if (textNodes(element).length === 0) return;
  const textLength = element.textContent?.length ?? 0;
  const map = sourceMapFor(element);
  let from = textOffsetForSource(element, range.from, "start");
  let to = range.from === range.to ? from + 1 : textOffsetForSource(element, range.to, "end");

  if (range.from === range.to && from >= textLength && textLength > 0) from = textLength - 1;
  from = Math.max(0, Math.min(textLength, from));
  to = Math.max(from, Math.min(textLength, to));
  if (to === from && map && from < textLength) to += 1;
  wrapTextRange(element, from, to);
  void container;
}

/** Scroll to and visibly mark the source interval represented by CodeMirror. */
export function syncPreviewToSource(container: Element, range: SourceRange): void {
  clearSourceHighlights(container);
  const block = activeBlockForSource(container, range);
  block?.classList.add("md-source-active-block");

  const code = Array.from(container.querySelectorAll("code[data-source-kind]")).find((element) => {
    const from = numericAttribute(element, "data-source-start");
    const to = numericAttribute(element, "data-source-end");
    return from !== null && to !== null && from <= range.from && range.from <= to;
  });
  if (code) {
    const from = numericAttribute(code, "data-source-start") ?? 0;
    const start = Math.max(0, Math.min(code.textContent?.length ?? 0, range.from - from));
    const end = Math.max(start, Math.min(code.textContent?.length ?? 0, range.to === range.from ? start + 1 : range.to - from));
    wrapTextRange(code, start, end);
  } else {
    for (const token of Array.from(container.querySelectorAll('[data-source-kind="token"]'))) {
      const from = numericAttribute(token, "data-source-start");
      const to = numericAttribute(token, "data-source-end");
      if (from !== null && to !== null && from <= range.from && to >= range.from && (range.to === range.from || range.from < to && range.to > from)) {
        token.classList.add("md-source-active-token");
      }
    }
    const candidates = Array.from(container.querySelectorAll(".md-source-text")).filter((element) => {
      const from = numericAttribute(element, "data-source-start");
      const to = numericAttribute(element, "data-source-end");
      return from !== null && to !== null && (range.from === range.to
        ? from <= range.from && range.from <= to
        : from < range.to && to > range.from);
    });
    for (const element of candidates) highlightMappedText(container, element, range);
  }

  const scrollTarget = block ?? code ?? null;
  scrollTarget?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
}

/** Move CodeMirror to a rendered preview selection, preserving inline precision. */
export function sourceRangeForPreviewSelection(container: Element): SourceRange | null {
  return previewSelectionToSource(container, document.getSelection());
}
