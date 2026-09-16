/**
 * 设置面板测试（R-26 / R-27 的界面部分）。
 *
 * 面板本身很薄，要验证的是三件事：
 * 交互把**正确的值**抛给 onChange、受控显示正确、关闭回调可用。
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "../settings/settings";
import { SettingsPopover } from "./SettingsPopover";

function setup(overrides: Partial<Parameters<typeof SettingsPopover>[0]> = {}) {
  const handlers = { onChange: vi.fn(), onClose: vi.fn() };
  const view = render(
    <SettingsPopover settings={{ ...DEFAULT_SETTINGS }} {...handlers} {...overrides} />,
  );
  return { view, handlers };
}

describe("SettingsPopover", () => {
  it("三个可调项都在：主题三选、字号滑杆、阅读宽度滑杆", () => {
    setup();
    expect(screen.getByTestId("theme-system")).toBeInTheDocument();
    expect(screen.getByTestId("theme-light")).toBeInTheDocument();
    expect(screen.getByTestId("theme-dark")).toBeInTheDocument();
    expect(screen.getByTestId("reading-size")).toBeInTheDocument();
    expect(screen.getByTestId("reading-measure")).toBeInTheDocument();
  });

  it("当前主题高亮显示", () => {
    setup({ settings: { ...DEFAULT_SETTINGS, theme: "dark" } });
    expect(screen.getByTestId("theme-dark")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("theme-system")).toHaveAttribute("aria-pressed", "false");
  });

  it("切换主题抛出正确的值", () => {
    const { handlers } = setup();
    fireEvent.click(screen.getByTestId("theme-dark"));
    expect(handlers.onChange).toHaveBeenCalledWith({ theme: "dark" });
  });

  it("拖动字号滑杆抛出数值", () => {
    const { handlers } = setup();
    fireEvent.change(screen.getByTestId("reading-size"), { target: { value: "19" } });
    expect(handlers.onChange).toHaveBeenCalledWith({ readingSize: 19 });
  });

  it("切到「固定」后才拖动阅读宽度滑杆（自适应下滑杆禁用）", () => {
    const { handlers } = setup({
      settings: { ...DEFAULT_SETTINGS, readingWidthMode: "fixed" },
    });
    fireEvent.change(screen.getByTestId("reading-measure"), { target: { value: "82" } });
    expect(handlers.onChange).toHaveBeenCalledWith({ readingMeasure: 82 });
  });

  it("阅读宽度两种模式可切换；自适应下滑杆禁用并显示上限", () => {
    const { handlers } = setup();
    expect(screen.getByTestId("reading-measure")).toBeDisabled();
    expect(screen.getByTestId("reading-measure-value")).toHaveTextContent("自适应");

    fireEvent.click(screen.getByTestId("reading-width-fixed"));
    expect(handlers.onChange).toHaveBeenCalledWith({ readingWidthMode: "fixed" });
  });

  it("固定模式下显示具体字符宽度且滑杆可用", () => {
    setup({ settings: { ...DEFAULT_SETTINGS, readingWidthMode: "fixed", readingMeasure: 74 } });
    expect(screen.getByTestId("reading-measure")).toBeEnabled();
    expect(screen.getByTestId("reading-measure-value")).toHaveTextContent("74ch");
  });

  it("受控显示当前字号与阅读宽度", () => {
    setup({
      settings: {
        ...DEFAULT_SETTINGS,
        readingSize: 19,
        readingWidthMode: "fixed",
        readingMeasure: 82,
      },
    });
    expect(screen.getByTestId("reading-size")).toHaveValue("19");
    expect(screen.getByTestId("reading-measure")).toHaveValue("82");
    expect(screen.getByTestId("reading-size-value")).toHaveTextContent("19px");
  });

  it("「完成」触发关闭回调", () => {
    const { handlers } = setup();
    fireEvent.click(screen.getByTestId("settings-done"));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });
});
