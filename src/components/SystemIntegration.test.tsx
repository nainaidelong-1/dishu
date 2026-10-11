import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { SystemIntegration } from "./SystemIntegration";
const status = { supported: true, registered: false, executable: "C:/mdreader.exe", registeredExecutable: null };
beforeEach(() => { invoke.mockReset(); });

describe("SystemIntegration", () => {
  it("does not register on render and gives success feedback after explicit click", async () => {
    const onNotice = vi.fn();
    invoke.mockImplementation(async command => command === "register_file_associations" ? { ...status, registered: true } : status);
    render(<SystemIntegration kind="tauri" onNotice={onNotice} />);
    await screen.findByRole("button", { name: "注册打开方式" });
    expect(invoke.mock.calls.map(call => call[0])).toEqual(["association_status"]);
    expect(screen.getByRole("button", { name: "取消注册" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "注册打开方式" }));
    await screen.findByText("已注册"); expect(onNotice).toHaveBeenCalledWith(expect.stringContaining("已注册地书打开方式"));
    fireEvent.click(screen.getByRole("button", { name: "取消注册" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("已移除"));
  });
  it("opens settings only after explicit click and reports errors", async () => {
    invoke.mockImplementation(async command => {
      if (command === "association_status") return { ...status, registered: true };
      if (command === "open_default_apps_settings") throw new Error("设置失败");
      return status;
    });
    render(<SystemIntegration kind="tauri" />); await screen.findByRole("button", { name: "默认应用设置" });
    expect(invoke).toHaveBeenCalledTimes(1); fireEvent.click(screen.getByRole("button", { name: "默认应用设置" }));
    await screen.findByRole("alert"); expect(screen.getByRole("alert")).toHaveTextContent("设置失败");
  });
  it("asks for complete registration before opening the app-specific defaults page", async () => {
    invoke.mockResolvedValue(status);
    render(<SystemIntegration kind="tauri" />); await screen.findByRole("button", { name: "默认应用设置" });
    fireEvent.click(screen.getByRole("button", { name: "默认应用设置" }));
    await screen.findByText(/请先点击“注册打开方式”/);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it("browser has no registration controls", async () => {
    render(<SystemIntegration kind="browser" />); await screen.findByText("桌面版功能");
    expect(screen.queryByRole("button")).toBeNull(); expect(invoke).not.toHaveBeenCalled();
  });
  it("shows stale installation location without allowing it to be unregistered", async () => {
    invoke.mockResolvedValue({ ...status, registeredExecutable: "D:/old/mdreader.exe" });
    render(<SystemIntegration kind="tauri" />); await screen.findByText("D:/old/mdreader.exe");
    expect(screen.getByRole("button", { name: "取消注册" })).toBeDisabled();
  });
  it("can clean up an incomplete registration owned by the current executable", async () => {
    invoke.mockResolvedValue({ ...status, registeredExecutable: status.executable });
    render(<SystemIntegration kind="tauri" />); await screen.findByRole("button", { name: "取消注册" });
    expect(screen.getByRole("button", { name: "取消注册" })).toBeEnabled();
  });
});
