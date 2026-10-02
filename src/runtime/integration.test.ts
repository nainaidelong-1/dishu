import { beforeEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { createIntegrationRuntime } from "./integration";

beforeEach(() => { invoke.mockReset(); });
describe("Windows association runtime", () => {
  it("browser reads are harmless and writes/settings are unsupported", async () => {
    const runtime = createIntegrationRuntime("browser");
    expect((await runtime.status()).supported).toBe(false);
    await expect(runtime.register()).rejects.toThrow("Windows");
    await expect(runtime.unregister()).rejects.toThrow("Windows");
    await expect(runtime.openDefaultSettings()).rejects.toThrow("Windows");
    expect(invoke).not.toHaveBeenCalled();
  });
  it("only explicit calls dispatch the matching commands", async () => {
    const runtime = createIntegrationRuntime("tauri"); expect(invoke).not.toHaveBeenCalled();
    await runtime.status(); await runtime.register(); await runtime.unregister(); await runtime.openDefaultSettings();
    expect(invoke.mock.calls.map(call => call[0])).toEqual(["association_status", "register_file_associations", "unregister_file_associations", "open_default_apps_settings"]);
  });
});
