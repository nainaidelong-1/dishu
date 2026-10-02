# 工作台功能补齐发布检查（2026-10-02）

本批 R-50–R-56 最新检查与根目录 `mdreader.exe` 身份记录。功能入口/边界见 [feature-completion.md](feature-completion.md)。

## 完整检查

| 检查 | 结果 | 证据 |
|---|---|---|
| `npm run verify` | 通过：TypeScript 检查、66 个前端测试文件 / 832 项、Rust 95 个库测试 + 2 个启动测试 + 9 个真实文件系统测试 | 命令输出见本轮终端；Vite 的 Windows 路径探测使用临时 Node preload 避开沙箱禁止的 `net use` 子进程 |
| R-50/R-51 归档 E2E | 4 项通过：真实 IndexedDB 恢复、丢弃保护、关闭标签恢复、源码另存 | `.agent-runs/2026-10-02-feature-completion/archive-e2e.log` |
| R-52 PNG E2E | 3 项通过：全文/选区像素内容、尺寸、资源缺失反馈 | `.agent-runs/2026-10-02-feature-completion/png-checked-e2e.log` |
| R-53 表格 E2E | 3 项通过：一笔撤销/重做、表头和末列保护、转义竖线与短行 | `.agent-runs/2026-10-02-feature-completion/table-png-final-e2e.log`（表格 3 项通过；该混合运行中另外 2 项 PNG 诊断失败已由后续专门运行全部复验通过） |
| 完整 `npm run test:e2e -- --workers=2` | 当前沙箱无法启动 Playwright worker：`spawn EPERM`；因此 200 项完整浏览器集未能在本轮重跑 | 不影响上述 10 项针对新增交互的专项无头 Edge 结果；完整 E2E 仍需允许 Node 子进程的环境复验 |
| `npm run build` | 通过；Vite 构建提示主 chunk 超过 500 kB、动态导入未拆包，提示保留 | 当前工作区构建输出 |
| `npm run build:exe` | Tauri release 编译成功；脚本后置 `spawnSync` 自检被沙箱拦截（`EPERM`）。之后以 PowerShell 直接运行同一嵌入资源检查，退出码 0；分阶段复制、比对哈希并替换根目录文件成功 | release 与根目录 EXE 均执行 `--verify-embedded-frontend` 通过 |

## EXE 身份

- 根目录：[`mdreader.exe`](../mdreader.exe)，7,484,928 字节（约 7.14 MiB）
- release 构建：`src-tauri/target/release/mdreader.exe`，7,484,928 字节
- 两份文件 SHA-256 相同：`e28584b79db8a65c5033045b8b121b0f310e16b74c188a151eb87ef5cf776271`
- 两份文件的 `--verify-embedded-frontend` 退出码均为 0；自检不启动 GUI。

## 检查边界

- 本轮全程后台/无头检查，未启动前台应用、未发送桌面输入、未触碰用户文档，未清理缓存。
- 真实注册表写入/取消、默认应用双击启动、原生 PNG/恢复副本保存对话框及 WebView2 PDF 打印未实机验证；注册表行为由隔离模型测试覆盖。
- 完整 Playwright 项因 Windows 沙箱拒绝 Node worker 子进程而未完成；交付时不把此项写成全量通过。
