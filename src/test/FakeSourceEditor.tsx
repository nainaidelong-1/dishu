/**
 * 单元测试用的编辑器替身。
 *
 * 为什么需要它：jsdom 没有 ResizeObserver，CodeMirror 6 起不来；而 EditorPane / App 层的
 * 测试要验证的是**视图模式、脏标记、冲突处理、保存流程、工具栏命令**这些上层逻辑，
 * 不是编辑器内核。
 *
 * 关键约束：props 接口与真实现（`src/components/SourceEditor.tsx`）**完全相同**，
 * 且命令走同一份 `specForCommand`——因此上层测试 `vi.mock` 之后一行都不用改，
 * 也保证"上层逻辑不依赖编辑器内核"这条架构约定是真的（NFR-09）。
 *
 * 命令应用是"能自洽的最小实现"：把事务规格按偏移量套到字符串上。
 * 真内核的行为由 `SourceEditor.test.tsx` 与端到端覆盖。
 */

import { EditorState } from "@codemirror/state";
import { forwardRef, useImperativeHandle, useRef, type ChangeEvent } from "react";

import type { SourceEditorHandle, SourceEditorProps } from "../components/SourceEditor";
import { specForCommand, type EditorCommand, type EditSpec } from "../editor/commands";
import { caretPosition } from "../workspace/caret";

/** 把事务规格套到字符串上（替身专用；不支持重叠改动这种只有真内核才有的边界） */
export function applySpecToText(text: string, spec: EditSpec): string {
  const changes = Array.isArray(spec.changes) ? [...spec.changes] : [spec.changes];
  // 从后往前应用，前面的偏移量才不会被后面的改动挪位
  changes.sort((a, b) => b.from - a.from);
  let next = text;
  for (const change of changes) {
    next = next.slice(0, change.from) + change.insert + next.slice(change.to);
  }
  return next;
}

export const SourceEditor = forwardRef<SourceEditorHandle, SourceEditorProps>(
  function FakeSourceEditor({ value, path, onChange, onCaretChange }, ref) {
    const areaRef = useRef<HTMLTextAreaElement>(null);
    // 真实现用 path 识别"换文件"；替身不需要，但保留参数以维持接口一致
    void path;

    const report = (): void => {
      const element = areaRef.current;
      if (element) onCaretChange(caretPosition(value, element.selectionStart ?? 0));
    };

    const handleChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
      onChange(event.target.value);
      onCaretChange(caretPosition(event.target.value, event.target.selectionStart ?? 0));
    };

    useImperativeHandle(
      ref,
      () => ({
        runCommand: (command: EditorCommand): boolean => {
          const element = areaRef.current;
          const anchor = element?.selectionStart ?? value.length;
          const state = EditorState.create({ doc: value, selection: { anchor } });
          const spec = specForCommand(state, command);
          if (spec === null) return false;
          onChange(applySpecToText(value, spec));
          return true;
        },
        focus: () => areaRef.current?.focus(),
      }),
      [value, onChange],
    );

    return (
      <textarea
        ref={areaRef}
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
  },
);
