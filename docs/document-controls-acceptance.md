# 文档控制区与换行信息验收

日期：2026-09-30。对应 R-14 / R-30 / R-44，决策 D44。

## 改动与含义

- 编码下拉使用浅色表面和明确箭头，仍支持键盘选择五种编码；非 UTF-8 提示与保存后转换规则保留。
- 源码 / 分屏 / 预览使用主题色填充滑块，切换时滑动，鼠标悬停和按压有反馈；系统减少动画实时生效。
- 保存动作与已保存状态使用不同颜色、图标和文字；按钮宽度固定，状态变化不挤动其他控件。
- 顶部移除「行尾 LF」，底部显示「换行：LF」或「换行：CRLF」。LF 是一个换行字符，CRLF 是回车加换行，后者常见于 Windows 文件。它与 UTF-8 编码各自独立；保存保留原换行格式。
- 换行信息有中文悬停解释；状态栏跟随聚焦文档，空面板不显示上一份文件路径、保存状态或换行格式。

## 检查步骤与结果

| 检查 | 实际结果 |
| --- | --- |
| 组件与 App 定向单元测试 | 50 项通过，含换行解释、空面板状态、保存状态与编码禁用语义 |
| 真实 Edge 定向 UI 检查 | 29 项通过；覆盖三主题、对比度至少 4.5:1、工具栏高度不超过 44px、480px/800px 窄窗口、原生编码键盘操作、保存后重开与状态切换宽度 |
| 类型、全部前端与 Rust | 类型检查通过；571 项前端测试（43 个文件）与 77 项 Rust 测试全部通过 |
| 全量 Edge | 151 项全部通过，包含已有编辑保存、公式、双击编辑、标签拖拽、分屏和右键菜单 |
| 生产资源 Edge | 72 项全部通过，加载正式构建的 dist 资源，包含三主题控制区与编码保存检查 |
| EXE 与内嵌资源 | 正式 release EXE 已构建，内嵌前端自检通过；当前实例仍占用根目录 EXE，替换等待正常关闭 |
| Windows 原生启动、CRLF 与复制 | 等待根目录替换后运行，尚未把新增检查标成通过 |

可复现命令：`npm run verify`、`npx playwright test --workers=1`、`npm run build:exe`、`npx playwright test --config playwright.release.config.ts --workers=1`、`pwsh -NoProfile -File scripts/verify-release.ps1`、`pwsh -STA -NoProfile -File scripts/verify-copy-feedback.ps1`。

## 实际截图与证据

截图位于忽略目录 `output/playwright/document-controls/`：`controls-white.png`、`controls-light.png`、`controls-dark.png` 与三主题 `workspace-*.png`。截图来自实际应用前端，未使用设计稿替代。

待交付的 release EXE：`src-tauri/target/release/mdreader.exe`，6,572,032 字节（6.27 MiB），SHA-256：`cfc7b1f5014e9a55e580ff092121c37d26e7de0d25cb3682fa54a56b972e0ae9`。根目录 `mdreader.exe` 尚为上一版，未宣称替换完成。

原生脚本只操作专用验收文件。正常关闭当前实例并完成替换后，将补充根目录哈希与实际启动、CRLF 状态和复制检查结果。

本次未使用 Computer Use 插件，未清理缓存。完整 AA 审计和跨机器启动性能认证仍属于已有缺口。
