/**
 * 光标位置计算（纯函数）。
 *
 * 刻意接受**原始文本 + 偏移量**，而不是 textarea 元素——
 * 这样它可以在没有 DOM 的单元测试里直接验证，将来换成 CodeMirror 也能复用同一套逻辑。
 */

export interface CaretPosition {
  /** 从 1 开始 */
  line: number;
  /** 从 1 开始 */
  column: number;
}

export function caretPosition(text: string, offset: number): CaretPosition {
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, safeOffset);
  const lastBreak = before.lastIndexOf("\n");
  return {
    line: before.split("\n").length,
    column: safeOffset - lastBreak,
  };
}

/** 字数：按空白切分的词数，中日韩字符单独计数（中英混排时更接近直觉） */
export function countWords(text: string): number {
  if (text.trim() === "") return 0;
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g)?.length ?? 0;
  const words = text
    .replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, " ")
    .split(/\s+/)
    .filter((part) => part !== "").length;
  return cjk + words;
}
