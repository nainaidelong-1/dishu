# 阅读功能发布检查（2026-10-01）

本批实现 R-48 阅读书签与 R-49 关闭后阅读位置记忆，更新需求 v0.20 / spec v25。使用方法及存储边界见 [reading-library.md](reading-library.md)。

## 实现范围

- 工具栏、Ctrl+Shift+B 与预览右键添加书签；侧栏复用原大纲区域，支持按文件分组、跳转、改名和删除。
- 分屏按最近操作的正文侧定位；重开后的分屏默认预览侧。大纲导航、改名与删除重建同步维护正文侧记录。
- 关闭标签、正常关闭窗口或重开文件时保留源码选区与两侧位置；内容变化后按独立源码/预览锚点重定位。
- 预览跳转等待对应源码和 Mermaid 布局完成，拒绝旧渲染任务；明确的链接/大纲目标优先于旧阅读位置。
- 自动位置只保留已保存 baseline 的有限片段，不自动保存草稿全文。主动书签可保留用户选定的有限草稿片段。
- 文件/目录改名迁移记录；确认回收成功后清理记录；从程序移除目录保留记录，重新加载后可使用。

## 完整检查

| 命令 | 实际结果 | 日志 |
|---|---|---|
| npm run verify | 类型检查通过；57 文件、753 前端测试；81 lib + 2 bin + 9 real_fs = 92 Rust 测试通过 | verify-v004.txt |
| npm run test:e2e -- --workers=2 | 190 项通过，4.2 分钟 | edge-full-v004.txt |
| npx playwright test --config playwright.release.config.ts --workers=2 | 114 项通过，1.7 分钟；本轮 dist、Worker、字体及紧凑工具栏 | edge-release-v001.txt |
| pwsh -NoProfile -File scripts/test-native-verification.ps1 | 17 项通过；ApplicationLaunched=false，DesktopInputSent=false | native-script-v001.txt |
| npm run build:exe | 通过；Rust release 4 分 13 秒，复制与哈希检查通过 | build-exe-v004.txt |
| 根目录 / release EXE --verify-embedded-frontend | 两份均退出码 0，无 GUI | release-check-v001.txt |

## EXE 身份

最外层 `mdreader.exe` 为 **7,343,616 字节（约 7.00 MiB）**，与 `src-tauri/target/release/mdreader.exe` 相同。SHA-256：`926e7a3fbae92f4d86f9e14656544f5c23c081fe642fb0268f28a8358c8a57b4`。

`release-identity-v001.json` 保存两份 EXE 身份及本轮 dist 的 72 个文件逐项 SHA-256；`check-release.mjs` 可重复核对。构建仍有既有的 chunk 大于 500 kB、WebView 静态/动态导入和 MSVC linker stdout 提示，未隐藏或当作失败。

## 检查边界

浏览器使用内存工作区和无头 Edge；Rust 文件操作使用临时目录。检查未启动前台应用，未发送桌面输入，缓存保留。

专用 EXE 参数在实例转发和 WebView 初始化前退出，仅确认发布配置，不替代真实 GUI 显示或持续响应检查。原生目录选择、保存/覆盖对话框、实际 WebView2 PDF 回调本轮未实机验证；Windows 10/其他运行库、完整 WCAG AA 与跨机器性能仍保留原有检查缺口。

多窗口用同源无头页面验证读取最新存储及 storage 事件；localStorage 无跨窗口事务，同时写入仍可能覆盖。正文侧选择不跨重启持久保存，重开分屏明确默认预览。清理 WebView 数据会丢失书签和位置，EXE 不包含这些数据的备份。

## 审查与证据

独立只读源码审查已通过；实现与审查角色分开。过程中发现的菜单顺序、初始滚动/悬停竞争、跳转与恢复竞争、模式切换、旧渲染、图表布局及路径生命周期问题已修复并配套测试。早期失败日志保留在 `.agent-runs/2026-10-01-reading-library/`，不作为最终通过的证明。

最终产品源码和文档补丁保存为 `source-v005.patch`，身份见 `source-v005.json`；EXE 与 dist 的独立身份使用 `release-identity-v001.json`。前序 P1 发布记录保留历史结果，不充当本轮最新验收。
