# 动态界面改版验收（R-44）

日期：2026-09-30。

本文记录前序动态界面版本的实际结果。后续已将深蓝导航卡片、独立标签选中表面和嵌套正文卡片
改为连续工作台；当前外观、测试数量、最终 EXE 与原生检查限制见
[`workbench-ui-acceptance.md`](workbench-ui-acceptance.md)。下文保留历史证据，不代表当前发布版本。

当前后台检查另有 `pwsh -NoProfile -File scripts/test-native-verification.ps1`，17 项通过，
不启动应用、不发送桌面输入；修正后原生前台整脚本的重跑限制见工作台验收。

## 调研与采用方式

| 官方资料 | 本轮实现 |
| --- | --- |
| [Material 3 动效系统](https://m3.material.io/styles/motion/overview/how-it-works)与[交互状态](https://m3.material.io/foundations/interaction/states/overview) | 区分空间变化与颜色反馈；滑动指示器、弹窗过渡、轻微悬停位移与按压反馈。采用 CSS 缓动近似弹性感，没有增加物理动画库 |
| [Apple 动效指南](https://developer.apple.com/design/human-interface-guidelines/motion)与[材料指南](https://developer.apple.com/design/human-interface-guidelines/materials) | 短促、跟随操作的反馈；导航/控制层与文档层具有不同深度；动态效果只在交互期间出现，系统减少动态效果实时生效 |
| [Linear 官方改版说明](https://linear.app/now/behind-the-latest-design-refresh) | 用表面与间距代替密集边框；减少顶部按钮视觉重量，突出文件库与主文档 |
| [Motion 悬停交互指南](https://motion.dev/docs/react-hover-animation) | 区分实际鼠标与触摸输入，减少粘滞悬停；只借鉴处理原则，不添加 Motion 依赖 |

Material 页面需要 JavaScript，调研使用独立 Playwright Edge 会话读取完整页面；Apple 文档读取官网提供的结构化数据。没有使用 Computer Use 插件。

## 可见与可操作改动

- 蓝白主题使用深蓝导航卡片与白色文档区。纯白、暖纸和深色继续使用自己的配色。
- 文件库标题采用图标与目录计数，增加直接搜索入口；文件行、图标和大纲在悬停时轻微移动，当前文件保留明确标记。
- 顶部搜索胶囊更醒目，视图与设置改为紧凑图标入口；文档操作继续在同一行，常见宽窗口的工具栏不超过 44px。
- 标签采用完整的选中表面与短下划线；悬停有位移和图标反馈，关闭按钮有独立状态；原有跟随拖拽与分屏沿用。
- 鼠标光晕在控件内跟随真实位置，移出、滚动、点击或失焦即清理。按住鼠标拖动、禁用控件和触屏不跟随。
- 设置按主题、阅读排版、编辑偏好分区；五种主题有文档缩略图，悬停上浮，选中有勾选；滑杆填充比例与实际值一致。
- 空文档面板增加可悬停的页面插画、“快速打开文件”和“选择文件夹”按钮；快速打开路由至当前面板。
- 正文不做位移与光晕，只在可编辑区块上显示很轻的背景反馈；没有恢复已删除的常驻提示。

## 性能与可访问性

`surfaceMotion.ts` 使用一个委托监听器和每帧一次更新，直接写 CSS 坐标变量；同一帧的鼠标事件合并，不逐次测量、不用 React 重渲染。卸载取消待执行帧并移除监听器。

系统 `prefers-reduced-motion` 改变时立即停止跟随光晕；减少动画模式关闭悬停位移、图标变化与进入动画，保留选中、悬停颜色和键盘焦点。窄窗口设置使用窗口定位与高度内滚动。

## 检查步骤与实际结果

| 检查 | 实际结果 |
| --- | --- |
| 新界面、右键菜单与响应式布局定向 Edge 检查 | 32 项通过；修正设置越界、减少动画规则、菜单动画定位，以及文件行悬停挤出滚动条的问题 |
| 类型 / 全量前端 / Rust | 类型检查通过；564 项前端测试（42 个文件）与 77 项 Rust 测试通过 |
| 全量 Edge 回归 | 145 项通过，包含既有编辑、保存、公式、预览编辑、拖拽分屏和右键菜单 |
| 正式 EXE、内嵌资源及根目录复制 | 发布构建与内嵌前端自检通过；根目录与 release 的 SHA-256 一致；EXE 6,571,520 字节（6.27 MiB） |
| 生产资源 Edge 回归 | 66 项通过，实际加载 dist 的 Worker、字体、样式与指针反馈逻辑 |
| Windows 原生启动、复制及菜单 | 3.149 秒找到可操作控件，10 秒后响应，重复启动 1 个实例；真实菜单、路径复制、窗口分离/去重、剪贴板内容与就地反馈均通过 |

可复现命令：`npm run verify`、`npx playwright test --workers=1`、`npm run build:exe`、`npx playwright test --config playwright.release.config.ts --workers=1`、`pwsh -NoProfile -File scripts/verify-release.ps1`。原生菜单与复制使用仓库已有验收脚本，只操作专用验收文档。

发布 EXE SHA-256：`7f57d482ed5e4806a8948eb1682642a2c04e5f3fac984c016214b34b56cdfb60`。主 JS 1,932.09 KB（gzip 615.36 KB），相对上版未增加动画或字体依赖。构建仍提示既有主 chunk 体积、Tauri 动态导入和应用标识符警告。

原生结果保存于同一截图目录的 `release-startup.json`、`native-menus.json`、`native-copy-feedback.json`。启动时间来自本机本次运行，不作为跨机器冷启动指标认证。

本地截图位于忽略目录 `output/playwright/expressive-ui/`：`before-light.png`、四种主题的 `workspace-*.png`、`navigation-hover.png`、`appearance-panel.png`、`empty-split-panel.png`、`compact-480.png`、`compact-800.png`。截图不代替操作验收。

本轮不清理缓存，未改动用户文档内容。所有图标、样式和动画离线可用。完整 AA、跨机器性能认证仍按原 P0 缺口记录，本次只报告实际检查范围。
