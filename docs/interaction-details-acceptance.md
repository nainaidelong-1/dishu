# 交互细节与宽度选项验收

日期：2026-09-30。

后续的代码块轮廓与双击编辑修正见 [代码块轮廓验收](code-block-surfaces-acceptance.md)。

## 本次改动

- 删除页面宽度的铺满选项，只保留自适应与自定义。旧的 full 偏好读取为自适应，主题、缩放与自定义宽度数值保留。
- 删除预览右上角常驻的双击编辑提示；双击区块展开源码编辑继续可用。
- 代码块复制按钮立即显示复制中并禁用重复点击。写入剪贴板后显示勾选和已复制两秒；失败显示原因和重试复制，不会误报成功。
- 每个代码块独立保存反馈状态，全局通知更新不会重建工具条；切换文档后清理计时器和过期异步通知。
- 复制的是代码纯文本，保留中文、缩进、空行及结尾换行。Windows 的剪贴板可能将 LF 转为 CRLF，检查时只统一换行格式。

## 验证步骤

1. `npm run verify`：类型检查、组件与设置单测、Rust 和真实文件系统测试。
2. `npm run test:e2e -- --workers=1`：全部 Edge 回归；真实读取剪贴板比对代码，模拟等待、权限拒绝、不支持和重试。
3. `npm run build:exe`：嵌入前端并核对根目录 EXE 的 SHA-256。
4. `npm run test:e2e -- --config playwright.release.config.ts --workers=1`：构建后资源、复制反馈、页面外观和既有编辑功能。
5. 正常关闭 mdreader 后运行 `scripts/verify-release.ps1`：验证发布版启动、持续响应与单实例。
6. 在应用已启动时运行 `pwsh -STA -File scripts/verify-copy-feedback.ps1`：打开专用检查文档，触发原生按钮，比对 Windows 剪贴板与就地确认，检查两个宽度选项及提示移除；最后关闭检查标签并移除临时工作区。

## 本地截图

运行 `npm run test:e2e -- e2e/code-copy-feedback.spec.ts --workers=1` 后，截图位于 `output/playwright/code-copy/`：

- `copied.png`：就地复制成功反馈。
- `copy-failed.png`：失败原因与重试操作。
- `settings-two-width-modes.png`：仅剩两个页面宽度选项。

## 验证结果

| 检查 | 结果 |
| --- | --- |
| `npm run verify` | TypeScript、522 项前端测试（38 个文件）、77 项 Rust 测试全部通过 |
| 全部 Edge 回归 | 111 项通过 |
| 生产资源 Edge 回归 | 32 项通过，包含实际剪贴板写入和成功状态颜色 |
| `npm run build:exe` | 内嵌前端自检通过；根目录与 release EXE 哈希一致 |
| 原生启动检查 | 2.069 秒找到可操作控件；10 秒后仍响应；重复启动后保留 1 个实例 |
| 原生交互检查 | 真实剪贴板内容匹配；显示已复制；常驻提示与铺满选项均不存在，自适应与自定义均存在 |

UI Automation 的切换按钮使用 TogglePattern，设置入口使用 ExpandCollapsePattern；验证脚本等待 WebView2 处理焦点后再复制，避免辅助功能驱动中的焦点竞争。

根目录 `mdreader.exe`：6,564,864 字节（6.26 MiB）。

SHA-256：`3f2bb69ab1f7b2da1a12810b20b6af7f264f7f5953b0ef33690dc642f349e6bf`。

原生本地记录：`output/playwright/code-copy/release-startup.json` 与 `native-feedback.json`。截图及记录按现有规则忽略，不清理缓存。
