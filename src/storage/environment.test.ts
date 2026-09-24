import { describe, expect, it, afterEach } from "vitest";

import {
  SAMPLE_WORKSPACE,
  SAMPLE_WORKSPACE_ROOT,
  createEnvironment,
  isTauriRuntime,
} from "./environment";

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("运行环境探测", () => {
  it("没有 __TAURI_INTERNALS__ 时判定为浏览器形态", () => {
    expect(isTauriRuntime()).toBe(false);
    expect(createEnvironment().kind).toBe("browser");
  });

  it("存在 __TAURI_INTERNALS__ 时判定为 Tauri 形态", () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};

    expect(isTauriRuntime()).toBe(true);
    expect(createEnvironment().kind).toBe("tauri");
  });
});

describe("浏览器形态的环境装配", () => {
  it("provider 指向内置示例工作区，且示例内容确实可读", async () => {
    const environment = createEnvironment();
    const provider = environment.createProvider();

    const info = await provider.openWorkspace(SAMPLE_WORKSPACE_ROOT);
    expect(info.root).toBe(SAMPLE_WORKSPACE_ROOT);

    const entries = await provider.listDirectory("");
    const names = entries.map((entry) => entry.name);
    // 目录在前，文件在后
    expect(names).toContain("docs");
    expect(names).toContain("README.md");
    expect(names).toContain("notes.txt");

    const readme = await provider.readFile("README.md");
    expect(readme.text).toBe(SAMPLE_WORKSPACE["README.md"]);
  });

  it("示例工作区带一层以上嵌套，便于验证文件树展开", async () => {
    const provider = createEnvironment().createProvider();
    await provider.openWorkspace(SAMPLE_WORKSPACE_ROOT);

    const docs = await provider.listDirectory("docs");
    expect(docs.map((entry) => entry.name)).toContain("advanced");

    const advanced = await provider.listDirectory("docs/advanced");
    expect(advanced.map((entry) => entry.name)).toEqual(["tips.md"]);
  });

  it("pickDirectories 返回示例根列表，便于自动化测试", async () => {
    await expect(createEnvironment().pickDirectories()).resolves.toEqual([SAMPLE_WORKSPACE_ROOT]);
  });

  it("浏览器形态拒绝打开本机绝对路径", async () => {
    await expect(createEnvironment().resolveExternalPath("C:\\notes\\draft.md")).rejects.toThrow(
      "仅在桌面版可用",
    );
  });
});
