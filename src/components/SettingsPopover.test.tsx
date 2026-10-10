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
  it("设置分区与缩略图可访问，滑杆颜色进度对应实际数值", () => {
    const { view, handlers } = setup({ settings: { ...DEFAULT_SETTINGS, readingZoom: 200, readingSize: 20, readingWidthMode: "fixed", readingMeasure: 160 } });
    for (const name of ["界面风格", "阅读排版", "编辑偏好"]) expect(screen.getByRole("region", { name })).toBeInTheDocument();
    for (const id of ["reading-zoom", "reading-size", "reading-measure"]) expect(screen.getByTestId(id).style.getPropertyValue("--range-progress")).toBe("100%");
    view.rerender(<SettingsPopover settings={{ ...DEFAULT_SETTINGS, readingZoom: 50, readingSize: 14, readingWidthMode: "fixed", readingMeasure: 48 }} {...handlers} />);
    for (const id of ["reading-zoom", "reading-size", "reading-measure"]) expect(screen.getByTestId(id).style.getPropertyValue("--range-progress")).toBe("0%");
    expect(screen.getByTestId("theme-dark")).toHaveAccessibleName("深色");
  });
  it("主题预设、缩放、字号和宽度控件都可访问", () => {
    setup();
    expect(screen.getByTestId("theme-system")).toBeInTheDocument();
    expect(screen.getByTestId("theme-light")).toBeInTheDocument();
    expect(screen.getByTestId("theme-dark")).toBeInTheDocument();
    expect(screen.getByTestId("theme-white")).toHaveAccessibleName("纯白");
    expect(screen.getByTestId("theme-warm")).toHaveAccessibleName("暖纸");
    expect(screen.getByTestId("theme-sage")).toHaveAccessibleName("苔绿");
    expect(screen.queryByTestId("theme-midnight")).toBeNull();
    expect(screen.getByTestId("theme-lavender")).toHaveAccessibleName("雾紫");
    expect(screen.getByTestId("theme-ocean")).toHaveAccessibleName("海盐");
    expect(screen.getByTestId("theme-graphite")).toHaveAccessibleName("石墨");
    expect(screen.getByTestId("reading-style-standard")).toBeInTheDocument();
    expect(screen.getByTestId("reading-style-editorial")).toHaveAccessibleName("书刊：衬线层级");
    expect(screen.getByTestId("reading-style-technical")).toHaveAccessibleName("技术：代码优先");
    expect(screen.getByTestId("reading-style-academic")).toHaveAccessibleName("学术：论文长文");
    expect(screen.queryByTestId("reading-style-minimal")).toBeNull();
    expect(screen.queryByTestId("reading-style-literary")).toBeNull();
    expect(screen.getByRole("group", { name: "文字风格" }).querySelectorAll(".reading-style-choice")).toHaveLength(4);
    expect(screen.getByTestId("reading-zoom")).toHaveAccessibleName("页面缩放");
    expect(screen.getByTestId("reading-width-auto")).toHaveAccessibleName("自适应");
    expect(screen.getByTestId("reading-width-fixed")).toHaveAccessibleName("自定义");
    expect(screen.queryByTestId("reading-width-full")).toBeNull();
    expect(screen.queryByRole("button", { name: "铺满" })).toBeNull();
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

  it("切换阅读文字风格抛出独立设置值", () => {
    const { handlers } = setup();
    fireEvent.click(screen.getByTestId("reading-style-editorial"));
    expect(handlers.onChange).toHaveBeenCalledWith({ readingStyle: "editorial" });
    fireEvent.click(screen.getByTestId("reading-style-academic"));
    expect(handlers.onChange).toHaveBeenLastCalledWith({ readingStyle: "academic" });
  });

  it("一键应用主题预设", () => {
    const { handlers } = setup();
    fireEvent.click(screen.getByTestId("theme-white"));
    expect(handlers.onChange).toHaveBeenLastCalledWith({ theme: "white" });
    fireEvent.click(screen.getByTestId("theme-warm"));
    expect(handlers.onChange).toHaveBeenLastCalledWith({ theme: "warm" });
  });

  it("缩放滑杆、按钮和恢复 100% 使用独立页面缩放值", () => {
    const { handlers } = setup({ settings: { ...DEFAULT_SETTINGS, readingZoom: 125 } });
    expect(screen.getByTestId("reading-zoom-value")).toHaveTextContent("125%");
    fireEvent.change(screen.getByTestId("reading-zoom"), { target: { value: "150" } });
    expect(handlers.onChange).toHaveBeenLastCalledWith({ readingZoom: 150 });
    fireEvent.click(screen.getByRole("button", { name: "放大页面" }));
    expect(handlers.onChange).toHaveBeenLastCalledWith({ readingZoom: 135 });
    fireEvent.click(screen.getByTestId("reset-reading-zoom"));
    expect(handlers.onChange).toHaveBeenLastCalledWith({ readingZoom: 100 });
  });

  it("自适应模式关闭自定义滑杆，缩放边界按钮禁用", () => {
    const { handlers } = setup({ settings: { ...DEFAULT_SETTINGS, readingZoom: 200, readingWidthMode: "auto" } });
    expect(screen.getByRole("button", { name: "放大页面" })).toBeDisabled();
    expect(screen.getByTestId("reading-measure")).toBeDisabled();
    expect(screen.getByTestId("reading-measure-value")).toHaveTextContent("随窗口适配");
    fireEvent.click(screen.getByTestId("reading-width-auto"));
    expect(handlers.onChange).toHaveBeenCalledWith({ readingWidthMode: "auto" });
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
    expect(screen.getByTestId("reading-measure-value")).toHaveTextContent("随窗口适配");

    fireEvent.click(screen.getByTestId("reading-width-fixed"));
    expect(handlers.onChange).toHaveBeenCalledWith({ readingWidthMode: "fixed" });
  });

  it("固定模式下显示具体字符宽度且滑杆可用", () => {
    setup({ settings: { ...DEFAULT_SETTINGS, readingWidthMode: "fixed", readingMeasure: 74 } });
    expect(screen.getByTestId("reading-measure")).toBeEnabled();
    expect(screen.getByTestId("reading-measure-value")).toHaveTextContent("74 字宽");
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
