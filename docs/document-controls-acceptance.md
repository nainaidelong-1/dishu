# 文档控制区与换行信息验收

日期：2026-09-30。对应 R-13 / R-14 / R-30 / R-44，决策 D44 / D45。

## 改动与含义

- 编码下拉使用浅色表面和明确箭头，仍支持键盘选择五种编码；非 UTF-8 提示与保存后转换规则保留。
- 按后续要求，源码 / 分屏 / 预览改为主题色原生下拉，仅显示当前模式、图标和箭头，固定约 108px 宽，比三个并排按钮约节省 90px。保留方向键、Home/End、Ctrl+\\、右键操作和每份文档的独立模式；鼠标悬停和按压有反馈，系统减少动画实时生效。
- 保存动作与已保存状态使用不同颜色、图标和文字；按钮宽度固定，状态变化不挤动其他控件。
- 顶部移除「行尾 LF」，底部显示「换行：LF」或「换行：CRLF」。LF 是一个换行字符，CRLF 是回车加换行，后者常见于 Windows 文件。它与 UTF-8 编码各自独立；保存保留原换行格式。
- 换行信息有中文悬停解释；状态栏跟随聚焦文档，空面板不显示上一份文件路径、保存状态或换行格式。

## 检查步骤与结果

| 检查 | 实际结果 |
| --- | --- |
| 组件与 App 定向单元测试 | 48 项通过，含单个视图下拉、模式与图标同步、非 Markdown 选项受限及空面板状态 |
| 真实 Edge 定向 UI 检查 | 31 项通过；覆盖三主题、对比度至少 4.5:1、工具栏高度不超过 44px、480px/800px 窄窗口、键盘操作与快捷键同步、双面板模式及恢复、编码保存后重开与稳定宽度 |
| 类型、全部前端与 Rust | 类型检查通过；573 项前端测试（43 个文件）与 77 项 Rust 测试全部通过 |
| 全量 Edge | 153 项全部通过，包含已有编辑保存、公式、双击编辑、标签拖拽、分屏和右键菜单 |
| 生产资源 Edge | 74 项全部通过，加载正式 dist 资源，包含 Worker、公式、标签恢复和新版下拉键盘操作 |
| EXE 与内嵌资源 | 发布构建与内嵌前端自检通过；根目录已替换，SHA-256 与 release 一致 |
| Windows 原生启动 | 3.782 秒找到可操作控件，10 秒后响应，重复启动保持一个实例 |
| Windows 原生 CRLF、下拉与复制 | CRLF 状态可见；真实键盘依次选择源码、分屏、预览，ValuePattern 值逐项匹配；编码和已保存控件可见；真实剪贴板内容及就地复制反馈通过 |
| Windows 原生右键及窗口操作 | 导航、标签、文件树与预览菜单通过；右键切到源码后下拉值同步；路径复制、窗口分离和源窗口去重通过 |

可复现命令：`npm run verify`、`npx playwright test --workers=1`、`npm run build:exe`、`npx playwright test --config playwright.release.config.ts --workers=1`、`pwsh -NoProfile -File scripts/verify-release.ps1`、`pwsh -STA -NoProfile -File scripts/verify-copy-feedback.ps1`、`pwsh -STA -NoProfile -File scripts/verify-context-menus.ps1`。

## 实际截图与证据

截图位于忽略目录 `output/playwright/document-controls/`：`controls-white.png`、`controls-light.png`、`controls-dark.png` 与三主题 `workspace-*.png`。截图来自实际应用前端，未使用设计稿替代。

上一轮候选版（`5d3d258`）因正在运行的旧实例占用而未替换根目录。本轮在「已关闭」确认后已交付视图下拉版：根目录 `mdreader.exe`，6,572,032 字节（6.27 MiB），SHA-256：`959aac84583c14ce6cb4813e2f3cfd15a5f47e673b8fdd34bb5ed3157cca1f2d`，与 `src-tauri/target/release/mdreader.exe` 一致。

原生脚本只操作专用验收文件，完成后关闭该标签及测试分离窗口、从程序中移除临时验收工作区，保留磁盘文件与其他文档。证据保存于截图目录的 `release-startup.json`、`native-copy-feedback.json` 和 `native-menus.json`。

WebView2 的辅助功能树将「换行：」与「CRLF」拆成两段文字，原生脚本在同一状态分组内检查两者；视图模式从实际 ValuePattern 读取，逐项确认键盘结果。启动耗时来自本机本次运行。

本次未使用 Computer Use 插件，未清理缓存。完整 AA 审计和跨机器启动性能认证仍属于已有缺口。
