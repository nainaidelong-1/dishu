/**
 * 单元测试用的编辑器替身。
 *
 * 为什么需要它：jsdom 没有 ResizeObserver，CodeMirror 6 起不来；而 EditorPane / App 层的
 * 测试要验证的是**视图模式、脏标记、冲突处理、保存流程**这些上层逻辑，不是编辑器内核。
 *
 * 关键约束：props 接口与真实现（`src/components/SourceEditor.tsx`）**完全相同**，
 * 行为对齐旧的 `<textarea>` 实现——因此上层测试 `vi.mock` 之后一行都不用改，
 * 也保证"上层逻辑不依赖编辑器内核"这条架构约定是真的（NFR-09）。
 *
 * 真编辑器的行为由端到端测试（真实浏览器）与 `SourceEditor.test.tsx` 覆盖。
 */

import { useRef, type ChangeEvent } from "react";

import type { SourceEditorProps } from "../components/SourceEditor";
import { caretPosition } from "../workspace/caret";

export function SourceEditor({ value, path, onChange, onCaretChange }: SourceEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // 真实现用 path 识别"换文件"；替身不需要，但保留参数以维持接口一致
  void path;

  const report = (): void => {
    const element = ref.current;
    if (element) onCaretChange(caretPosition(value, element.selectionStart ?? 0));
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    onChange(event.target.value);
    onCaretChange(caretPosition(event.target.value, event.target.selectionStart ?? 0));
  };

  return (
    <textarea
      ref={ref}
      data-testid="editor"
      aria-label="文档源码"
      spellCheck={false}
      value={value}
      onChange={handleChange}
      onSelect={report}
      onKeyUp={report}
      onClick={report}
    />
  );
}
