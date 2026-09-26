/**
 * 大纲（R-22）：当前文档的标题列表，点击滚动到对应位置。
 *
 * 数据来自预览渲染后的真实 DOM（见 PreviewPane 的 onHeadings），
 * 因此 id 天然与页面一致，不存在"自己算 slug 算岔了"的问题。
 * 层级缩进按"相对最小层级"计算——文档从 h2 开始写时不会平白空出一截。
 */

export interface HeadingInfo {
  id: string;
  text: string;
  level: number;
}

export interface OutlineProps {
  activeId?: string;
  headings: HeadingInfo[];
  onSelect(id: string): void;
}

export function Outline({ headings, onSelect, activeId }: OutlineProps) {
  if (headings.length === 0) {
    return <p className="outline-empty">本文档没有标题</p>;
  }

  const minLevel = Math.min(...headings.map((heading) => heading.level));

  return (
    <ul className="outline" aria-label="大纲">
      {headings.map((heading, index) => (
        <li key={`${heading.id}-${index}`}>
          <button
            type="button"
            className="outline-item"
            aria-current={heading.id === activeId ? "location" : undefined}
            style={{ paddingLeft: `${(heading.level - minLevel) * 12 + 8}px` }}
            onClick={() => onSelect(heading.id)}
            title={heading.text}
            data-testid={`outline-item-${index}`}
          >
            <span className="outline-text">{heading.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
