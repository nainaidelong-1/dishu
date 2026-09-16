import { beforeEach, describe, expect, it } from "vitest";

import { MemoryStorageProvider } from "./memory";
import {
  AlreadyExistsError,
  ConflictError,
  NotFoundError,
  OutsideWorkspaceError,
  WrongKindError,
} from "./types";

function seed(): MemoryStorageProvider {
  return new MemoryStorageProvider({
    "README.md": "# 标题\n\n正文\n",
    "docs/a.md": "A\n",
    "docs/sub/b.md": "B\n",
  });
}

describe("MemoryStorageProvider", () => {
  let store: MemoryStorageProvider;

  beforeEach(() => {
    store = seed();
  });

  describe("列目录", () => {
    it("只返回直接子项，且目录排在文件之前", async () => {
      const root = await store.listDirectory("");
      expect(root.map((e) => [e.name, e.kind])).toEqual([
        ["docs", "directory"],
        ["README.md", "file"],
      ]);

      const docs = await store.listDirectory("docs");
      expect(docs.map((e) => e.name)).toEqual(["sub", "a.md"]);
      // 孙层文件不应该出现在这里
      expect(docs.map((e) => e.path)).not.toContain("docs/sub/b.md");
    });

    it("目录不存在时抛 NotFoundError", async () => {
      await expect(store.listDirectory("nope")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("读文件返回大小与修改时间，目录不带大小", async () => {
      const root = await store.listDirectory("");
      const readme = root.find((e) => e.name === "README.md")!;
      expect(readme.size).toBeGreaterThan(0);
      expect(readme.mtimeMs).toBeGreaterThan(0);
      const docs = root.find((e) => e.name === "docs")!;
      expect(docs.size).toBeUndefined();
    });
  });

  describe("读文件", () => {
    it("返回正文、行尾风格与编码", async () => {
      const file = await store.readFile("README.md");
      expect(file.text).toBe("# 标题\n\n正文\n");
      expect(file.eol).toBe("lf");
      expect(file.encoding).toBe("utf-8");
      expect(file.mtimeMs).toBeGreaterThan(0);
    });

    it("识别 CRLF 文件", async () => {
      const s = new MemoryStorageProvider({ "a.md": "x\r\ny\r\n" });
      expect((await s.readFile("a.md")).eol).toBe("crlf");
    });

    it("对目录调用读文件会报类型不符", async () => {
      await expect(store.readFile("docs")).rejects.toBeInstanceOf(WrongKindError);
    });

    it("不存在时报 NotFoundError", async () => {
      await expect(store.readFile("nope.md")).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("写文件", () => {
    it("写入后 mtime 前进，内容可读回", async () => {
      const before = (await store.readFile("README.md")).mtimeMs;
      const { mtimeMs } = await store.writeFile("README.md", "新内容\n");
      expect(mtimeMs).toBeGreaterThan(before);
      expect((await store.readFile("README.md")).text).toBe("新内容\n");
    });

    it("保留原有行尾风格（R-14）", async () => {
      const s = new MemoryStorageProvider({ "a.md": "x\r\n" });
      await s.writeFile("a.md", "y\nz\n");
      const after = await s.readFile("a.md");
      // 正文在存储层统一为 LF，但风格记录保持 crlf，写回磁盘时才会还原
      expect(after.text).toBe("y\nz\n");
      expect(after.eol).toBe("crlf");
    });

    it("父目录不存在则失败（贴近真实文件系统）", async () => {
      await expect(store.writeFile("nope/a.md", "x")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("可以显式指定写回的行尾风格", async () => {
      await store.writeFile("README.md", "a\nb\n", { eol: "crlf" });
      expect((await store.readFile("README.md")).eol).toBe("crlf");
    });

    describe("外部改动冲突检测（R-12）", () => {
      it("mtime 一致时允许写入", async () => {
        const file = await store.readFile("README.md");
        await expect(
          store.writeFile("README.md", "我的改动", { expectedMtimeMs: file.mtimeMs }),
        ).resolves.toBeTruthy();
      });

      it("磁盘已被外部改过则抛 ConflictError，且不覆盖对方内容", async () => {
        const file = await store.readFile("README.md");
        // 模拟别的程序改了同一个文件
        await store.writeFile("README.md", "外部改动\n");

        await expect(
          store.writeFile("README.md", "我的版本", { expectedMtimeMs: file.mtimeMs }),
        ).rejects.toBeInstanceOf(ConflictError);

        expect((await store.readFile("README.md")).text).toBe("外部改动\n");
      });
    });
  });

  describe("新建 / 重命名 / 删除", () => {
    it("createFile 对已存在路径报错", async () => {
      await expect(store.createFile("README.md")).rejects.toBeInstanceOf(AlreadyExistsError);
      await expect(store.createFile("docs")).rejects.toBeInstanceOf(AlreadyExistsError);
    });

    it("createFile 后内容默认为空", async () => {
      await store.createFile("docs/new.md");
      expect((await store.readFile("docs/new.md")).text).toBe("");
    });

    it("createFile 不会自动补父目录", async () => {
      await expect(store.createFile("nope/x.md")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("createDirectory 幂等，且能一次补出多级", async () => {
      await store.createDirectory("a/b/c");
      expect(await store.exists("a/b/c")).toBe(true);
      await expect(store.createDirectory("a/b/c")).resolves.toBeUndefined();
    });

    it("rename 移动文件", async () => {
      await store.rename("docs/a.md", "docs/renamed.md");
      expect(await store.exists("docs/a.md")).toBe(false);
      expect((await store.readFile("docs/renamed.md")).text).toBe("A\n");
    });

    it("rename 会搬运整棵目录子树", async () => {
      await store.rename("docs", "handbook");
      expect((await store.readFile("handbook/a.md")).text).toBe("A\n");
      expect((await store.readFile("handbook/sub/b.md")).text).toBe("B\n");
      expect(await store.exists("docs")).toBe(false);
      expect(await store.exists("docs/a.md")).toBe(false);
    });

    it("rename 目标已存在时报错", async () => {
      await expect(store.rename("docs/a.md", "README.md")).rejects.toBeInstanceOf(
        AlreadyExistsError,
      );
    });

    it("rename 源不存在时报 NotFoundError", async () => {
      await expect(store.rename("nope.md", "x.md")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("remove 删除单个文件", async () => {
      await store.remove("docs/a.md");
      expect(await store.exists("docs/a.md")).toBe(false);
      // 同级目录不受影响
      expect(await store.exists("docs/sub")).toBe(true);
    });

    it("remove 删除目录会连整棵子树一起删", async () => {
      await store.remove("docs");
      expect(await store.exists("docs")).toBe(false);
      expect(await store.exists("docs/sub/b.md")).toBe(false);
      expect(await store.exists("README.md")).toBe(true);
    });

    it("remove 不存在的路径报 NotFoundError", async () => {
      await expect(store.remove("nope")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("拒绝删除或重命名工作区根目录", async () => {
      await expect(store.remove("")).rejects.toThrow();
      await expect(store.rename("", "x")).rejects.toThrow();
    });
  });

  describe("路径逃逸防护（NFR-03）", () => {
    it("绝对路径与越界的 .. 一律拒绝", async () => {
      await expect(store.readFile("C:/Windows/win.ini")).rejects.toBeInstanceOf(
        OutsideWorkspaceError,
      );
      await expect(store.writeFile("../outside.md", "x")).rejects.toBeInstanceOf(
        OutsideWorkspaceError,
      );
      await expect(store.createFile("/tmp/a.md")).rejects.toBeInstanceOf(OutsideWorkspaceError);
      await expect(store.remove("../..")).rejects.toBeInstanceOf(OutsideWorkspaceError);
      await expect(store.listDirectory("\\\\server\\share")).rejects.toBeInstanceOf(
        OutsideWorkspaceError,
      );
    });
  });

  describe("监听变化", () => {
    it("派发创建 / 修改 / 删除事件", async () => {
      const seen: string[] = [];
      const unwatch = await store.watch("docs", (change) => {
        seen.push(`${change.kind}:${change.path}`);
      });

      await store.writeFile("docs/a.md", "改了");
      await store.createFile("docs/new.md");
      await store.remove("docs/a.md");

      unwatch();
      await store.createFile("docs/after-unwatch.md");

      expect(seen).toEqual(["modified:docs/a.md", "created:docs/new.md", "deleted:docs/a.md"]);
    });

    it("工作区外的变化不会派发给该监听者", async () => {
      const seen: string[] = [];
      await store.watch("docs", (change) => seen.push(change.path));
      await store.writeFile("README.md", "改了");
      expect(seen).toEqual([]);
    });

    it("监听根目录能收到所有变化", async () => {
      const seen: string[] = [];
      await store.watch("", (change) => seen.push(change.path));
      await store.writeFile("README.md", "改了");
      await store.writeFile("docs/a.md", "改了");
      expect(seen).toEqual(["README.md", "docs/a.md"]);
    });

    it("rename 会派发源的删除与目标的创建", async () => {
      const seen: string[] = [];
      await store.watch("", (change) => seen.push(`${change.kind}:${change.path}`));
      await store.rename("docs/a.md", "docs/b.md");
      expect(seen).toEqual(["deleted:docs/a.md", "created:docs/b.md"]);
    });
  });

  describe("工作区", () => {
    it("openWorkspace 返回展示名", async () => {
      const info = await store.openWorkspace("/some/where/my-notes");
      expect(info.name).toBe("my-notes");
    });

    it("exists 能区分文件、目录与不存在", async () => {
      expect(await store.exists("README.md")).toBe(true);
      expect(await store.exists("docs")).toBe(true);
      expect(await store.exists("nope")).toBe(false);
    });

    it("snapshot 便于断言整库状态", () => {
      expect(Object.keys(store.snapshot()).sort()).toEqual([
        "README.md",
        "docs/a.md",
        "docs/sub/b.md",
      ]);
    });
  });
});

describe("图片资源解析（R-18）", () => {
  it("资源表里有就返回 URL", () => {
    const provider = new MemoryStorageProvider({}, { "assets/a.png": "data:image/png;base64,AA" });
    expect(provider.resolveAssetUrl("assets/a.png")).toBe("data:image/png;base64,AA");
  });

  it("没有就返回 null（界面据此显示占位）", () => {
    const provider = new MemoryStorageProvider({}, { "assets/a.png": "data:image/png;base64,AA" });
    expect(provider.resolveAssetUrl("assets/missing.png")).toBeNull();
  });

  it("越界路径返回 null 而不是抛错（与 Tauri 实现行为一致）", () => {
    const provider = new MemoryStorageProvider({}, {});
    expect(provider.resolveAssetUrl("../../secret.png")).toBeNull();
  });
});
