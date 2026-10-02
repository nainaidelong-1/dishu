import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * 单元测试配置。
 *
 * 刻意与 vite.config.ts 分开：vite.config.ts 里有 Tauri 专用的 server.strictPort 等设置，
 * 那些对测试无意义，混在一起会让 vitest 因端口占用而失败。
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // Keep the bounded background pool in worker threads; this avoids a Node subprocess per file.
    pool: "threads",
    // 测试文件里一律显式 import { describe, it, expect } from "vitest"，
    // 不开启 globals，这样 strict 模式下也不需要额外声明全局类型
    globals: false,
    // 后台回归限制并发，避免占用用户正在工作的桌面资源。
    maxWorkers: 4,
    css: { include: [/katex\.min\.css/, /export\.css/] },
  },
});
