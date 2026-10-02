import { describe, expect, it } from "vitest";
import { applyTableCommand, splitTableRow, tableCommandDisabled, tableContextAt, type TableCommand } from "./tableCommands";

const source = "前文\n\n| A | B |\n| :--- | ---: |\n| a | b |\n| c | d |\n\n后文";
const edit = (text: string, command: TableCommand, row = 1, column = 0) => {
  const context = tableContextAt(text, text.indexOf("A"), row, column);
  expect(context).not.toBeNull();
  const change = applyTableCommand(context!, command);
  return change && text.slice(0, change.range.from) + change.source + text.slice(change.range.to);
};

describe("Markdown table commands", () => {
  it("inserts a body row above/below the selected row without changing surrounding source", () => {
    expect(edit(source, "row-before")).toBe(source.replace("| a | b |", "|  |  |\n| a | b |"));
    expect(edit(source, "row-after")).toBe(source.replace("| a | b |", "| a | b |\n|  |  |"));
    expect(edit(source, "row-after", 0)).toBe(source.replace("| a | b |", "|  |  |\n| a | b |"));
  });

  it("deletes only the selected data row and permits deleting the last data row", () => {
    expect(edit(source, "row-delete", 2)).toBe(source.replace("\n| c | d |", ""));
    const single = "| A |\n| --- |\n| only |\n\n之后";
    expect(edit(single, "row-delete")).toBe("| A |\n| --- |\n\n之后");
    expect(edit("| A |\n| --- |", "row-after", 0)).toBe("| A |\n| --- |\n|  |");
  });

  it("protects the header and the last column with explicit reasons", () => {
    const header = tableContextAt(source, source.indexOf("A"), 0, 0)!;
    expect(tableCommandDisabled(header, "row-delete")).toBe("表头不能删除");
    expect(tableCommandDisabled(header, "row-before")).toBe("表头上方不能插入数据行");
    expect(applyTableCommand(header, "row-delete")).toBeNull();
    const only = tableContextAt("| A |\n| --- |", 0, 0, 0)!;
    expect(tableCommandDisabled(only, "column-delete")).toBe("至少保留一列");
    expect(applyTableCommand(only, "column-delete")).toBeNull();
  });

  it("inserts and deletes matching columns in the header, separator and every row", () => {
    expect(edit(source, "column-before", 1, 1)).toBe("前文\n\n| A |  | B |\n| :--- | --- | ---: |\n| a |  | b |\n| c |  | d |\n\n后文");
    expect(edit(source, "column-after", 1, 1)).toContain("| A | B |  |\n| :--- | ---: | --- |\n| a | b |  |");
    expect(edit(source, "column-delete", 1, 0)).toBe("前文\n\n| B |\n| ---: |\n| b |\n| d |\n\n后文");
  });

  it.each([["align-left", ":---"], ["align-center", ":---:"], ["align-right", "---:"]] as const)("%s changes only the chosen separator", (command, delimiter) => {
    expect(edit(source, command, 2, 0)).toBe(source.replace("| :--- | ---: |", `| ${delimiter} | ---: |`));
  });

  it("retains CRLF, leading indentation and final newline", () => {
    const crlf = "before\r\n\r\n  | A | B |\r\n  | --- | --- |\r\n  | x | y |\r\n";
    expect(edit(crlf, "row-after")).toBe(crlf.replace("  | x | y |\r\n", "  | x | y |\r\n  |  |  |\r\n"));
    expect(edit(crlf, "column-delete", 1, 1)).toBe("before\r\n\r\n  | A |\r\n  | --- |\r\n  | x |\r\n");
  });

  it("preserves quoted/list container prefixes when inserting and changing columns", () => {
    const quoted = "> | A | B |\n> |---|---|\n> |x|y|";
    expect(edit(quoted, "row-before")).toBe("> | A | B |\n> |---|---|\n> |  |  |\n> |x|y|");
    expect(edit(quoted, "column-delete", 1, 0)).toBe("> | B |\n> | --- |\n> | y |");
    const list = "- A | B\n  --- | ---\n  x | y";
    expect(edit(list, "row-after", 0)).toBe("- A | B\n  --- | ---\n  |  |  |\n  x | y");
  });

  it("preserves escaped pipes, escaped backslashes, code spans and inline Markdown", () => {
    const original = "| A | B |\n|---|---|\n| `a\\|b` | **c** \\| d |";
    expect(edit(original, "column-before", 1, 1)).toBe("| A |  | B |\n| --- | --- | --- |\n| `a\\|b` |  | **c** \\| d |");
    expect(splitTableRow("| a\\|b | `c\\|d` | e\\\\ | f |")).toEqual(["a\\|b", "`c\\|d`", "e\\\\", "f"]);
    // GFM requires pipes inside code spans to be escaped; unescaped pipes are
    // real delimiters in the app's renderer and must stay consistent here.
    expect(splitTableRow("| `a|b` | c |")).toEqual(["`a", "b`", "c"]);
  });

  it("pads implicit cells without losing overflow source in uneven rows", () => {
    const uneven = "A | B\n---|---\nshort\nx|y|hidden";
    expect(edit(uneven, "column-after", 1, 1)).toBe("| A | B |  |\n| --- | --- | --- |\n| short |  |  |\n| x | y |  | hidden |");
    expect(edit(uneven, "column-delete", 1, 0)).toContain("| y | hidden |");
  });

  it("accepts trailing escaped pipes and empty cells with or without border pipes", () => {
    expect(splitTableRow("| a | b\\|")).toEqual(["a", "b\\|"]);
    expect(splitTableRow("||")).toEqual([""]);
    expect(splitTableRow("a || c")).toEqual(["a", "", "c"]);
    expect(edit("A|B\n---|---\nx|", "column-before", 1, 1)).toContain("| x |  |  |");
  });

  it("refuses non-table text, fenced table text, invalid offsets and invalid cells", () => {
    expect(tableContextAt("plain", 0, 0, 0)).toBeNull();
    expect(tableContextAt("```\nA|B\n---|---\n```", 4, 0, 0)).toBeNull();
    expect(tableContextAt(source, -1, 0, 0)).toBeNull();
    expect(tableContextAt(source, source.indexOf("A"), 20, 0)).toBeNull();
    expect(tableContextAt(source, source.indexOf("A"), 0, 2)).toBeNull();
    expect(tableContextAt(source, source.indexOf("后文"), 0, 0)).toBeNull();
  });
});
