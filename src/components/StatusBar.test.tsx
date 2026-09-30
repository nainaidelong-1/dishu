import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBar, type StatusBarProps } from "./StatusBar";

const props: StatusBarProps = {
  workspaceName: "docs", filePath: "README.md", eol: "lf", isDirty: false,
  externallyChanged: false, text: "# 文档\n", caret: { line: 1, column: 1 }, status: "",
};

describe("StatusBar 换行格式", () => {
  it("LF 使用中文名称并解释含义与保存行为", () => {
    render(<StatusBar {...props} />);
    const item = screen.getByTestId("status-eol");
    expect(item).toHaveTextContent("换行：LF");
    expect(item).toHaveAttribute("title", expect.stringContaining("一个换行字符"));
    expect(item).toHaveAttribute("title", expect.stringContaining("保存时保留原格式"));
  });
  it("CRLF 正确显示回车与换行的说明", () => {
    render(<StatusBar {...props} eol="crlf" />);
    expect(screen.getByTestId("status-eol")).toHaveTextContent("换行：CRLF");
    expect(screen.getByTestId("status-eol")).toHaveAttribute("title", expect.stringContaining("Windows"));
  });
  it("空面板没有伪造的文件换行信息", () => {
    const { rerender } = render(<StatusBar {...props} filePath={null} eol={null} />);
    expect(screen.queryByTestId("status-eol")).toBeNull();
    rerender(<StatusBar {...props} eol={null} />);
    expect(screen.queryByTestId("status-eol")).toBeNull();
  });
  it("切换当前文档后显示新文档的格式", () => {
    const { rerender } = render(<StatusBar {...props} />);
    rerender(<StatusBar {...props} filePath="windows.md" eol="crlf" />);
    expect(screen.getByTestId("status-path")).toHaveTextContent("windows.md");
    expect(screen.getByTestId("status-eol")).toHaveTextContent("换行：CRLF");
  });
});
