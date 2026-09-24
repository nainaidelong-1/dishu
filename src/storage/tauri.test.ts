/**
 * Tauri 适配器的单元测试。
 *
 * 这一组测试的真正价值在于**把跨进程契约钉住**：命令名、参数名、错误 kind 的映射。
 * 后端或前端任何一侧改名而另一侧没跟上，这里立刻变红——
 * 因为类型系统管不到进程边界，只能靠测试。
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock, listenMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  listenMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/api/event", () => ({ listen: listenMock }));

import {
  ASSET_SCHEME,
  CHANGE_EVENT,
  TauriStorageProvider,
  assetUrlFor,
  inspectExternalPath,
  toStorageError,
} from "./tauri";
import {
  AlreadyExistsError,
  ConflictError,
  NotFoundError,
  OutsideWorkspaceError,
  StorageError,
  WrongKindError,
  type FileChange,
} from "./types";

describe("TauriStorageProvider · 命令与参数映射", () => {
  let provider: TauriStorageProvider;

  beforeEach(async () => {
    invokeMock.mockReset();
    invokeMock.mockImplementation(async (command: string, args: { root?: string } = {}) =>
      command === "open_workspace" ? { root: args.root, name: "work" } : undefined,
    );
    provider = new TauriStorageProvider();
    await provider.openWorkspace("C:\\work");
    invokeMock.mockClear();
  });

  it("openWorkspace 调用 open_workspace 并透传返回值", async () => {
    invokeMock.mockResolvedValue({ root: "C:\\work", name: "work" });

    const info = await provider.openWorkspace("C:\\work");

    expect(invokeMock).toHaveBeenCalledWith("open_workspace", { root: "C:\\work" });
    expect(info).toEqual({ root: "C:\\work", name: "work" });
  });

  it("closeWorkspace 只注销当前根目录", async () => {
    await provider.closeWorkspace();

    expect(invokeMock).toHaveBeenCalledWith("close_workspace", { root: "C:\\work" });
    await expect(provider.listDirectory("")).rejects.toThrow("尚未打开工作区");
  });

  it("inspectExternalPath 委托 Rust 按真实路径类型解析", async () => {
    invokeMock.mockResolvedValue({ root: "C:\\notes", filePath: "draft.md" });

    await expect(inspectExternalPath("C:\\notes\\draft.md")).resolves.toEqual({
      root: "C:\\notes",
      filePath: "draft.md",
    });
    expect(invokeMock).toHaveBeenCalledWith("inspect_external_path", {
      path: "C:\\notes\\draft.md",
    });
  });

  it("listDirectory / readFile 使用 path 参数", async () => {
    await provider.listDirectory("docs");
    expect(invokeMock).toHaveBeenCalledWith("list_directory", { root: "C:\\work", path: "docs" });

    invokeMock.mockResolvedValue({
      path: "a.md",
      text: "x",
      eol: "lf",
      encoding: "utf-8",
      mtimeMs: 1,
    });
    await provider.readFile("a.md");
    expect(invokeMock).toHaveBeenCalledWith("read_file", { root: "C:\\work", path: "a.md" });
  });

  it("writeFile 把可选参数显式转成 null，并返回 mtimeMs", async () => {
    invokeMock.mockResolvedValue({ mtimeMs: 42 });

    const result = await provider.writeFile("a.md", "内容");

    expect(invokeMock).toHaveBeenCalledWith("write_file", {
      root: "C:\\work",
      path: "a.md",
      text: "内容",
      eol: null,
      encoding: null,
      expectedMtimeMs: null,
    });
    expect(result).toEqual({ mtimeMs: 42 });
  });

  it("writeFile 传齐 options 时按原名透传（含 camelCase）", async () => {
    invokeMock.mockResolvedValue({ mtimeMs: 7 });

    await provider.writeFile("a.md", "内容", {
      eol: "crlf",
      encoding: "gbk",
      expectedMtimeMs: 99,
    });

    expect(invokeMock).toHaveBeenCalledWith("write_file", {
      root: "C:\\work",
      path: "a.md",
      text: "内容",
      eol: "crlf",
      encoding: "gbk",
      expectedMtimeMs: 99,
    });
  });

  it("createFile 未给内容时传 null", async () => {
    await provider.createFile("新文件.md");
    expect(invokeMock).toHaveBeenCalledWith("create_file", {
      root: "C:\\work",
      path: "新文件.md",
      text: null,
    });

    await provider.createFile("另一个.md", "初始内容");
    expect(invokeMock).toHaveBeenCalledWith("create_file", {
      root: "C:\\work",
      path: "另一个.md",
      text: "初始内容",
    });
  });

  it("createDirectory / rename / remove / exists 的命令名与参数", async () => {
    await provider.createDirectory("docs/new");
    expect(invokeMock).toHaveBeenCalledWith("create_directory", { root: "C:\\work", path: "docs/new" });

    await provider.rename("a.md", "b.md");
    expect(invokeMock).toHaveBeenCalledWith("rename", { root: "C:\\work", from: "a.md", to: "b.md" });

    await provider.remove("a.md");
    expect(invokeMock).toHaveBeenCalledWith("remove", { root: "C:\\work", path: "a.md" });

    invokeMock.mockResolvedValue(true);
    await expect(provider.exists("a.md")).resolves.toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("exists", { root: "C:\\work", path: "a.md" });
  });
});

describe("toStorageError · 后端错误还原", () => {
  it("按 kind 还原成对应的错误类，并保留后端文案与路径", () => {
    const conflict = toStorageError({
      kind: "Conflict",
      path: "a.md",
      message: "文件已被外部修改，未覆盖：a.md",
    });
    expect(conflict).toBeInstanceOf(ConflictError);
    expect((conflict as ConflictError).path).toBe("a.md");
    expect(conflict.message).toBe("文件已被外部修改，未覆盖：a.md");
    expect(conflict.name).toBe("ConflictError");

    expect(toStorageError({ kind: "NotFound", path: "x" })).toBeInstanceOf(NotFoundError);
    expect(toStorageError({ kind: "AlreadyExists", path: "x" })).toBeInstanceOf(
      AlreadyExistsError,
    );
    expect(toStorageError({ kind: "OutsideWorkspace", path: "../x" })).toBeInstanceOf(
      OutsideWorkspaceError,
    );
  });

  it("WrongKind 按 message 里的期望类型还原出 expected", () => {
    const asDirectory = toStorageError({
      kind: "WrongKind",
      path: "a.md",
      message: "路径类型不符（期望 directory）：a.md",
    });
    expect(asDirectory).toBeInstanceOf(WrongKindError);
    expect((asDirectory as WrongKindError).expected).toBe("directory");

    const asFile = toStorageError({
      kind: "WrongKind",
      path: "docs",
      message: "路径类型不符（期望 file）：docs",
    });
    expect((asFile as WrongKindError).expected).toBe("file");
  });

  it("未知 kind 降级为 StorageError，不抛异常", () => {
    const error = toStorageError({ kind: "BrandNewKind", path: "a", message: "后端新错误" });
    expect(error).toBeInstanceOf(StorageError);
    expect(error.name).toBe("StorageError");
    expect(error.message).toBe("后端新错误");
  });

  it("非结构化错误（字符串 / undefined）也能兜住", () => {
    expect(toStorageError("网络断了").message).toBe("网络断了");
    expect(toStorageError(undefined)).toBeInstanceOf(StorageError);
    expect(toStorageError(null)).toBeInstanceOf(StorageError);
  });

  it("invoke 拒绝时抛出的已经是错误类实例", async () => {
    const provider = new TauriStorageProvider();
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ root: "C:\\work", name: "work" });
    await provider.openWorkspace("C:\\work");
    invokeMock.mockRejectedValue({ kind: "Conflict", path: "a.md", message: "冲突" });

    await expect(provider.readFile("a.md")).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("TauriStorageProvider · 变更监听", () => {
  let provider: TauriStorageProvider;
  let handler: ((event: { payload: unknown }) => void) | null;
  let unlisten: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    invokeMock.mockReset();
    invokeMock.mockImplementation(async (command: string, args: { root?: string } = {}) =>
      command === "open_workspace" ? { root: args.root, name: "work" } : undefined,
    );
    listenMock.mockReset();

    handler = null;
    unlisten = vi.fn();
    listenMock.mockImplementation(
      async (_event: string, callback: (event: { payload: unknown }) => void) => {
        handler = callback;
        return unlisten;
      },
    );
    provider = new TauriStorageProvider();
    await provider.openWorkspace("C:\\work");
    invokeMock.mockClear();
  });

  it("订阅 storage://change 事件名，并在首个订阅者时启动后端监听", async () => {
    await provider.watch("docs", () => {});

    expect(listenMock).toHaveBeenCalledWith(CHANGE_EVENT, expect.any(Function));
    expect(CHANGE_EVENT).toBe("storage://change");
    expect(invokeMock).toHaveBeenCalledWith("watch_workspace", { root: "C:\\work" });
  });

  it("按路径前缀过滤事件", async () => {
    const received: FileChange[] = [];
    await provider.watch("docs", (change) => received.push(change));

    handler!({ payload: { root: "C:\\work", path: "docs/a.md", kind: "modified" } });
    handler!({ payload: { root: "C:\\work", path: "docs/sub/b.md", kind: "created" } });
    handler!({ payload: { root: "C:\\other", path: "docs/other.md", kind: "created" } });
    // 前缀相同的兄弟目录不算子项
    handler!({ payload: { root: "C:\\work", path: "docs-archive/c.md", kind: "created" } });
    handler!({ payload: { root: "C:\\work", path: "README.md", kind: "modified" } });

    expect(received).toEqual([
      { root: "C:\\work", path: "docs/a.md", kind: "modified" },
      { root: "C:\\work", path: "docs/sub/b.md", kind: "created" },
    ]);
  });

  it("监听根目录能收到全部事件", async () => {
    const received: FileChange[] = [];
    await provider.watch("", (change) => received.push(change));

    handler!({ payload: { root: "C:\\work", path: "README.md", kind: "modified" } });
    handler!({ payload: { root: "C:\\work", path: "docs/a.md", kind: "deleted" } });

    expect(received).toHaveLength(2);
  });

  it("载荷异常时忽略，不误报", async () => {
    const received: FileChange[] = [];
    await provider.watch("", (change) => received.push(change));

    handler!({ payload: null });
    handler!({ payload: { root: "C:\\work", path: 123 } });
    handler!({ payload: undefined });

    expect(received).toEqual([]);
  });

  it("多个订阅者只启动一次后端监听，最后一个退订才停掉", async () => {
    const first = await provider.watch("", () => {});
    const second = await provider.watch("docs", () => {});

    const started = invokeMock.mock.calls.filter((call) => call[0] === "watch_workspace");
    expect(started).toHaveLength(1);

    first();
    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(
      invokeMock.mock.calls.filter((call) => call[0] === "unwatch_workspace"),
    ).toHaveLength(0);

    second();
    expect(unlisten).toHaveBeenCalledTimes(2);
    expect(
      invokeMock.mock.calls.filter((call) => call[0] === "unwatch_workspace"),
    ).toHaveLength(1);
  });

  it("重复调用退订函数是幂等的", async () => {
    const unwatch = await provider.watch("", () => {});

    unwatch();
    unwatch();

    expect(unlisten).toHaveBeenCalledTimes(1);
    expect(
      invokeMock.mock.calls.filter((call) => call[0] === "unwatch_workspace"),
    ).toHaveLength(1);
  });

  it("后端启动监听失败时回滚订阅计数并抛出", async () => {
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "watch_workspace") {
        throw { kind: "Io", path: "", message: "无法监听工作区" };
      }
      return undefined;
    });

    await expect(provider.watch("", () => {})).rejects.toBeInstanceOf(StorageError);
    expect(unlisten).toHaveBeenCalledTimes(1);

    // 回滚过了，所以下一次订阅应当再次尝试启动后端监听
    invokeMock.mockResolvedValue(undefined);
    await provider.watch("", () => {});
    expect(
      invokeMock.mock.calls.filter((call) => call[0] === "watch_workspace"),
    ).toHaveLength(2);
  });
});

describe("图片资源 URL（R-18）", () => {
  it("拼成自定义协议 URL，并按段做百分号编码", () => {
    const url = assetUrlFor("assets/demo.png");

    expect(url).toContain("assets/demo.png");
    // Windows 用 http://<scheme>.localhost 形态，其它平台用标准自定义协议；
    // 协议名必须与 Rust 侧注册的一致，所以这里直接引用常量而不是硬编码字符串
    const matchesPlatformForm =
      url.startsWith(`${ASSET_SCHEME}://`) || url.includes(`${ASSET_SCHEME}.localhost`);
    expect(matchesPlatformForm).toBe(true);
  });

  it("中文与空格目录名被正确编码", () => {
    const url = assetUrlFor("图 片/a b.png");

    expect(url).toContain("%E5%9B%BE%20%E7%89%87/a%20b.png");
    expect(url).not.toContain(" ");
  });

  it("Tauri 资源 URL 携带对应工作区根目录", () => {
    expect(assetUrlFor("assets/demo.png", "D:\\文档")).toContain("root=D%3A%5C%E6%96%87%E6%A1%A3");
  });

  it("越界路径拿不到 URL（返回 null，而不是抛给渲染管线）", () => {
    const provider = new TauriStorageProvider();
    expect(provider.resolveAssetUrl("../../etc/passwd")).toBeNull();
  });
});
