import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { SourceRange } from "../markdown/sourceRanges";

export type TableCommand = "row-before" | "row-after" | "row-delete" | "column-before" | "column-after" | "column-delete"
  | "align-left" | "align-center" | "align-right";

interface PositionedNode {
  type: string;
  children?: PositionedNode[];
  align?: unknown[];
  position?: { start: { offset?: number; line: number }; end: { offset?: number; line: number } };
}

export interface TableContext {
  range: SourceRange;
  /** Includes the separator row at index 1. Container prefixes are kept separately. */
  lines: string[];
  prefixes: string[];
  row: number;
  column: number;
  columns: number;
  eol: "\n" | "\r\n";
}

const parser = unified().use(remarkParse).use(remarkGfm);

/** GFM splits even code spans at an unescaped pipe. Keep escaped pipes and all
 * backticks verbatim, matching the renderer rather than guessing at visual cells. */
export function splitTableRow(line: string): string[] {
  const input = line.trim();
  const boundaries: number[] = [];
  let escapes = 0;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === "|" && escapes % 2 === 0) boundaries.push(index);
    escapes = char === "\\" ? escapes + 1 : 0;
  }
  const cells: string[] = [];
  let start = boundaries[0] === 0 ? 1 : 0;
  for (const boundary of boundaries) {
    if (boundary < start) continue;
    cells.push(input.slice(start, boundary).trim());
    start = boundary + 1;
  }
  if (start < input.length || boundaries[boundaries.length - 1] !== input.length - 1) cells.push(input.slice(start).trim());
  return cells.length ? cells : [""];
}

const serialize = (cells: string[]): string => `| ${cells.join(" | ")} |`;

/** The offset comes from the first mapped header cell; row/column come from the
 * actual rendered cell, including a synthetic empty cell in a short GFM row. */
export function tableContextAt(source: string, offset: number, row: number, column: number): TableContext | null {
  if (![offset, row, column].every(value => Number.isInteger(value) && value >= 0)) return null;
  const visit = (node: PositionedNode): PositionedNode | undefined => {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (from !== undefined && to !== undefined && (offset < from || offset > to)) return undefined;
    if (node.type === "table") return node;
    for (const child of node.children ?? []) {
      const found = visit(child);
      if (found) return found;
    }
    return undefined;
  };
  const table = visit(parser.parse(source) as PositionedNode);
  if (!table?.position || !table.children || row >= table.children.length || column >= (table.align?.length ?? 0)) return null;
  const tableFrom = table.position.start.offset!;
  const tableTo = table.position.end.offset!;
  const from = source.lastIndexOf("\n", Math.max(0, tableFrom - 1)) + 1;
  const nextNewline = source.indexOf("\n", tableTo);
  let to = nextNewline === -1 ? source.length : nextNewline;
  if (source[to - 1] === "\r") to -= 1;
  const raw = source.slice(from, to);
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  if (lines.length !== table.children.length + 1) return null;
  const prefixes: string[] = [];
  let lineOffset = from;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const node = index === 1 ? undefined : table.children[index === 0 ? 0 : index - 1];
    const prefixLength = node?.position?.start.offset !== undefined
      ? node.position.start.offset - lineOffset : (line.match(/^[ \t>]*/)?.[0].length ?? 0);
    if (prefixLength < 0 || prefixLength > line.length) return null;
    prefixes.push(line.slice(0, prefixLength));
    lines[index] = line.slice(prefixLength);
    lineOffset += line.length + eol.length;
  }
  return { range: { from, to }, lines, prefixes, eol, row, column, columns: table.align!.length };
}

export function tableCommandDisabled(table: TableContext, command: TableCommand): string | null {
  if (table.row === 0 && command === "row-before") return "表头上方不能插入数据行";
  if (table.row === 0 && command === "row-delete") return "表头不能删除";
  if (table.columns <= 1 && command === "column-delete") return "至少保留一列";
  return null;
}

/** One replacement means one CodeMirror transaction and one undo step. */
export function applyTableCommand(table: TableContext, command: TableCommand): { range: SourceRange; source: string } | null {
  if (tableCommandDisabled(table, command)) return null;
  const lines = [...table.lines];
  const prefixes = [...table.prefixes];
  const selectedLine = table.row === 0 ? 0 : table.row + 1;
  if (command === "row-before" || command === "row-after") {
    const index = table.row === 0 ? 2 : selectedLine + (command === "row-after" ? 1 : 0);
    lines.splice(index, 0, serialize(Array<string>(table.columns).fill("")));
    // Separator indentation is a continuation prefix, unlike a possible list
    // marker on the header. It also preserves nested blockquote markers.
    prefixes.splice(index, 0, prefixes[1]!);
  } else if (command === "row-delete") {
    lines.splice(selectedLine, 1);
    prefixes.splice(selectedLine, 1);
  } else if (command.startsWith("align-")) {
    const cells = splitTableRow(lines[1]!);
    cells[table.column] = command === "align-left" ? ":---" : command === "align-center" ? ":---:" : "---:";
    lines[1] = serialize(cells);
  } else {
    for (let index = 0; index < lines.length; index += 1) {
      const cells = splitTableRow(lines[index]!);
      // Short rows have implicit empty cells. Keep overflow cells intact too;
      // GFM hides those cells but their source must not be silently discarded.
      while (cells.length < table.columns) cells.push("");
      if (command === "column-delete") cells.splice(table.column, 1);
      else cells.splice(table.column + (command === "column-after" ? 1 : 0), 0, index === 1 ? "---" : "");
      lines[index] = serialize(cells);
    }
  }
  return { range: table.range, source: lines.map((line, index) => prefixes[index] + line).join(table.eol) };
}
