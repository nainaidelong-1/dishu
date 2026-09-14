import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import App from "./App";

/**
 * 渲染冒烟测试。
 *
 * 目的不是验证具体文案（文案会随功能迭代改变），而是守住底线：
 * 应用能挂载、主区域存在、挂载过程不抛异常。它是后续所有 UI 测试的落点。
 */
describe("App 渲染冒烟", () => {
  it("能挂载并渲染出主区域", () => {
    render(<App />);
    expect(screen.getByRole("main")).toBeInTheDocument();
  });
});
