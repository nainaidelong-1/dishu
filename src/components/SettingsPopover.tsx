/**
 * 设置面板（R-26 主题 / R-27 排版）。
 *
 * 受控设置草稿按分类展示，保存由应用层处理；小窗口中可滚动。
 */

import type { CSSProperties, ReactNode } from "react";
import type { ReadingStyle, Settings, ThemeMode } from "../settings/settings";
import { Icon } from "./Icon";
import {
  READING_MEASURE_RANGE,
  READING_SIZE_RANGE,
  READING_ZOOM_RANGE,
} from "../settings/settings";

export interface SettingsPopoverProps {
  settings: Settings;
  onChange(patch: Partial<Settings>): void;
  onClose(): void;
  integration?: ReactNode;
  section?: "all" | "appearance" | "reading" | "editor";
  onSectionChange?(section: "appearance" | "reading" | "editor"): void;
  onSave?(): void;
  dirty?: boolean;
}

const THEME_OPTIONS: Array<[ThemeMode, string]> = [
  ["system", "跟随系统"],
  ["white", "纯白"],
  ["light", "蓝白"],
  ["warm", "暖纸"],
  ["dark", "深色"],
  ["sage", "苔绿"],
  ["lavender", "雾紫"],
  ["ocean", "海盐"],
  ["graphite", "石墨"],
];

const READING_STYLE_OPTIONS: Array<[ReadingStyle, string, string]> = [
  ["standard", "标准", "舒适通用"],
  ["editorial", "书刊", "衬线层级"],
  ["technical", "技术", "代码优先"],
  ["academic", "学术", "论文长文"],
];

function sliderStyle(value: number, range: { min: number; max: number }): CSSProperties {
  return { "--range-progress": `${(value - range.min) / (range.max - range.min) * 100}%` } as CSSProperties;
}

export function SettingsPopover({ settings, onChange, onClose, integration, section = "all", onSectionChange, onSave, dirty = false }: SettingsPopoverProps) {
  return (
    <div className="settings-popover" role="dialog" aria-label="设置" data-testid="settings-popover"
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
      <div className="settings-heading">
        <span className="settings-title-icon" aria-hidden="true"><Icon name="settings" size={20} /></span>
        <div><strong>{section === "reading" ? "阅读排版" : section === "editor" ? "编辑与系统" : "主题与文字风格"}</strong><p>{onSave ? "修改后保存生效" : "让阅读空间更适合你"}</p></div>
        <button type="button" className="btn btn-ghost" aria-label="关闭设置" onClick={onClose}><Icon name="close" /></button>
      </div>
      {onSectionChange ? <nav className="settings-category-tabs" aria-label="设置分类">
        {([ ["appearance", "外观"], ["reading", "排版"], ["editor", "编辑与系统"] ] as const).map(([value, label]) => <button key={value} type="button" className="btn" aria-pressed={section === value} onClick={() => onSectionChange(value)} data-testid={`settings-category-${value}`}>{label}</button>)}
      </nav> : null}
      <section className="settings-section" aria-label="界面风格" hidden={section !== "all" && section !== "appearance"}>
      <div className="settings-row">
        <span className="settings-label" id="settings-theme-label">
          主题
        </span>
        <div className="theme-choices" role="group" aria-labelledby="settings-theme-label">
          {THEME_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`theme-choice${settings.theme === value ? " is-active" : ""}`}
              aria-pressed={settings.theme === value}
              onClick={() => onChange({ theme: value })}
              data-testid={`theme-${value}`}
            >
              <span className={`theme-swatch theme-swatch--${value}`} aria-hidden="true"><span><i /><i /><i /></span></span>
              <span className="theme-choice-label">{label}<Icon name="check" size={13} /></span>
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <span className="settings-label" id="settings-reading-style-label">文字风格</span>
        <div className="reading-style-choices" role="group" aria-labelledby="settings-reading-style-label">
          {READING_STYLE_OPTIONS.map(([value, label, description]) => (
            <button
              key={value}
              type="button"
              className={`reading-style-choice reading-style-choice--${value}${settings.readingStyle === value ? " is-active" : ""}`}
              aria-label={`${label}：${description}`}
              aria-pressed={settings.readingStyle === value}
              onClick={() => onChange({ readingStyle: value })}
              data-testid={`reading-style-${value}`}
            >
              <span className={`reading-style-sample reading-style-sample--${value}`} aria-hidden="true">
                <b>Aa</b><i /><i /><i />
              </span>
              <span className="reading-style-choice-label">{label}</span>
              <small>{description}</small>
            </button>
          ))}
        </div>
      </div>
      </section>
      <section className="settings-section" aria-label="阅读排版" hidden={section !== "all" && section !== "reading"}>
      <div className="settings-section-title"><Icon name="book" size={15} />阅读排版</div>
      <div className="settings-row">
        <span className="settings-label">
          页面缩放
          <output data-testid="reading-zoom-value">{settings.readingZoom}%</output>
        </span>
        <div className="settings-zoom-controls">
          <button type="button" className="btn" aria-label="缩小页面" disabled={settings.readingZoom <= READING_ZOOM_RANGE.min}
            onClick={() => onChange({ readingZoom: Math.max(READING_ZOOM_RANGE.min, settings.readingZoom - 10) })}>−</button>
          <input className="settings-slider" type="range" min={READING_ZOOM_RANGE.min} max={READING_ZOOM_RANGE.max} step={5}
            style={sliderStyle(settings.readingZoom, READING_ZOOM_RANGE)}
            value={settings.readingZoom} onChange={(event) => onChange({ readingZoom: Number(event.target.value) })}
            aria-label="页面缩放" data-testid="reading-zoom" />
          <button type="button" className="btn" aria-label="放大页面" disabled={settings.readingZoom >= READING_ZOOM_RANGE.max}
            onClick={() => onChange({ readingZoom: Math.min(READING_ZOOM_RANGE.max, settings.readingZoom + 10) })}>+</button>
          <button type="button" className="btn" aria-label="恢复页面缩放为 100%" data-testid="reset-reading-zoom"
            onClick={() => onChange({ readingZoom: 100 })}>100%</button>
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
          style={sliderStyle(settings.readingSize, READING_SIZE_RANGE)}
          onChange={(event) => onChange({ readingSize: Number(event.target.value) })}
          aria-label="正文字号"
          data-testid="reading-size"
        />
      </div>

      <div className="settings-row">
        <span className="settings-label" id="settings-reading-width-label">
          页面宽度
          {settings.readingWidthMode === "auto" ? (
            <output data-testid="reading-measure-value">随窗口适配</output>
          ) : (
            <output data-testid="reading-measure-value">{settings.readingMeasure} 字宽</output>
          )}
        </span>

        <div className="segmented" role="group" aria-labelledby="settings-reading-width-label">
          <button
            type="button"
            className={`segmented-item${settings.readingWidthMode === "auto" ? " is-active" : ""}`}
            aria-pressed={settings.readingWidthMode === "auto"}
            onClick={() => onChange({ readingWidthMode: "auto" })}
            title="随窗口调整页面宽度；宽屏中保留两侧留白，避免每行文字过长"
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
            自定义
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
          style={sliderStyle(settings.readingMeasure, READING_MEASURE_RANGE)}
          disabled={settings.readingWidthMode !== "fixed"}
          onChange={(event) => onChange({ readingMeasure: Number(event.target.value) })}
          aria-label="自定义页面宽度"
          data-testid="reading-measure"
        />
      </div>
      </section>
      <section className="settings-section settings-editor-section" aria-label="编辑偏好" hidden={section !== "all" && section !== "editor"}>
      <div className="settings-section-title"><Icon name="code" size={15} />编辑偏好</div>
      <div className="settings-pair">
      <label className="settings-row">正文行高
        <input aria-label="正文行高" type="number" min="1.2" max="2.4" step="0.1" value={settings.lineHeight}
          onChange={(e) => onChange({ lineHeight: Math.max(1.2, Math.min(2.4, Number(e.target.value))) })} />
      </label>
      <label className="settings-row">Tab 缩进
        <select aria-label="Tab 缩进" value={settings.tabSize} onChange={(e) => onChange({ tabSize: Number(e.target.value) })}>
          {[1,2,4,8].map(n => <option key={n} value={n}>{n} 空格</option>)}
        </select>
      </label>
      </div>
      </section>
      <div className="settings-footer">
        <span><Icon name={dirty ? "edit" : "check"} size={12} />{onSave ? dirty ? "有未保存修改" : "设置已保存" : "更改自动保存"}</span>
        {onSave ? <button type="button" className="btn" disabled={!dirty} onClick={onSave} data-testid="settings-save">保存设置</button> : null}
        <button type="button" className="btn btn-primary" onClick={onClose} data-testid="settings-done">
          {onSave ? "关闭" : "完成"}<Icon name="check" size={14} />
        </button>
      </div>
      {section === "all" || section === "editor" ? integration : null}
    </div>
  );
}
