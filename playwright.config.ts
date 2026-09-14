import { defineConfig, devices } from "@playwright/test";

/**
 * 端到端测试配置。
 *
 * 目标范围：**前端 UI 在真实浏览器中的行为**（走 Vite 开发服务器）。
 * 打桩用内存版 StorageProvider，因此不需要真实磁盘，也不需要拉起 Tauri 原生层。
 *
 * 关于浏览器：使用本机已安装的 Edge（channel: "msedge"），不下载 Playwright 自带浏览器，
 * 既省时间也符合「离线可用、不引入多余依赖」的项目取向。
 *
 * 注意：真正的「Tauri 外壳」级端到端（窗口、原生对话框、托盘等）需要 tauri-driver +
 * 与 WebView2 版本匹配的驱动，属 P1 范围，本配置暂不覆盖。
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:1420",
    trace: "off",
  },
  projects: [
    {
      name: "edge",
      use: { ...devices["Desktop Edge"], channel: "msedge" },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
