# P1 发布检查（2026-10-01）

功能范围：R-45 全文搜索 → R-46 离线 Mermaid → R-47 当前草稿 HTML/Windows PDF 导出。使用入口与大小限制见 [p1-features.md](p1-features.md)。

## 实现与提交

- S1：0045ea8，有界多根搜索、当前草稿优先、定位、取消与跳过/截断。
- S2：06e51bd，本地 Tiny 12.0.0 按需图表、安全 SVG、原始围栏复制与编辑。
- S3：5609f4b，独立快照、内嵌资源、原生目标 grant、原子写入和 Windows COM 打印。
- S4：更新需求 v0.19 / spec v24、当前缺口和文档测试，完整检查并生成最外层 EXE。

## 完整检查

| 命令 | 实际结果 | 范围 |
|---|---|---|
| npm run verify | 类型检查通过；52 文件、641 前端测试；81 lib + 2 bin + 9 real_fs = 92 Rust 测试通过 | 含 15 项文档一致性；真实 CodeMirror 与临时目录 IO |
| npm run test:e2e -- --workers=2 | 177 项通过，6.5 分钟 | 开发资源，完整无头 Edge 回归 |
| npx playwright test --config playwright.release.config.ts --workers=2 | 98 项通过，2.7 分钟 | 本轮 dist、Worker、字体、图表、检索及导出 |
| pwsh -NoProfile -File scripts/test-native-verification.ps1 | 17 项通过；ApplicationLaunched=false，DesktopInputSent=false | 脚本解析和模拟 UIA/清理逻辑 |
| npm run build:exe | 通过；Rust release 3 分 01 秒 | custom-protocol 内嵌前端，复制与哈希检查 |
| 根目录 EXE --verify-embedded-frontend | 退出码 0 | 初始化窗口前退出的专用配置检查，无 GUI |

独立 HTML 检查实际下载当前未保存草稿，在新无头页面禁止所有网络请求，验证中文、KaTeX WOFF2、本地 PNG、Mermaid SVG；打印 CSS 隐藏程序界面，缺失资源明确拒绝，文档脏状态/源码保持。无头 Chromium 也生成 PDF 样本，但不是原生 WebView2 打印证明。

使用 Edge 154.0.4258.37；本机安装目录含 WebView2 154.0.4258.48，本轮没有启动该运行库实测。前端主 JS 1,956.86 kB（gzip 622.24 kB）、CSS 127.85 kB（gzip 26.16 kB）；按需 Tiny 资源 2,898.96 kB，导出 snapshot 39.06 kB（gzip 12.02 kB）。Vite 的主 chunk 超过 500 kB 和既有 WebView 静态/动态导入提示仍存在，未将提示当成构建失败，也未隐藏。

原始执行日志、冻结源补丁及独立审核记录保存在 .agent-runs/2026-09-30-p1-features/；最终文档更新后重新执行完整 verify。缓存保留。

## EXE

根目录 **mdreader.exe：7,336,960 字节（约 7.00 MiB）**。SHA-256：`d0af3b7053b17aea4c8ce7b90366f310e0324ed75c15fb5e51efed3277ef0bbb`，与 src-tauri/target/release/mdreader.exe 一致。

copy-release-exe.mjs 在复制前运行专用参数检查发布模式，再核对两份文件。根目录副本另行检查退出码 0；该结果确认构建配置，不替代真实 GUI 显示/持续响应验证。没有更改或删除用户文件，也没有清理开发缓存。

## 检查边界

测试使用无头 Edge 和后台 Rust/PowerShell，不启动前台应用、不发送桌面输入。Rust 使用临时目录的真实文件系统；浏览器使用内存工作区。

原生保存/覆盖对话框及实际 WebView2 PDF 回调本轮尚未实机验证；Windows COM 编译和 Chromium 的无头 PDF 不替代原生打印实测。PDF 超时仍需等待晚回调，运行库不回调需正常关窗再开。目录选择器确认、修正后的前台菜单整脚本、完整 WCAG AA、Windows 10/其他 WebView2 及跨机器性能仍有缺口，见 [spec 第 7 节](spec.md)。
