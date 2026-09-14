/**
 * 文本与行尾处理（纯函数）
 *
 * R-14 要求「保留原文件行尾风格，不擅自改动」，因此读取时把内容统一为 LF 便于编辑，
 * 写回时再按原风格还原。
 */

import type { Eol } from "./types";

/** 判定行尾风格：以第一个换行为准；没有任何换行时按 LF 处理 */
export function detectEol(text: string): Eol {
  const index = text.indexOf("\n");
  if (index > 0 && text.charCodeAt(index - 1) === 13) return "crlf";
  return "lf";
}

/** 统一为 LF */
export function toLf(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** 按指定风格还原行尾 */
export function applyEol(text: string, eol: Eol): string {
  const lf = toLf(text);
  return eol === "crlf" ? lf.replace(/\n/g, "\r\n") : lf;
}

/** 行数（与常见编辑器口径一致：空文本算 0 行） */
export function countLines(text: string): number {
  if (text === "") return 0;
  return toLf(text).split("\n").length;
}
