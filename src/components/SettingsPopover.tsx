/**
 * 设置面板（R-26 主题 / R-27 排版）。
 *
 * 刻意做成轻量 popover 而不是独立设置页：这里只有三个可调项，
 * 为它们引入一个整页路由/抽屉不成比例。将来设置多了再升级成独立面板。
 */

import type { Settings, ThemeMode } from "../settings/settings";
import {
  READING_AUTO_MAX_CH,
  READING_MEASURE_RANGE,
  READING_SIZE_RANGE,
} from "../settings/settings";

export interface SettingsPopoverProps {
  settings: Settings;
  onChange(patch: Partial<Settings>): void;
  onClose(): void;
}

const THEME_OPTIONS: Array<[ThemeMode, string]> = [
  ["system", "跟随系统"],
  ["light", "亮色"],
  ["dark", "暗色"],
];

export function SettingsPopover({ settings, onChange, onClose }: SettingsPopoverProps) {
  return (
    <div className="settings-popover" role="dialog" aria-label="设置" data-testid="settings-popover">
      <div className="settings-row">
        <span className="settings-label" id="settings-theme-label">
          主题
        </span>
        <div className="segmented" role="group" aria-labelledby="settings-theme-label">
          {THEME_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`segmented-item${settings.theme === value ? " is-active" : ""}`}
              aria-pressed={settings.theme === value}
              onClick={() => onChange({ theme: value })}
              data-testid={`theme-${value}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="settings-row">
        <span className="settings-label">
          正文字号
          <output data-testid="reading-size-value">{settings.readingSize}px</output>
        </span>
        <input
          className="settings-slider"
          type="range"
          min={READING_SIZE_RANGE.min}
          max={READING_SIZE_RANGE.max}
          step={1}
          value={settings.readingSize}
          onChange={(event) => onChange({ readingSize: Number(event.target.value) })}
          aria-label="正文字号"
          data-testid="reading-size"
        />
      </div>

      <div className="settings-row">
        <span className="settings-label" id="settings-reading-width-label">
          阅读宽度
          {settings.readingWidthMode === "auto" ? (
            <output data-testid="reading-measure-value">自适应 · 最宽 {READING_AUTO_MAX_CH}ch</output>
          ) : (
            <output data-testid="reading-measure-value">{settings.readingMeasure}ch</output>
          )}
        </span>

        <div className="segmented" role="group" aria-labelledby="settings-reading-width-label">
          <button
            type="button"
            className={`segmented-item${settings.readingWidthMode === "auto" ? " is-active" : ""}`}
            aria-pressed={settings.readingWidthMode === "auto"}
            onClick={() => onChange({ readingWidthMode: "auto" })}
            data-testid="reading-width-auto"
          >
            自适应
          </button>
          <button
            type="button"
            className={`segmented-item${settings.readingWidthMode === "fixed" ? " is-active" : ""}`}
            aria-pressed={settings.readingWidthMode === "fixed"}
            onClick={() => onChange({ readingWidthMode: "fixed" })}
            data-testid="reading-width-fixed"
          >
            固定
          </button>
        </div>

        {/* 滑杆只在固定模式下有意义；自适应时禁用而不是隐藏——隐藏会让面板高度跳动 */}
        <input
          className="settings-slider"
          type="range"
          min={READING_MEASURE_RANGE.min}
          max={READING_MEASURE_RANGE.max}
          step={2}
          value={settings.readingMeasure}
          disabled={settings.readingWidthMode === "auto"}
          onChange={(event) => onChange({ readingMeasure: Number(event.target.value) })}
          aria-label="固定阅读宽度"
          data-testid="reading-measure"
        />
      </div>

      <label className="settings-row">正文行高
        <input aria-label="正文行高" type="number" min="1.2" max="2.4" step="0.1" value={settings.lineHeight}
          onChange={(e) => onChange({ lineHeight: Math.max(1.2, Math.min(2.4, Number(e.target.value))) })} />
      </label>
      <label className="settings-row">Tab 缩进
        <select aria-label="Tab 缩进" value={settings.tabSize} onChange={(e) => onChange({ tabSize: Number(e.target.value) })}>
          {[1,2,4,8].map(n => <option key={n} value={n}>{n} 空格</option>)}
        </select>
      </label>
      <div className="settings-row">
        <button type="button" className="btn" onClick={onClose} data-testid="settings-done">
          完成
        </button>
      </div>
    </div>
  );
}
