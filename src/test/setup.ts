import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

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
