export type EditableBlockKind = "paragraph" | "heading" | "list" | "quote" | "table-cell" | "code";

function escapeMarkdownText(value: string): string {
  return value.replace(/[\\`*_{}\[\]()#+\-.!|>~$]/g, "\\$&");
}

function inlineCode(value: string): string {
  const runs = value.match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(1, ...runs.map((run) => run.length + 1)));
  const padding = value.startsWith(" ") || value.endsWith(" ") || value.startsWith("`") || value.endsWith("`") ? " " : "";
  return `${fence}${padding}${value}${padding}${fence}`;
}

function isBlockElement(node: Node | undefined): boolean {
  if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
  return ["p", "div", "section", "blockquote", "ul", "ol", "li"].includes(
    (node as Element).tagName.toLowerCase(),
  );
}

function serializeContainerNodes(
  nodes: NodeListOf<ChildNode> | ChildNode[],
  kind: EditableBlockKind,
  source: string,
): string {
  let result = "";
  let previousWasBlock = false;
  const children = Array.from(nodes);
  for (let index = 0; index < children.length; index += 1) {
    const node = children[index];
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() === "") {
      const previous = children[index - 1];
      const next = children[index + 1];
      if (isBlockElement(previous) || isBlockElement(next)) continue;
    }
    const block = isBlockElement(node);
    if (result !== "" && (block || previousWasBlock) && !result.endsWith("\n")) result += "\n";
    result += serializeNode(node, kind, source);
    previousWasBlock = block;
  }
  return result;
}

function serializeNode(node: Node, kind: EditableBlockKind, source: string): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeMarkdownText(node.nodeValue ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  const sourceKind = element.getAttribute("data-source-kind");
  if (sourceKind === "token" || tag === "img") {
    const from = Number(element.getAttribute("data-source-start"));
    const to = Number(element.getAttribute("data-source-end"));
    if (Number.isFinite(from) && Number.isFinite(to) && to >= from) return source.slice(from, to);
  }
  if (tag === "input" || tag === "img") return "";
  if (tag === "br") return kind === "paragraph" ? "  \n" : "\n";
  if (["p", "div", "section", "blockquote", "ul", "ol", "li"].includes(tag)) {
    return serializeContainerNodes(element.childNodes, kind, source);
  }

  const children = Array.from(element.childNodes).map((child) => serializeNode(child, kind, source)).join("");
  if (tag === "strong" || tag === "b") return `**${children}**`;
  if (tag === "em" || tag === "i") return `*${children}*`;
  if (tag === "del" || tag === "s" || tag === "strike") return `~~${children}~~`;
  if (tag === "code") return inlineCode(element.textContent ?? "");
  if (tag === "a") {
    const href = element.getAttribute("href") ?? "";
    return `[${children}](<${href.replace(/>/g, "%3E")}>)`;
  }
  // Spans include source-map and syntax-highlight wrappers. Keep their text and
  // allowlisted inline tags while omitting all renderer-only attributes.
  return children;
}

function serializeChildren(element: Element, kind: EditableBlockKind, source: string): string {
  return serializeContainerNodes(element.childNodes, kind, source);
}

function quotePrefix(source: string, offset: number): string {
  const lineStart = source.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  const lineEnd = source.indexOf("\n", lineStart);
  const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
  return /^(\s*>[ \t]?)/.exec(line)?.[1] ?? "> ";
}

function listContinuationPrefix(source: string, offset: number): string {
  const lineStart = source.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  return " ".repeat(Math.max(0, offset - lineStart));
}

/** Serialize the editable preview DOM back to Markdown without its visual wrappers. */
export function serializeEditableBlock(
  element: Element,
  kind: EditableBlockKind,
  source: string,
  sourceStart: number,
  sourceEnd?: number,
): string {
  if (kind === "code") {
    const edited = element.textContent ?? "";
    const originalEnding = sourceEnd === undefined
      ? ""
      : /(?:\r\n|\n)$/.exec(source.slice(sourceStart, sourceEnd))?.[0] ?? "";
    return originalEnding !== "" && !/(?:\r\n|\n)$/.test(edited) ? edited + originalEnding : edited;
  }

  let content = serializeChildren(element, kind, source);
  if (kind === "heading") return content.replace(/\r?\n+/g, " ").trim();
  if (kind === "table-cell") return content.replace(/\r?\n+/g, "<br>");
  if (kind === "quote") {
    const prefix = quotePrefix(source, sourceStart);
    const lines = content.split(/\r?\n/);
    while (lines.length > 0 && lines[0]?.trim() === "") lines.shift();
    while (lines.length > 0 && lines[lines.length - 1]?.trim() === "") lines.pop();
    return lines.map((line) => `${prefix}${line}`).join("\n");
  }
  if (kind === "list") {
    const continuation = listContinuationPrefix(source, sourceStart);
    return content.split(/\r?\n/).map((line, index) => index === 0 ? line : `${continuation}${line}`).join("\n");
  }
  return content;
}
