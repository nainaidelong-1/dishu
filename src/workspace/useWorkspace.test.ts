/**
 * 工作区状态机的测试。
 *
 * 用内存版 StorageProvider 驱动，因此覆盖的是**真实的主链路逻辑**：
 * 打开工作区 → 文件树 → 打开文件 → 编辑 → 保存，
 * 以及 R-11（脏状态）与 R-12（外部改动冲突）两处保护。
 * 不需要跑起 Tauri，也不碰真实磁盘。
 */

import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SAMPLE_WORKSPACE, type WorkspaceEnvironment } from "../storage/environment";
import { MemoryStorageProvider } from "../storage/memory";
import type { DirtyDocumentReference } from "./confirm";
import { useWorkspace } from "./useWorkspace";

const TEST_ROOT = "memory://test-workspace";

function createTestEnvironment(initial: Record<string, string>) {
  const provider = new MemoryStorageProvider(initial);
  let providerCalls = 0;
  const environment: WorkspaceEnvironment = {
    kind: "browser",
    createProvider: () => providerCalls++ === 0 ? provider : new MemoryStorageProvider(initial),
    pickDirectories: async () => [TEST_ROOT],
    resolveExternalPath: async () => ({ root: TEST_ROOT, filePath: null }),
  };
  return { provider, environment };
}

async function setup(
  initial: Record<string, string> = SAMPLE_WORKSPACE,
  options?: { confirmDiscard?: (documents: DirtyDocumentReference[]) => Promise<boolean>; confirmDelete?: (m: string) => Promise<boolean> },
) {
  const { provider, environment } = createTestEnvironment(initial);
  const view = renderHook(() => useWorkspace(environment, options));

  await act(async () => {
    await view.result.current.openWorkspace();
  });
  // 让打开工作区后启动的监听器完成注册，避免状态更新跑到 act 之外
  await act(async () => {});

  return { provider, environment, ...view };
}

/** 打开一个文件并把它改脏 */
async function makeDirty(view: {
  result: { current: ReturnType<typeof useWorkspace> };
  rerender?: never;
}): Promise<void> {
  await act(async () => {
    await view.result.current.openFile("README.md");
  });
  act(() => view.result.current.setText("# 改过的内容\n"));
  expect(view.result.current.isDirty).toBe(true);
}

describe("打开工作区与文件树", () => {
  it("打开后根目录内容就绪，默认只显示 Markdown", async () => {
    const { result } = await setup();

    expect(result.current.workspace?.name).toBe("test-workspace");
    expect(result.current.status).toContain("已打开");

    const names = result.current.entriesFor("").map((entry) => entry.name);
    expect(names).toEqual(["docs", "README.md"]);
    // notes.txt 是文件但非 .md，被默认过滤掉
    expect(names).not.toContain("notes.txt");
  });

  it("关掉「只看 .md」后非 Markdown 文件出现", async () => {
    const { result } = await setup();

    act(() => result.current.setOnlyMarkdown(false));

    expect(result.current.entriesFor("").map((entry) => entry.name)).toContain("notes.txt");
    // 目录在任何情况下都不该被过滤掉
    expect(result.current.entriesFor("").map((entry) => entry.name)).toContain("docs");
  });

  it("展开与收起目录，并按需加载子目录内容", async () => {
    const { result } = await setup();

    await act(async () => {
      await result.current.toggleDirectory("docs");
    });
    expect(result.current.isExpanded("docs")).toBe(true);
    expect(result.current.entriesFor("docs").map((entry) => entry.name)).toEqual([
      "advanced",
      "guide.md",
    ]);

    await act(async () => {
      await result.current.toggleDirectory("docs");
    });
    expect(result.current.isExpanded("docs")).toBe(false);
  });

  it("用户取消选择时不报错，只更新状态提示", async () => {
    const provider = new MemoryStorageProvider(SAMPLE_WORKSPACE);
    const environment: WorkspaceEnvironment = {
      kind: "tauri",
      createProvider: () => provider,
      pickDirectories: async () => [],
      resolveExternalPath: async () => ({ root: TEST_ROOT, filePath: null }),
    };
    const { result } = renderHook(() => useWorkspace(environment));

    await act(async () => {
      await result.current.openWorkspace();
    });

    expect(result.current.workspace).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.status).toContain("取消");
  });

  it("关闭工作区后状态复位", async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.openFile("README.md");
    });

    // closeWorkspace 现在是异步的（R-11 的确认可能要走对话框），必须等它完成
    await act(async () => {
      await result.current.closeWorkspace();
    });

    expect(result.current.workspace).toBeNull();
    expect(result.current.file).toBeNull();
    expect(result.current.isDirty).toBe(false);
  });
});

describe("打开桌面传入路径（R-33）", () => {
  it("拖入当前工作区中的文件时直接打开该文件", async () => {
    const { environment, ...view } = await setup();
    environment.resolveExternalPath = async () => ({
      root: TEST_ROOT,
      filePath: "docs/guide.md",
    });

    await act(async () => {
      await view.result.current.openExternalPath("C:\\docs\\guide.md");
    });

    expect(view.result.current.file?.path).toBe("docs/guide.md");
    expect(view.result.current.file?.text).toContain("使用说明");
    expect(view.result.current.error).toBeNull();
  });

  it("拖入文件夹时将它作为工作区打开并保留已打开文档", async () => {
    const { environment, result } = await setup();
    await act(async () => {
      await result.current.openFile("README.md");
    });
    environment.resolveExternalPath = async () => ({ root: "memory://other", filePath: null });

    await act(async () => {
      await result.current.openExternalPath("C:\\docs");
    });

    expect(result.current.workspace?.root).toBe("memory://other");
    expect(result.current.file?.path).toBe("README.md");
    expect(result.current.status).toContain("已打开");
  });

  it("打开另一个工作区的文件时保留旧文档草稿", async () => {
    const confirmDiscard = vi.fn(async (_documents: DirtyDocumentReference[]) => false);
    const { environment, result, provider } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await makeDirty({ result });
    const openWorkspace = vi.spyOn(provider, "openWorkspace");
    environment.resolveExternalPath = async () => ({
      root: "memory://other",
      filePath: "README.md",
    });

    await act(async () => {
      await result.current.openExternalPath("C:\\other\\README.md");
    });

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(openWorkspace).not.toHaveBeenCalled();
    expect(result.current.workspace?.root).toBe("memory://other");
    expect(result.current.file?.workspaceRoot).toBe("memory://other");
    expect(result.current.file?.text).toBe(SAMPLE_WORKSPACE["README.md"]);
    expect(result.current.documents.find((file) => file.workspaceRoot === TEST_ROOT)?.text).toBe("# 改过的内容\n");
  });
});

describe("编辑与保存（主链路）", () => {
  it("只切换编码也会标记未保存，并在保存后写入目标编码", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    act(() => result.current.setEncoding("utf-16le"));

    expect(result.current.isDirty).toBe(true);

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.isDirty).toBe(false);
    await expect(provider.readFile("README.md")).resolves.toMatchObject({ encoding: "utf-16le" });
  });

  it("打开文件、编辑标记为脏、保存写回磁盘并清除脏状态", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    expect(result.current.file?.path).toBe("README.md");
    expect(result.current.isDirty).toBe(false);

    act(() => result.current.setText("# 改过的标题\n"));
    expect(result.current.isDirty).toBe(true);

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.isDirty).toBe(false);
    expect(result.current.status).toContain("已保存");
    // 关键断言：内容真的落到了"磁盘"上
    expect(provider.snapshot()["README.md"]).toBe("# 改过的标题\n");
  });

  it("保存会把原有的行尾风格一起带上（R-14）", async () => {
    const { result, provider } = await setup({ "crlf.md": "a\r\nb\r\n" });

    await act(async () => {
      await result.current.openFile("crlf.md");
    });
    expect(result.current.file?.eol).toBe("crlf");

    act(() => result.current.setText("x\ny\n"));
    await act(async () => {
      await result.current.save();
    });

    const disk = await provider.readFile("crlf.md");
    expect(disk.eol).toBe("crlf");
  });

  it("没有打开文件时保存是空操作", async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.error).toBeNull();
  });

  it("打开不存在的文件时报出可读错误（R-32）", async () => {
    const { result } = await setup();

    await act(async () => {
      await result.current.openFile("nope.md");
    });

    expect(result.current.error).toContain("不存在");
  });
});

describe("多文档缓冲区", () => {
  it("切换标签时保留每个文档的草稿和编码，回切后可以独立保存", async () => {
    const { result, provider } = await setup();
    await act(async () => { await result.current.openFile("README.md"); });
    act(() => {
      result.current.setText("# README 草稿\n");
      result.current.setEncoding("utf-16le");
    });
    await act(async () => { await result.current.openFile("docs/guide.md"); });

    expect(result.current.file?.path).toBe("docs/guide.md");
    expect(result.current.documents).toHaveLength(2);
    expect(result.current.fileFor(TEST_ROOT, "README.md")).toMatchObject({ text: "# README 草稿\n", encoding: "utf-16le" });
    expect(result.current.isDocumentDirty(TEST_ROOT, "README.md")).toBe(true);

    act(() => { result.current.activateDocument(TEST_ROOT, "README.md"); });
    expect(result.current.file?.text).toBe("# README 草稿\n");
    await act(async () => { await result.current.saveDocument(TEST_ROOT, "README.md"); });
    expect(result.current.isDocumentDirty(TEST_ROOT, "README.md")).toBe(false);
    await expect(provider.readFile("README.md")).resolves.toMatchObject({ text: "# README 草稿\n", encoding: "utf-16le" });
  });

  it("从另一个窗口恢复文档草稿与编码基线", async () => {
    const { result } = await setup();
    await act(async () => { await result.current.openFile("README.md"); });
    const current = result.current.fileFor(TEST_ROOT, "README.md");
    expect(current).not.toBeNull();

    act(() => result.current.restoreDocumentState({
      ...current!,
      text: "另一窗口的未保存草稿",
      encoding: "utf-16le",
    }));

    expect(result.current.fileFor(TEST_ROOT, "README.md")).toMatchObject({
      text: "另一窗口的未保存草稿",
      baselineText: SAMPLE_WORKSPACE["README.md"],
      encoding: "utf-16le",
    });
    expect(result.current.isDocumentDirty(TEST_ROOT, "README.md")).toBe(true);
  });

  it("批量关闭工作区时把所有脏文档交给确认回调", async () => {
    const confirmDiscard = vi.fn(async (_documents: DirtyDocumentReference[]) => false);
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await act(async () => { await result.current.openFile("README.md"); });
    act(() => result.current.setText("README draft"));
    await act(async () => { await result.current.openFile("docs/guide.md"); });
    act(() => result.current.setText("guide draft"));

    await act(async () => { await result.current.closeWorkspace(); });

    expect(confirmDiscard).toHaveBeenCalledOnce();
    expect(confirmDiscard.mock.calls[0][0]).toEqual(expect.arrayContaining([
      { workspaceRoot: TEST_ROOT, path: "README.md" },
      { workspaceRoot: TEST_ROOT, path: "docs/guide.md" },
    ]));
    expect(result.current.workspaces).toHaveLength(1);
    expect(result.current.documents).toHaveLength(2);
  });

  it("批量保存遇到第一个写入失败时中止后续写入并保留脏文档", async () => {
    const { result, provider } = await setup();
    await act(async () => { await result.current.openFile("README.md"); });
    act(() => result.current.setText("README draft"));
    await act(async () => { await result.current.openFile("docs/guide.md"); });
    act(() => result.current.setText("guide draft"));
    vi.spyOn(provider, "writeFile").mockRejectedValueOnce(new Error("磁盘写入失败"));

    let saved = true;
    await act(async () => {
      saved = await result.current.saveDocuments([
        { workspaceRoot: TEST_ROOT, path: "README.md" },
        { workspaceRoot: TEST_ROOT, path: "docs/guide.md" },
      ]);
    });

    expect(saved).toBe(false);
    expect(provider.writeFile).toHaveBeenCalledOnce();
    expect(result.current.error).toContain("磁盘写入失败");
    expect(result.current.isDocumentDirty(TEST_ROOT, "README.md")).toBe(true);
    expect(result.current.isDocumentDirty(TEST_ROOT, "docs/guide.md")).toBe(true);
    await expect(provider.readFile("README.md")).resolves.toMatchObject({ text: SAMPLE_WORKSPACE["README.md"] });
    await expect(provider.readFile("docs/guide.md")).resolves.toMatchObject({ text: SAMPLE_WORKSPACE["docs/guide.md"] });
  });
});

describe("外部改动冲突（R-12）", () => {
  it("自己保存不会被误判为外部改动", async () => {
    const { result } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    act(() => result.current.setText("我自己改的\n"));
    await act(async () => {
      await result.current.save();
    });

    // 监听器会收到我们自己写盘产生的事件，判据是「磁盘内容 ≠ 基线」，因此这里必须保持干净
    await waitFor(() => expect(result.current.externallyChanged).toBe(false));
  });

  it("磁盘被外部修改后标记冲突", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    await act(async () => {
      await provider.writeFile("README.md", "# 被别人改了\n");
    });

    await waitFor(() => expect(result.current.externallyChanged).toBe(true));
  });

  it("后台标签也会检测磁盘冲突并保留草稿", async () => {
    const { result, provider } = await setup({ "index.md": "original", "other.md": "other" });
    await act(async () => { await result.current.openFile("index.md"); });
    act(() => result.current.setText("my draft"));
    await act(async () => { await result.current.openFile("other.md"); });
    await act(async () => { await provider.writeFile("index.md", "disk version"); });

    await waitFor(() => expect(result.current.isDocumentExternallyChanged(TEST_ROOT, "index.md")).toBe(true));
    expect(result.current.fileFor(TEST_ROOT, "index.md")?.text).toBe("my draft");
  });

  it("冲突时保存被拒，且不覆盖对方内容", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    await act(async () => {
      await provider.writeFile("README.md", "# 被别人改了\n");
    });
    await waitFor(() => expect(result.current.externallyChanged).toBe(true));

    act(() => result.current.setText("我的改动\n"));
    await act(async () => {
      await result.current.save();
    });

    expect(result.current.error).toContain("已被其他程序修改");
    expect(result.current.isDirty).toBe(true);
    expect(provider.snapshot()["README.md"]).toBe("# 被别人改了\n");
  });

  it("选择「加载磁盘版本」会放弃本地改动", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    act(() => result.current.setText("我的改动\n"));
    await act(async () => {
      await provider.writeFile("README.md", "# 磁盘版本\n");
    });
    await waitFor(() => expect(result.current.externallyChanged).toBe(true));

    await act(async () => {
      await result.current.reloadFromDisk();
    });

    expect(result.current.file?.text).toBe("# 磁盘版本\n");
    expect(result.current.isDirty).toBe(false);
    expect(result.current.externallyChanged).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("选择「以我为准覆盖」会强制写回并清除冲突", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    await act(async () => {
      await provider.writeFile("README.md", "# 磁盘版本\n");
    });
    await waitFor(() => expect(result.current.externallyChanged).toBe(true));

    act(() => result.current.setText("我的版本\n"));
    await act(async () => {
      await result.current.overwrite();
    });

    expect(provider.snapshot()["README.md"]).toBe("我的版本\n");
    expect(result.current.externallyChanged).toBe(false);
    expect(result.current.isDirty).toBe(false);
    expect(result.current.error).toBeNull();
  });
});

describe("离开保护（R-11）", () => {
  it("没有未保存改动时，换文件不打扰用户", async () => {
    const confirmDiscard = vi.fn(async () => true);
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });

    await act(async () => {
      await result.current.openFile("README.md");
    });

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(result.current.file?.path).toBe("README.md");
  });

  it("脏状态下换文件会保留旧标签草稿，不再询问丢弃", async () => {
    const confirmDiscard = vi.fn(async () => false);
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await makeDirty({ result });

    await act(async () => {
      await result.current.openFile("docs/guide.md");
    });

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(result.current.file?.path).toBe("docs/guide.md");
    expect(result.current.documents.find((file) => file.path === "README.md")?.text).toBe("# 改过的内容\n");
    expect(result.current.documents.find((file) => file.path === "README.md")).toMatchObject({ baselineText: SAMPLE_WORKSPACE["README.md"] });
  });

  it("脏状态下换文件后可以切回并继续编辑旧草稿", async () => {
    const confirmDiscard = vi.fn(async () => true);
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await makeDirty({ result });

    await act(async () => {
      await result.current.openFile("docs/guide.md");
    });

    expect(result.current.file?.path).toBe("docs/guide.md");
    expect(result.current.isDirty).toBe(false);
    await act(async () => { await result.current.openFile("README.md"); });
    expect(result.current.file?.text).toBe("# 改过的内容\n");
    expect(result.current.isDirty).toBe(true);
  });

  it("脏状态下关闭工作区：用户拒绝则一切保持原样", async () => {
    const confirmDiscard = vi.fn(async () => false);
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await makeDirty({ result });

    await act(async () => {
      await result.current.closeWorkspace();
    });

    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(result.current.workspace).not.toBeNull();
    expect(result.current.file?.path).toBe("README.md");
  });

  it("重新选择已加载的工作区不会丢弃当前未保存文档", async () => {
    const confirmDiscard = vi.fn(async () => false);
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await makeDirty({ result });

    await act(async () => {
      await result.current.openWorkspace();
    });

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(result.current.workspace).not.toBeNull();
    expect(result.current.file?.text).toBe("# 改过的内容\n");
    expect(result.current.isDirty).toBe(true);
  });

  it("脏状态下重新打开同一文件会恢复现有草稿", async () => {
    const confirmDiscard = vi.fn(async () => false);
    const { provider, result } = await setup(SAMPLE_WORKSPACE, { confirmDiscard });
    await makeDirty({ result });

    await act(async () => {
      await result.current.openFile("README.md");
    });

    expect(confirmDiscard).not.toHaveBeenCalled();
    expect(result.current.isDirty).toBe(true);
    expect(result.current.file?.text).toBe("# 改过的内容\n");
    await act(async () => { await result.current.reloadFromDisk(); });
    expect(result.current.isDirty).toBe(false);
    expect(result.current.file?.text).toBe(SAMPLE_WORKSPACE["README.md"]);
    void provider;
  });
});

describe("多个工作区根目录（R-01 / R-02 / R-07）", () => {
  it("追加并去重根目录，各自维护树状态，移除时保留目录内容", async () => {
    const roots = ["memory://first", "memory://second"];
    const providers: MemoryStorageProvider[] = [];
    const environment: WorkspaceEnvironment = {
      kind: "browser",
      createProvider: () => {
        const provider = new MemoryStorageProvider({
          "first.md": "first root\n",
          "second.md": "second root\n",
        });
        providers.push(provider);
        return provider;
      },
      pickDirectories: async () => roots,
      resolveExternalPath: async () => ({ root: roots[0], filePath: null }),
    };
    const { result } = renderHook(() => useWorkspace(environment));

    await act(async () => {
      await result.current.openWorkspace([roots[0], roots[1], roots[0]]);
    });

    expect(result.current.workspaces.map((item) => item.root)).toEqual(roots);
    expect(result.current.entriesFor("", roots[0]).map((item) => item.name)).toEqual(["first.md", "second.md"]);
    expect(result.current.entriesFor("", roots[1]).map((item) => item.name)).toEqual(["first.md", "second.md"]);
    expect(providers).toHaveLength(2);

    act(() => result.current.toggleWorkspace(roots[0]));
    expect(result.current.isWorkspaceCollapsed(roots[0])).toBe(true);
    expect(result.current.isWorkspaceCollapsed(roots[1])).toBe(false);

    const firstProvider = result.current.providerFor(roots[0]);
    expect(firstProvider).not.toBeNull();
    await act(async () => {
      await result.current.closeWorkspace(roots[0]);
    });

    expect(result.current.workspaces.map((item) => item.root)).toEqual([roots[1]]);
    expect(result.current.providerFor(roots[0])).toBeNull();
    await expect(firstProvider!.exists("first.md")).resolves.toBe(true);
    expect(result.current.status).toContain("从程序中移除");
  });
});

describe("相对链接（R-19）", () => {
  it("decodes filenames and rejects encoded path escapes", async () => {
    const { result } = await setup({ "index.md": "start", "中文 空格.md": "# 目标" });
    await act(async () => { await result.current.openFile("index.md"); });
    await act(async () => { await result.current.openRelativeLink(`${encodeURIComponent("中文 空格.md")}#目标`); });
    expect(result.current.file?.path).toBe("中文 空格.md");
    await act(async () => { await result.current.openRelativeLink("%2foutside.md"); });
    expect(result.current.status).toBe("链接越出了工作区范围，已拒绝");
  });
  it("reports external deletion while keeping the editable draft", async () => {
    const { result, provider } = await setup({ "index.md": "original" });
    await act(async () => { await result.current.openFile("index.md"); });
    act(() => result.current.setText("my draft"));
    await act(async () => { await provider.remove("index.md"); });
    await waitFor(() => expect(result.current.externallyChanged).toBe(true));
    expect(result.current.file?.text).toBe("my draft");
    expect(result.current.error).toContain("当前编辑内容已保留");
  });
  it("以当前文件所在目录为基准解析并打开", async () => {
    const { result } = await setup({
      "docs/index.md": "跳到 [指南](guide.md)\n",
      "docs/guide.md": "# 指南\n",
    });
    await act(async () => {
      await result.current.openFile("docs/index.md");
    });

    await act(async () => {
      await result.current.openRelativeLink("guide.md");
    });

    expect(result.current.file?.path).toBe("docs/guide.md");
  });

  it("`../` 回到上级目录", async () => {
    const { result } = await setup({
      "docs/index.md": "跳到 [首页](../README.md)\n",
      "README.md": "# 首页\n",
    });
    await act(async () => {
      await result.current.openFile("docs/index.md");
    });

    await act(async () => {
      await result.current.openRelativeLink("../README.md");
    });

    expect(result.current.file?.path).toBe("README.md");
  });

  it("目标不存在时给出可读提示，当前文件保持不变", async () => {
    const { result } = await setup({ "docs/index.md": "[断链](nope.md)\n" });
    await act(async () => {
      await result.current.openFile("docs/index.md");
    });

    await act(async () => {
      await result.current.openRelativeLink("nope.md");
    });

    expect(result.current.file?.path).toBe("docs/index.md");
    expect(result.current.status).toBe("链接目标不存在：docs/nope.md");
  });

  it("试图越出工作区的链接被拒绝（与 NFR-03 一致）", async () => {
    const { result } = await setup({ "docs/index.md": "[逃逸](../../outside.md)\n" });
    await act(async () => {
      await result.current.openFile("docs/index.md");
    });

    await act(async () => {
      await result.current.openRelativeLink("../../outside.md");
    });

    expect(result.current.status).toBe("链接越出了工作区范围，已拒绝");
    expect(result.current.file?.path).toBe("docs/index.md");
  });

  it("指向目录的链接给出明确提示", async () => {
    const { result } = await setup({
      "docs/index.md": "[目录](.)\n",
      "docs/guide.md": "# 指南\n",
    });
    await act(async () => {
      await result.current.openFile("docs/index.md");
    });

    await act(async () => {
      await result.current.openRelativeLink(".");
    });

    expect(result.current.status).toContain("链接指向的是目录");
  });
});

describe("文件操作：新建 / 重命名 / 删除（R-06）", () => {
  it("新建文件：写进存储、刷新父目录，并顺手打开它", async () => {
    const { result, provider } = await setup();

    let created: string | null = null;
    await act(async () => {
      created = await result.current.createEntry("", "notes.md", "file");
    });

    expect(created).toBe("notes.md");
    await expect(provider.exists("notes.md")).resolves.toBe(true);
    expect(result.current.entriesFor("").map((entry) => entry.name)).toContain("notes.md");
    // 新建文件后直接打开：用户新建文件就是要往里写东西
    expect(result.current.file?.path).toBe("notes.md");
    // 状态最终是"已打开"（新建后顺手打开会覆盖掉"已新建"），这里只断言提到了这个文件
    expect(result.current.status).toContain("notes.md");
  });

  it("新建目录：会展开父目录，便于立刻看到", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.createEntry("docs", "assets", "directory");
    });

    await expect(provider.exists("docs/assets")).resolves.toBe(true);
    expect(result.current.isExpanded("docs")).toBe(true);
  });

  it("非法名字在本地就被挡住：不写存储、给出原因", async () => {
    const { result, provider } = await setup();

    const cases: Array<[string, string]> = [
      ["", "名字不能为空"],
      ["a/b.md", "路径分隔符"],
      ["a:b.md", "不能包含"],
      ["con.md", "保留名"],
      ["trailing.", "结尾不能是点"],
    ];

    for (const [name, expected] of cases) {
      await act(async () => {
        await result.current.createEntry("", name, "file");
      });
      expect(result.current.error, name).toContain(expected);
    }
    await expect(provider.exists("a/b.md")).resolves.toBe(false);
  });

  it("重命名当前打开的文件：路径跟着改，内容与脏标记不动", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    act(() => result.current.setText("# 未保存的改动\n"));

    await act(async () => {
      await result.current.renameEntry("README.md", "GUIDE.md");
    });

    expect(result.current.file?.path).toBe("GUIDE.md");
    // 脏标记必须还在：改名不是保存
    expect(result.current.isDirty).toBe(true);
    expect(result.current.file?.text).toBe("# 未保存的改动\n");
    await expect(provider.exists("README.md")).resolves.toBe(false);
    await expect(provider.exists("GUIDE.md")).resolves.toBe(true);
  });

  it("重命名目录：打开的文件路径与展开状态一起跟着改", async () => {
    const { result } = await setup();

    await act(async () => {
      await result.current.toggleDirectory("docs");
    });
    await act(async () => {
      await result.current.openFile("docs/guide.md");
    });

    await act(async () => {
      await result.current.renameEntry("docs", "handbook");
    });

    expect(result.current.file?.path).toBe("handbook/guide.md");
    expect(result.current.isExpanded("handbook")).toBe(true);
    expect(result.current.isExpanded("docs")).toBe(false);
  });

  it("删除当前打开的文件：确认后关闭文档并移出文件树", async () => {
    const confirmDelete = vi.fn(async () => true);
    const { result, provider } = await setup(SAMPLE_WORKSPACE, { confirmDelete });

    await act(async () => {
      await result.current.openFile("README.md");
    });
    await act(async () => {
      await result.current.removeEntry("README.md");
    });

    expect(confirmDelete).toHaveBeenCalledOnce();
    await expect(provider.exists("README.md")).resolves.toBe(false);
    expect(result.current.file).toBeNull();
    expect(result.current.entriesFor("").map((entry) => entry.name)).not.toContain("README.md");
    expect(result.current.status).toContain("已移到回收站");
  });

  it("删除前有未保存改动时，先确认删除再由离开保护取消", async () => {
    const confirmDiscard = vi.fn(async () => false);
    const confirmDelete = vi.fn(async () => true);
    const { result, provider } = await setup(SAMPLE_WORKSPACE, { confirmDiscard, confirmDelete });

    await act(async () => {
      await result.current.openFile("README.md");
    });
    act(() => result.current.setText("改过的内容\n"));

    await act(async () => {
      await result.current.removeEntry("README.md");
    });

    expect(confirmDiscard).toHaveBeenCalledOnce();
    expect(confirmDelete).toHaveBeenCalledOnce();
    await expect(provider.exists("README.md")).resolves.toBe(true);
    expect(result.current.status).toBe("已取消删除");
  });

  it("用户在确认框里选取消：文件保留", async () => {
    const confirmDelete = vi.fn(async () => false);
    const { result, provider } = await setup(SAMPLE_WORKSPACE, { confirmDelete });

    await act(async () => {
      await result.current.removeEntry("README.md");
    });

    await expect(provider.exists("README.md")).resolves.toBe(true);
    expect(result.current.status).toBe("已取消删除");
  });

  it("删除目录：子项从树的缓存里一起消失", async () => {
    // 注：必须注入确认回调——jsdom 里 window.confirm 返回 undefined，等价于用户点了取消
    const { result } = await setup(SAMPLE_WORKSPACE, { confirmDelete: async () => true });

    await act(async () => {
      await result.current.toggleDirectory("docs");
    });
    await act(async () => {
      await result.current.removeEntry("docs");
    });

    expect(result.current.entriesFor("docs")).toHaveLength(0);
    expect(result.current.entriesFor("").map((entry) => entry.name)).not.toContain("docs");
  });
});

describe("保存后的自写误判（真实文件系统上暴露的回归）", () => {
  it("保存触发的监听器回调不会被当成外部改动", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });
    act(() => result.current.setText("# 我改过的新内容\n"));

    await act(async () => {
      await result.current.save();
    });
    expect(result.current.isDirty).toBe(false);

    // 保存本身会触发监听器：外部再写入**同一份内容**，不应报冲突
    await act(async () => {
      await provider.writeFile("README.md", "# 我改过的新内容\n");
    });
    await waitFor(() => expect(result.current.externallyChanged).toBe(false));
  });

  it("真正的外部改动仍然会被识别（别把上面那条保护做过头）", async () => {
    const { result, provider } = await setup();

    await act(async () => {
      await result.current.openFile("README.md");
    });

    // 外部程序改了磁盘，且内容与编辑器里的都不一样
    await act(async () => {
      await provider.writeFile("README.md", "外部程序写的内容\n");
    });

    await waitFor(() => expect(result.current.externallyChanged).toBe(true));
  });
});
