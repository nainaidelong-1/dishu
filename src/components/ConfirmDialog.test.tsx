/**
 * 应用内确认框测试（R-06 / R-11）。
 *
 * 这一层存在的理由很具体：原生 `ask()` 在真实环境里**会在无人点击时返回 true**，
 * 破坏性操作因此可能被静默放行。换成应用内模态后，"必须点一下才继续"这件事
 * 变成可测的断言——下面每条都在盯着它。
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog, useConfirmPrompt, type ConfirmPrompt } from "./ConfirmDialog";

describe("ConfirmDialog 组件", () => {
  function setup(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
    const handlers = { onConfirm: vi.fn(), onCancel: vi.fn() };
    render(
      <ConfirmDialog
        title="确认删除"
        message="「a.md」会被移到系统回收站，可以再找回来。"
        confirmLabel="移到回收站"
        {...handlers}
        {...overrides}
      />,
    );
    return handlers;
  }

  it("展示标题、说明与两个按钮，确认按钮文案说清后果", () => {
    setup();
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("确认删除");
    expect(screen.getByText(/会被移到系统回收站/)).toBeInTheDocument();
    expect(screen.getByTestId("confirm-ok")).toHaveTextContent("移到回收站");
    expect(screen.getByTestId("confirm-cancel")).toHaveTextContent("取消");
  });

  it("点确认 / 取消分别回调", () => {
    const { onConfirm, onCancel } = setup();

    fireEvent.click(screen.getByTestId("confirm-ok"));
    expect(onConfirm).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByTestId("confirm-cancel"));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("点背景等于取消（取消永远是安全的一边）", () => {
    const { onCancel, onConfirm } = setup();
    fireEvent.click(screen.getByTestId("confirm-dialog"));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Esc 取消，且默认焦点在确认按钮上", () => {
    const { onCancel } = setup();
    expect(screen.getByTestId("confirm-ok")).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("useConfirmPrompt", () => {
  /**
   * hook 返回的 `node` 必须真的被渲染出来，portal 才会存在——
   * 所以这里用一个薄壳组件承载，而不是裸用 renderHook。
   */
  function renderPrompt() {
    const api: { current: ConfirmPrompt | null } = { current: null };
    function Harness() {
      const prompt = useConfirmPrompt();
      api.current = prompt;
      return <>{prompt.node}</>;
    }
    render(<Harness />);
    return api as { current: ConfirmPrompt };
  }

  it("ask() 返回的 Promise 只有点了按钮才会结算", async () => {
    const api = renderPrompt();

    let settled: boolean | null = null;
    void api.current
      .ask({ title: "确认删除", message: "删除 a.md？", confirmLabel: "移到回收站" })
      .then((value) => {
        settled = value;
      });

    // 等一拍：没人点击时绝不能自行结算（这正是原生 ask() 犯过的错）
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(settled, "无人点击就不该有结果").toBeNull();
    expect(screen.getByTestId("confirm-dialog")).toBeInTheDocument();
  });

  it("点确认结算为 true，点取消结算为 false", async () => {
    const api = renderPrompt();

    let answer: boolean | null = null;
    void api.current
      .ask({ title: "确认删除", message: "删除 a.md？", confirmLabel: "移到回收站" })
      .then((value) => {
        answer = value;
      });

    await waitFor(() => expect(screen.getByTestId("confirm-dialog")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("confirm-ok"));
    await waitFor(() => expect(answer).toBe(true));

    // 确认框随之收起
    await waitFor(() => expect(screen.queryByTestId("confirm-dialog")).toBeNull());

    // 再来一次，这次取消
    void api.current
      .ask({ title: "确认删除", message: "删除 b.md？", confirmLabel: "移到回收站" })
      .then((value) => {
        answer = value;
      });
    await waitFor(() => expect(screen.getByTestId("confirm-dialog")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("confirm-cancel"));
    await waitFor(() => expect(answer).toBe(false));
  });
});
