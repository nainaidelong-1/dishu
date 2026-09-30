# 连续工作台 UI 改版验收

日期：2026-09-30。对应 R-35 / R-44、spec D46。

## 可见改动

- 侧栏贴边，蓝白主题使用浅蓝导航，纯白、暖纸和深色同步采用中性层次。
- 活动标签与工具栏/正文连成同一表面，取消外层面板和正文的重复卡片边框。
- 顶栏 48px、宽屏文档工具栏约 40px；原生视图下拉约 108px，编码和保存可达。窄面板可换行。
- 图标功能提示在停留 220ms 或键盘聚焦后出现，包含适用的快捷键；提示可移入继续阅读，点击、Esc、滚动、失焦和窗口调整后收起，不常驻正文。
- 快速打开显示文件名和所在路径，鼠标高亮与键盘 Enter 同步；选中大纲的文字与背景明确配对。

## 设计调研

- [Linear：Behind the latest design refresh](https://linear.app/now/behind-the-latest-design-refresh)：借鉴其统一导航、标签与内容层次，减少装饰噪声。
- [Material 3：Tooltips](https://m3.material.io/components/tooltips/overview)：参考以短提示解释图标功能的交互形式。
- [Apple：Motion](https://developer.apple.com/design/human-interface-guidelines/motion)：延续清晰状态变化和减少动画支持。

以上为设计参考，不引入远程字体、组件库或动画依赖。

## 验证与证据

| 检查 | 本轮实际结果 |
| --- | --- |
| 类型、全量前端与 Rust | `npm run verify` 通过：585 项前端测试（44 个文件），77 项 Rust 测试（66 lib、2 bin、9 真实文件系统） |
| 完整 Edge 回归 | 167 项通过，使用本机 Edge 无头运行，覆盖既有编辑、保存、公式、预览编辑、标签拖拽、分屏和右键菜单 |
| 新增工作台用例 | 14 项，纳入完整与生产回归；检查四种主题的选中大纲正常/悬停对比度 ≥ 4.5:1、平面层次、活动标签衔接、宽窄布局、分屏聚焦、提示时序与清理、键盘、触屏和减少动画 |
| 生产资源 Edge | 88 项通过，加载正式 dist 的 Worker、字体、样式与新提示逻辑 |
| 发布构建与根目录副本 | Tauri `custom-protocol` 发布构建、内嵌前端自检、根目录副本 SHA-256 核对通过；EXE 6,573,056 字节（6.27 MiB） |
| 最终 EXE 启动 | 2.686 秒找到可操作控件；10 秒后响应；重复启动保持 1 个实例；本次主进程工作集 27.0 MiB |
| 最终 EXE 真实复制与控件 | 原生复制脚本通过：剪贴板内容匹配、就地已复制提示、CRLF 状态、编码/保存控件、源码/分屏/预览键盘选择；常驻提示和铺满选项均不存在 |
| 最终 EXE 原生菜单 | 菜单、导航入口、路径复制、根目录移除语义、视图同步、窗口分离及源窗口去重的功能断言通过；随后 `finally` 收起专用验收文件夹时，按钮超出可视区域，清理失败，整脚本退出失败 |
| 原生验收脚本后台检查 | `test-native-verification.ps1` 的 17 项检查全部通过，退出码 0；`DesktopInputSent=false`、`ApplicationLaunched=false`，只解析脚本和使用模拟 UIA 控件 |

原生菜单清理已改为精确名称的 `InvokePattern` 调用，不要求按钮可见，不滚动、不发送桌面输入。
脚本通过“快速打开”控件识别真正的应用窗口；只在候选子窗口包含专用验收标签后接管，保护源窗口，
子窗口含用户标签时只关闭验收标签。复制脚本也精确关闭验收标签，两份脚本均在 `finally` 完成后才输出成功 JSON。

17 项后台检查覆盖三份脚本语法、离屏调用、禁用/不支持/名称不符时拒绝、源窗口保护、非验收窗口保护、
纯验收子窗口正常关闭、混合窗口只关验收标签、缺少标签关闭按钮或窗口模式时拒绝、两份脚本结果输出顺序、
接管前确认验收标签及清理函数不得发送桌面输入。此结果验证脚本逻辑，不替代真实窗口的整脚本运行。
修正后的原生整脚本尚未重新执行，现有 `native-menus.json` 是旧脚本在清理失败前输出的功能记录，不能作为整脚本通过的证据。
用户随后要求测试尽量不弹窗影响工作，本轮停止新增前台原生验收；后续回归默认使用无头 Edge。

最终发布 SHA-256：`2a52c55124189ff04079354894ac10e960f3c6a734387000e6176e38594a2fca`。
主 JS 1,937.39 KB（gzip 616.94 KB）；CSS 126.06 KB（gzip 25.83 KB）。本轮未增加字体、组件或动画依赖；
构建仍提示主 chunk 体积等既有警告。

实际结果位于 `output/playwright/workbench-ui/`：

- `workspace-light.png`、`workspace-white.png`、`workspace-dark.png`：三种主题的连续导航与正文表面。
- `settings-hover-help.png`：设置图标的停留提示。
- `search-palette.png`：快速打开的文件名/路径层次与选中反馈。
- `release-startup.json`、`native-copy-feedback.json`：最终 EXE 的启动及真实剪贴板结果。
- `native-script-background.json`：17 项无界面脚本检查结果。
- `native-menus.json`：上述原生菜单功能记录，须结合脚本清理失败的限制阅读。

截图由真实浏览器界面生成，使用内存样本文档；暖纸主题有自动检查，未单独保存工作台截图。
Windows 启动与文件/剪贴板检查单独记录，启动时间和工作集仅描述本机本次运行。

可复现的后台命令：`npm run verify`、`npx playwright test --workers=1`、
`npx playwright test --config playwright.release.config.ts --workers=1`、
`pwsh -NoProfile -File scripts/test-native-verification.ps1`。
发布命令为 `npm run build:exe`，覆盖前应正常关闭旧程序并保存文档。
原生 `verify-release.ps1`、`verify-copy-feedback.ps1`、`verify-context-menus.ps1` 会打开窗口或切换前台，
仅在允许占用前台的验收时段运行；菜单整脚本仍待该时段重跑。

## 手动检查步骤

以下由用户自行检查，或在允许占用前台的验收时段执行。

1. 打开根目录 `mdreader.exe`，加载任意 Markdown 文档；确认标签与工具栏连贯，正文没有嵌套卡片边框。
2. 在设置中选择纯白、蓝白、暖纸和深色；检查文件树和选中大纲的可读性。
3. 停留在加粗、设置等图标，查看功能提示；移到提示上可继续阅读，移开或按 Esc 收起。
4. 点击视图下拉选择源码/分屏/预览；拖动标签、分屏打开另一个文档，检查状态独立和工具可达。
5. Ctrl+P 打开快速面板，鼠标移到文件后按 Enter，确认打开对应文件；Esc 可退出。
6. 编辑、保存、复制代码；确认状态反馈与真实复制结果，正常退出后再打开。

## 保留边界

本轮本机布局、对比度与输入方式检查不等于完整无障碍认证或跨机器性能测量；不清理缓存，不改变用户文档、字体与页面设置。
