# 阅读工作台 UI 改版验收

日期：2026-09-30。

## 设计参考与落地

| 参考资料 | 本轮应用 |
| --- | --- |
| [Material 3 官方主题教程](https://developer.android.com/codelabs/m3-design-theming) | 使用语义颜色区分导航、标签、工具栏和正文；蓝白、深色、纯白、暖纸共用布局与控件 |
| [Material 3 动效说明](https://m3.material.io/styles/motion/overview/how-it-works) | 视图指示器表达位置变化，按钮表达按下状态，搜索弹窗表达进入；使用 CSS 缓动实现，遵循减少动画设置 |
| [Apple 工具栏设计指南](https://developer.apple.com/design/human-interface-guidelines/toolbars) | 格式操作集中在左侧，文档视图和保存集中在右侧；采用统一的线条图标和紧凑按钮 |
| [Linear 界面改版说明](https://linear.app/now/behind-the-latest-design-refresh) | 降低边框和焦点装饰的视觉重量，统一侧栏与标签层次，突出常用搜索入口 |

本轮通过独立的 `reading-studio.css` 管理界面样式，排在基础样式后加载。阅读宽度、缩放和公式字体继续由原有阅读排版规则管理。

## 可见改动

- 宽窗口顶部中央增加搜索胶囊与 Ctrl P 提示；窄窗口自动收紧入口，保留按钮名称和键盘操作。
- 文件库和大纲显示实际目录数及标题数。新建、移除、重命名、删除、展开等操作采用本地 SVG 图标。
- 标签显示文档图标、未保存标记与独立关闭按钮，选中标签使用轻量胶囊；面板焦点边框降低强度。
- 加粗、斜体、下划线、链接改用紧凑图标按钮，名称与悬停提示保留；格式操作与编码、视图、保存仍在同一工具栏。
- 源码、分屏、预览之间增加滑动指示器；搜索弹窗包含文件路径、当前项、键盘提示和无结果引导，键盘选择会滚动到可见位置。
- 正文定位由整块描边改为细侧标；空文档面板展示文件图标与文件树、Ctrl+P 打开引导。
- 图标、字体和动效全部本地实现，没有新增依赖或远程资源。

## 验证

| 检查 | 结果 |
| --- | --- |
| `npm run verify` | TypeScript、510 项前端测试、77 项 Rust 测试全部通过 |
| `npm run test:e2e -- --workers=1` | 105 项 Edge 测试全部通过 |
| 新增 UI 检查 | 三种主题的中文报告、居中搜索、紧凑工具栏、搜索焦点与空状态、视图指示器、减少动画、分屏、800px/480px 窄窗口均通过 |
| 既有功能回归 | 标签拖拽排序与移动、预览双击编辑、上下角标、撤销重做、文字样式、编码、保存、页面宽度与 200% 缩放通过 |
| `npm run build:exe` | 内嵌前端验证通过，根目录 EXE 与 release 目录 EXE 的 SHA-256 一致 |
| `scripts/verify-release.ps1` | 1.870 秒后找到应用控件；10 秒后仍响应；重复启动保留 1 个应用实例 |
| `git diff --check` | 通过 |

根目录发布文件：`mdreader.exe`，大小 6,563,840 字节（6.26 MiB）。

SHA-256：`443ecfc64f4571625bcf3a70dacb4b2eaca34a7f6e6a307e297bd4038a913f35`。

原生启动检查的本地记录：`output/playwright/reading-studio/release-startup.json`。

## 可复现截图

运行 `npm run test:e2e -- e2e/reading-studio.spec.ts --workers=1` 后，截图保存在本地 `output/playwright/reading-studio/`：

- `workspace-light.png`、`workspace-dark.png`、`workspace-warm.png`：中文报告、公式、表格和多标签。
- `workspace-split.png`：两份文档并排阅读。
- `search-palette.png`：搜索入口、结果与键盘提示。
- `search-800.png`、`search-480.png`：窄窗口可达性。

截图和调研浏览器会话记录是本地验证产物，通过 `.gitignore` 排除。此次更新不清理缓存。
