import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom has no IndexedDB. UI unit tests use the transactional memory adapter;
// persistent IndexedDB recovery is exercised separately in headless Edge E2E.
vi.mock("../workspace/documentArchive", async importOriginal => {
  const actual = await importOriginal<typeof import("../workspace/documentArchive")>();
  return { ...actual, DocumentArchive: class extends actual.DocumentArchive {
    constructor(backend = actual.createMemoryArchiveBackend(), options = {}) { super(backend, options); }
  } };
});

/**
 * 每个用例后清理已渲染的 DOM。
 *
 * Testing Library 的自动清理依赖全局 `afterEach`，而本项目刻意关闭了 vitest 的 `globals`
 * （见 vitest.config.ts），所以必须自己注册——否则同一文件里多次 `render` 会不断叠加 DOM，
 * 后续按 testid 查询就会命中多个元素而失败。
 */
afterEach(() => {
  cleanup();
});

/**
 * jsdom 没有实现 matchMedia，而主题逻辑（R-26 跟随系统）依赖它。
 * 这里给一个默认实现（始终返回"浅色"），个别需要控制系统主题的用例
 * 可以在文件内用 `vi.stubGlobal("matchMedia", …)` 覆盖。
 */
if (typeof window.matchMedia !== "function") {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: (): void => {},
    removeListener: (): void => {},
    addEventListener: (): void => {},
    removeEventListener: (): void => {},
    dispatchEvent: (): boolean => false,
  })) as unknown as typeof window.matchMedia;
}

/** 与 matchMedia 同理：CodeMirror 的测量逻辑依赖 ResizeObserver（见 SourceEditor.test.tsx） */
if (typeof globalThis.ResizeObserver !== "function") {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
}

// 让 vi.restoreAllMocks() 一类调用可用（个别用例会 mock localStorage 等浏览器 API）
afterEach(() => {
  vi.restoreAllMocks();
});
