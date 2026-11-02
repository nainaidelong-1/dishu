/**
 * 设置读写测试（R-02 / R-26 / R-27 的持久化部分）。
 *
 * 重点不是"能存能取"，而是**读取必须经得起脏数据**：
 * localStorage 里的内容可能来自旧版本、被手改、或被清了一半，
 * 直接信任是常见的事故来源。这里逐字段校验、非法回落默认值。
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_SETTINGS,
  READING_MEASURE_RANGE,
  OUTLINE_HEIGHT_RANGE,
  READING_SIZE_RANGE,
  READING_ZOOM_RANGE,
  SIDEBAR_WIDTH_RANGE,
  SPLIT_RATIO_RANGE,
  loadSettings,
  parseSettings,
  saveSettings,
} from "./settings";

describe("parseSettings", () => {
  it("合法数据原样通过", () => {
    const settings = parseSettings({
      theme: "dark",
      readingSize: 18,
      readingWidthMode: "fixed",
      readingMeasure: 80,
      splitRatio: 0.6,
      sidebarWidth: 320,
      outlineHeight: 240,
      workspaceRoots: ["D:\\docs", "D:\\notes"],
    });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "dark",
      readingSize: 18,
      readingWidthMode: "fixed",
      readingMeasure: 80,
      splitRatio: 0.6,
      sidebarWidth: 320,
      outlineHeight: 240,
      workspaceRoots: ["D:\\docs", "D:\\notes"],
    });
  });

  it("页面宽度支持自适应和自定义，旧的铺满设置转为自适应", () => {
    expect(parseSettings({ readingWidthMode: "fixed" }).readingWidthMode).toBe("fixed");
    expect(parseSettings({ readingWidthMode: "full", readingMeasure: 80, readingZoom: 125 })).toMatchObject({ readingWidthMode: "auto", readingMeasure: 80, readingZoom: 125 });
    expect(parseSettings({ readingWidthMode: "自适应" }).readingWidthMode).toBe("auto");
    expect(parseSettings({ readingWidthMode: 1 }).readingWidthMode).toBe("auto");
    // 旧版本存的数据里没有这个字段 → 用默认值，不能算非法
    expect(parseSettings({ readingSize: 16 }).readingWidthMode).toBe(
      DEFAULT_SETTINGS.readingWidthMode,
    );
  });

  it("未知主题回落跟随系统", () => {
    expect(parseSettings({ theme: "高对比度" }).theme).toBe("system");
    expect(parseSettings({ theme: 123 }).theme).toBe("system");
    expect(parseSettings({}).theme).toBe("system");
  });

  it("侧栏默认收起，文件目录与大纲使用互斥面板并迁移旧设置", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ sidebarVisible: false, sidebarPanel: "files" });
    expect(parseSettings({ sidebarVisible: true, sidebarPanel: "outline" })).toMatchObject({ sidebarVisible: true, sidebarPanel: "outline" });
    expect(parseSettings({ sidebarVisible: "true", sidebarPanel: "bookmarks" })).toMatchObject({ sidebarVisible: false, sidebarPanel: "files" });
    expect(parseSettings({ showTree: false, showOutline: true })).toMatchObject({ sidebarVisible: false, sidebarPanel: "outline" });
    expect(parseSettings({ showTree: true, showOutline: true })).toMatchObject({ sidebarVisible: false, sidebarPanel: "files" });
  });

  it("主题预设与旧的亮暗主题都能保存读取", () => {
    for (const theme of ["white", "warm", "light", "dark", "sage", "lavender", "ocean", "graphite", "system"] as const) {
      expect(parseSettings({ theme }).theme).toBe(theme);
    }
    expect(parseSettings({ theme: "midnight" }).theme).toBe("graphite");
  });

  it("文字风格独立持久化，非法值回落到标准风格", () => {
    expect(parseSettings({ readingStyle: "editorial" }).readingStyle).toBe("editorial");
    expect(parseSettings({ readingStyle: "technical" }).readingStyle).toBe("technical");
    expect(parseSettings({ readingStyle: "academic" }).readingStyle).toBe("academic");
    expect(parseSettings({ readingStyle: "minimal" }).readingStyle).toBe("standard");
    expect(parseSettings({ readingStyle: "literary" }).readingStyle).toBe("standard");
    expect(parseSettings({ readingStyle: "unknown" }).readingStyle).toBe("standard");
  });

  it("页面缩放校验脏数据，旧设置默认为 100%", () => {
    expect(parseSettings({ readingZoom: 125 }).readingZoom).toBe(125);
    expect(parseSettings({ readingZoom: 999 }).readingZoom).toBe(READING_ZOOM_RANGE.max);
    expect(parseSettings({ readingZoom: 1 }).readingZoom).toBe(READING_ZOOM_RANGE.min);
    for (const readingZoom of [null, "", "abc", undefined]) {
      expect(parseSettings({ readingZoom }).readingZoom).toBe(100);
    }
    expect(parseSettings({ theme: "light", readingMeasure: 74 })).toMatchObject({ theme: "light", readingZoom: 100, readingMeasure: 74 });
  });

  it("字号越界被夹回范围内，而不是照单全收", () => {
    expect(parseSettings({ readingSize: 999 }).readingSize).toBe(READING_SIZE_RANGE.max);
    expect(parseSettings({ readingSize: 1 }).readingSize).toBe(READING_SIZE_RANGE.min);
    expect(parseSettings({ readingSize: 17.7 }).readingSize).toBe(18);
    expect(parseSettings({ readingSize: "abc" }).readingSize).toBe(DEFAULT_SETTINGS.readingSize);
  });

  it("阅读宽度越界被夹回范围内", () => {
    expect(parseSettings({ readingMeasure: 200 }).readingMeasure).toBe(READING_MEASURE_RANGE.max);
    expect(parseSettings({ readingMeasure: 10 }).readingMeasure).toBe(READING_MEASURE_RANGE.min);
    expect(parseSettings({ readingMeasure: null }).readingMeasure).toBe(
      DEFAULT_SETTINGS.readingMeasure,
    );
  });

  it("分栏比例越界被夹回范围，非法值回落均分（R-36）", () => {
    expect(parseSettings({ splitRatio: 0.3 }).splitRatio).toBe(0.3);
    expect(parseSettings({ splitRatio: 0 }).splitRatio).toBe(SPLIT_RATIO_RANGE.min);
    expect(parseSettings({ splitRatio: 5 }).splitRatio).toBe(SPLIT_RATIO_RANGE.max);
    expect(parseSettings({ splitRatio: "abc" }).splitRatio).toBe(DEFAULT_SETTINGS.splitRatio);
    expect(parseSettings({}).splitRatio).toBe(DEFAULT_SETTINGS.splitRatio);
  });

  it("面板尺寸越界被夹回范围，缺失时用默认值（R-39）", () => {
    expect(parseSettings({ sidebarWidth: 300, outlineHeight: 260 })).toMatchObject({
      sidebarWidth: 300,
      outlineHeight: 260,
    });
    expect(parseSettings({ sidebarWidth: 10 }).sidebarWidth).toBe(SIDEBAR_WIDTH_RANGE.min);
    expect(parseSettings({ sidebarWidth: 9999 }).sidebarWidth).toBe(SIDEBAR_WIDTH_RANGE.max);
    expect(parseSettings({ outlineHeight: 1 }).outlineHeight).toBe(OUTLINE_HEIGHT_RANGE.min);
    expect(parseSettings({ outlineHeight: 9999 }).outlineHeight).toBe(OUTLINE_HEIGHT_RANGE.max);
    // 旧数据没有这两个字段 → 回落默认值，不算非法
    expect(parseSettings({}).sidebarWidth).toBe(DEFAULT_SETTINGS.sidebarWidth);
    expect(parseSettings({}).outlineHeight).toBe(DEFAULT_SETTINGS.outlineHeight);
    expect(parseSettings({ sidebarWidth: "abc" }).sidebarWidth).toBe(DEFAULT_SETTINGS.sidebarWidth);
    expect(parseSettings({ sidebarWidth: null, outlineHeight: "" })).toMatchObject({
      sidebarWidth: DEFAULT_SETTINGS.sidebarWidth,
      outlineHeight: DEFAULT_SETTINGS.outlineHeight,
    });
    expect(parseSettings({ sidebarWidth: 300.4, outlineHeight: 240.6 })).toMatchObject({
      sidebarWidth: 300,
      outlineHeight: 241,
    });
  });

  it("工作区根列表过滤非法项、去重，并迁移旧的单根设置", () => {
    expect(parseSettings({ workspaceRoots: ["D:\\docs", "", 42, "D:\\docs", "D:\\notes"] }).workspaceRoots)
      .toEqual(["D:\\docs", "D:\\notes"]);
    expect(parseSettings({ lastWorkspaceRoot: "D:\\docs" }).workspaceRoots).toEqual(["D:\\docs"]);
    expect(parseSettings({ workspaceRoots: [""] }).workspaceRoots).toEqual([]);
    expect(parseSettings({}).workspaceRoots).toEqual([]);
  });

  it("null / 非对象输入返回默认值", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("垃圾数据")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("loadSettings / saveSettings", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("存取一致", () => {
    saveSettings({ ...DEFAULT_SETTINGS, theme: "dark", readingSize: 19 });
    expect(loadSettings().theme).toBe("dark");
    expect(loadSettings().readingSize).toBe(19);
  });

  it("没有存储时返回默认值", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("存储内容损坏时回落默认值，而不是抛错阻塞启动", () => {
    window.localStorage.setItem("mdreader.settings.v1", "{这不是JSON");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("写入失败（如隐私模式）静默放弃，不抛错", () => {
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
  });
});
