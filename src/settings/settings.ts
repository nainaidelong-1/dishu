/**
 * 设置（R-02 上次工作区 / R-26 主题 / R-27 排版）。
 *
 * 存储选 localStorage：WebView2 的 localStorage 按 WebView2 用户数据目录持久化，
 * 浏览器预览形态下也按源持久化——两种形态的行为一致，且不需要新增原生能力。
 * 真正的"设置文件"（可导出、可同步）属后续需求，届时只需替换本模块的读写两处。
 *
 * **读取必须做校验**：localStorage 里的东西可能来自旧版本、被手改、或被清了一半，
 * 直接 `JSON.parse` 后信任是常见的事故来源。这里逐字段校验，非法就回落默认值。
 */

export type ThemeMode = "system" | "light" | "dark" | "white" | "warm" | "sage" | "lavender" | "ocean" | "graphite";
export type ReadingStyle = "standard" | "editorial" | "technical" | "academic";
export type SidebarPanel = "files" | "outline";

/** 阅读宽度模式（R-27）：自适应跟随预览区宽度，或固定字符宽度 */
export type ReadingWidthMode = "auto" | "fixed";

export interface Settings {
  /** 跟随系统和内置配色预设 */
  theme: ThemeMode;
  /** Markdown 正文的文字与结构风格；独立于颜色主题 */
  readingStyle: ReadingStyle;
  tabSize: number;
  lineHeight: number;
  verticalSplit: boolean;
  /** 左侧工作区侧栏是否展开；新安装与旧版设置迁移后默认收起 */
  sidebarVisible: boolean;
  /** 侧栏一次只显示一个内容面板 */
  sidebarPanel: SidebarPanel;
  treeSort: "name" | "modified";
  /** 预览正文字号，px（R-27） */
  readingSize: number;
  /** 页面缩放百分比；只作用于文档页面，保留界面控件大小 */
  readingZoom: number;
  /** 阅读宽度：自适应 / 固定（R-27） */
  readingWidthMode: ReadingWidthMode;
  /** 固定模式下的阅读宽度，ch（R-27） */
  readingMeasure: number;
  /** 分屏比例：源码侧占比（R-36），0.15–0.85 */
  splitRatio: number;
  /** 工作区侧栏宽度，px（R-39） */
  sidebarWidth: number;
  /** 大纲面板高度，px（R-39） */
  outlineHeight: number;
  /** 已加载的工作区根目录（R-02），按打开顺序保存 */
  workspaceRoots: string[];
}

export const SETTINGS_KEY = "mdreader.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  readingStyle: "standard",
  tabSize: 2,
  lineHeight: 1.8,
  verticalSplit: false,
  sidebarVisible: false,
  sidebarPanel: "files",
  treeSort: "name",
  readingSize: 16,
  readingZoom: 100,
  // 默认自适应：文档窗口大小差异很大，固定字符宽度在窄分栏里会挤、在宽屏里又浪费
  readingWidthMode: "auto",
  readingMeasure: 68,
  splitRatio: 0.5,
  sidebarWidth: 272,
  outlineHeight: 200,
  workspaceRoots: [],
};

/** R-27 的可调范围；滑杆与校验共用这一份 */
export const READING_SIZE_RANGE = { min: 14, max: 20 } as const;
export const READING_MEASURE_RANGE = { min: 48, max: 160 } as const;
export const READING_ZOOM_RANGE = { min: 50, max: 200 } as const;

/**
 * 自适应模式下的软上限（ch）。
 * 宽屏单栏使用更宽的页面，避免把大半窗口留给空白；
 * 用户可以切到自定义宽度调整页面。
 */
export const READING_AUTO_MAX_CH = 160;

/** R-36 的分栏比例范围；分隔条与校验共用这一份 */
export const SPLIT_RATIO_RANGE = { min: 0.15, max: 0.85 } as const;

/** R-39 的面板尺寸范围（px） */
export const SIDEBAR_WIDTH_RANGE = { min: 180, max: 480 } as const;
export const OUTLINE_HEIGHT_RANGE = { min: 120, max: 420 } as const;

const THEME_MODES: ThemeMode[] = ["system", "light", "dark", "white", "warm", "sage", "lavender", "ocean", "graphite"];
const READING_STYLES: ReadingStyle[] = ["standard", "editorial", "technical", "academic"];
const SIDEBAR_PANELS: SidebarPanel[] = ["files", "outline"];
// The retired "full" value falls back to auto when loading older preferences.
const READING_WIDTH_MODES: ReadingWidthMode[] = ["auto", "fixed"];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toInt(value: unknown): number | null {
  // null/undefined/"" 都会被 Number() 转成 0，必须显式排除，
  // 否则"没存过"会被当成"存了 0"，再被夹到范围下限
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : null;
}

/** 把任意来源的数据修整成合法的 Settings；不抛错，非法字段逐个回落默认值 */
export function parseSettings(raw: unknown): Settings {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};

  // The retired midnight-blue palette migrates to the neutral graphite preset.
  const rawTheme = source.theme === "midnight" ? "graphite" : source.theme;
  const theme = THEME_MODES.includes(rawTheme as ThemeMode)
    ? (rawTheme as ThemeMode)
    : DEFAULT_SETTINGS.theme;
  const readingStyle = READING_STYLES.includes(source.readingStyle as ReadingStyle)
    ? (source.readingStyle as ReadingStyle)
    : DEFAULT_SETTINGS.readingStyle;

  const size = toInt(source.readingSize);
  const zoom = toInt(source.readingZoom);
  const measure = toInt(source.readingMeasure);

  return {
    theme,
    readingStyle,
    tabSize: clamp(toInt(source.tabSize) ?? 2, 1, 8),
    lineHeight: typeof source.lineHeight === "number" && Number.isFinite(source.lineHeight) ? clamp(source.lineHeight, 1.2, 2.4) : 1.8,
    verticalSplit: source.verticalSplit === true,
    sidebarVisible: source.sidebarVisible === true,
    sidebarPanel: SIDEBAR_PANELS.includes(source.sidebarPanel as SidebarPanel)
      ? (source.sidebarPanel as SidebarPanel)
      : source.showTree === false && source.showOutline !== false ? "outline" : "files",
    treeSort: source.treeSort === "modified" ? "modified" : "name",
    readingSize:
      size === null
        ? DEFAULT_SETTINGS.readingSize
        : clamp(size, READING_SIZE_RANGE.min, READING_SIZE_RANGE.max),
    readingZoom:
      zoom === null
        ? DEFAULT_SETTINGS.readingZoom
        : clamp(zoom, READING_ZOOM_RANGE.min, READING_ZOOM_RANGE.max),
    readingWidthMode: READING_WIDTH_MODES.includes(source.readingWidthMode as ReadingWidthMode)
      ? (source.readingWidthMode as ReadingWidthMode)
      : DEFAULT_SETTINGS.readingWidthMode,
    readingMeasure:
      measure === null
        ? DEFAULT_SETTINGS.readingMeasure
        : clamp(measure, READING_MEASURE_RANGE.min, READING_MEASURE_RANGE.max),
    splitRatio: (() => {
      const raw = typeof source.splitRatio === "number" ? source.splitRatio : Number(source.splitRatio);
      if (!Number.isFinite(raw)) return DEFAULT_SETTINGS.splitRatio;
      return clamp(raw, SPLIT_RATIO_RANGE.min, SPLIT_RATIO_RANGE.max);
    })(),
    sidebarWidth: (() => {
      const raw = toInt(source.sidebarWidth);
      if (raw === null) return DEFAULT_SETTINGS.sidebarWidth;
      return clamp(raw, SIDEBAR_WIDTH_RANGE.min, SIDEBAR_WIDTH_RANGE.max);
    })(),
    outlineHeight: (() => {
      const raw = toInt(source.outlineHeight);
      if (raw === null) return DEFAULT_SETTINGS.outlineHeight;
      return clamp(raw, OUTLINE_HEIGHT_RANGE.min, OUTLINE_HEIGHT_RANGE.max);
    })(),
    workspaceRoots: (() => {
      const candidates = Array.isArray(source.workspaceRoots)
        ? source.workspaceRoots
        : typeof source.lastWorkspaceRoot === "string"
          ? [source.lastWorkspaceRoot]
          : [];
      return [...new Set(candidates.filter((root): root is string => typeof root === "string" && root !== ""))];
    })(),
  };
}

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw === null) return { ...DEFAULT_SETTINGS };
    return parseSettings(JSON.parse(raw));
  } catch {
    // 读不到 / 解析失败都不该阻塞启动
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 隐私模式或存储被禁用时静默放弃：本次会话内设置仍然生效
  }
}
