# mdreader

一个**本地运行的 Markdown 编辑器**：把"打开一个文件夹"当作"打开一个项目文档工作区"，
用来浏览并直接编辑代码库/文档仓库里的 `.md` 文件。

- 技术栈：**Tauri 2 + React + TypeScript + Vite + CodeMirror 6**（源码编辑）+
  **remark / rehype + rehype-sanitize**（Markdown 渲染，全部本地打包，无 CDN）
- 需求基线：**[`docs/requirements.md`](docs/requirements.md)**（当前 v0.18）
- P0 功能清单、快捷键及检查步骤：[`docs/p0-acceptance.md`](docs/p0-acceptance.md)
- 决策轨迹与实现记录：**[`docs/spec.md`](docs/spec.md)**（活文档，与代码改动同步更新）
- 当前状态：**P0 主链路 + Markdown 渲染预览 + 视觉系统 + CodeMirror 6 编辑器已就位**
  - 打开工作区 → 文件树 → 打开文件 → 编辑 → 保存 → 冲突保护
  - **源码 / 分屏 / 预览**三态视图，默认分屏；源码有语法高亮、行号、当前行高亮、
    撤销重做、`Ctrl+F` 查找面板
  - 预览：标题、列表、代码块（含高亮）、链接、表格、任务列表、删除线、引用均已渲染，
    渲染结果经过白名单净化

> 需求文档是唯一的需求来源。所有开发改动须遵守根目录 [`AGENTS.md`](AGENTS.md) 的两条硬规则：
> 每次改动建对应 commit；每次改动配套测试，交付前测试与验证全部通过。

---

## 环境要求

本机实测通过的版本（2026-09-14）：

| 组件 | 版本 | 说明 |
|---|---|---|
| Node.js | **v24.14.1** | 见下方"注意两套 Node" |
| npm | 11.11.0 | 随 Node 安装 |
| Rust | **1.98.1**（rustc / cargo 同版本） | 工具链 `stable-x86_64-pc-windows-msvc` |
| rustup | 1.29.1 | Rust 工具链管理器 |
| WebView2 运行时 | 153.0.4234.32 | Tauri 的运行时依赖，Windows 通常已预装 |
| MSVC C++ 生成工具 | Visual Studio 2022 Community | Rust 在 Windows 上的链接器依赖 |
| Tauri CLI | 2.11.4 | 由 `package.json` 的 devDependency 提供 |
| Vite | 8.3.0 | |
| React | 19.3.0 | |
| TypeScript | 6.0.3 | |

**Rust 工具链自检**：仓库提供了自检脚本，可随时确认环境是否完整——默认只检查、不安装：

```
scripts\setup-tauri-toolchain.bat
```

缺 Rust 时加参数安装（用户级，不需要管理员权限；默认走清华镜像）：

```
scripts\setup-tauri-toolchain.bat -Install
```

### 注意两套 Node

本机同时存在两个 Node，**必须固定用其中一套**，混用会导致依赖安装位置错乱：

| 位置 | 版本 | 用途 |
|---|---|---|
| `D:\Program Files\nodejs` | v24.14.1 | **本项目采用这一套**（在系统 PATH 中，普通终端里 `node` 即指向它） |
| `C:\Users\86159\.workbuddy\binaries\node` | v22.22.2 | WorkBuddy 内部使用，本项目不用 |

上面表格中的版本号均基于系统 Node v24.14.1 采集。

---

## 快速开始

```bash
npm install          # 安装前端依赖（约 27 个包）
npm run tauri dev    # 开发模式：启动 Vite 开发服务器 + 打开应用窗口
```

其他命令：

```bash
npm run dev          # 只起前端开发服务器（在浏览器里调前端时用）
npm run build        # 只构建前端产物到 dist/（tsc 类型检查 + vite build）
npm run build:exe    # 构建自包含发布版，并复制到项目根目录 mdreader.exe
npm run tauri build -- --features custom-protocol  # 打包发布版安装包
```

**交付给用户的 EXE 请用 `npm run build:exe` 构建**。该命令通过 Tauri 发布构建嵌入 `dist/` 前端资源，
运行二进制内的发布模式检查，再复制到项目根目录并核对 SHA-256。单独运行 `cargo build --release`
不会先刷新前端文件，因此不用于更新根目录的交付 EXE。

打开右上角「设置 → 外观与页面」，可一键选择跟随系统、纯白、蓝白、暖纸或深色主题。
页面宽度支持自适应和自定义滑杆；旧的铺满设置自动读取为自适应。页面缩放支持 50%–200%，可用滑杆、加减按钮调节，
或点击「100%」恢复。缩放只调整文档页面，工具栏大小保持稳定。所有外观与页面设置自动保存。

文档格式按钮与编码、视图切换、保存共用一条工具栏；文件名和未保存标记显示在上方标签页中。
宽窗口仅占一行，窄面板自动换行，保留更多空间显示正文。

编码与视图切换均采用紧凑原生下拉；视图入口显示当前模式、图标与箭头，可选择源码、分屏或预览，支持键盘与 Ctrl+\\ 快捷键。「保存 / 已保存」状态可见且按钮宽度稳定。底部「换行：LF / CRLF」显示聚焦文档的换行格式，悬停可查看中文解释；保存保留原格式，空面板不残留上一份文档信息。验收见 [`docs/document-controls-acceptance.md`](docs/document-controls-acceptance.md)。

复制代码按钮会就地显示复制中、已复制或失败重试；标题栏与代码正文使用连续圆角。预览不再显示常驻双击编辑提示，双击编辑功能继续保留。最新验收见 [`docs/code-block-surfaces-acceptance.md`](docs/code-block-surfaces-acceptance.md)。

右键导航栏标题或侧栏空白处可快速打开、添加文件夹、切换大纲、过滤文件和排序；右键标签栏空白处可管理面板与分屏。右键标签可关闭当前/其他/右侧标签、移到分屏或新窗口；右键文件树可打开、新建、重命名、复制路径或确认回收。右键工作区根目录的「从程序中移除」只停止加载，不动磁盘文件夹。源码和预览菜单提供选区复制、撤销/重做、视图切换、保存；预览还可选择「编辑此区块」修改段落或公式源码。菜单支持 Shift+F10、方向键和 Esc。验收见 [`docs/context-menus-acceptance.md`](docs/context-menus-acceptance.md)。

界面采用连续工作台：浅蓝或中性导航、与正文接续的文档标签、紧凑单行工具栏；正文取消嵌套卡片边框。鼠标经过控件时有跟随光晕、图标变化、轻微位移和按压反馈；图标停留或键盘聚焦后显示功能提示，点击和滚动后收起。快速打开区分文件名与所在路径，鼠标和键盘选中同步。正文保持稳定，系统「减少动态效果」实时生效。调研依据与实际截图见 [`docs/workbench-ui-acceptance.md`](docs/workbench-ui-acceptance.md)，前序动效验收见 [`docs/expressive-ui-acceptance.md`](docs/expressive-ui-acceptance.md)。

**首次构建耗时参考**（2026-09-14 实测）：`cargo` 需拉取并编译 Tauri 整棵依赖树，
`cargo build` 约 **9 分 35 秒**；之后增量编译只需数秒。`src-tauri/target` 首次即约 **3 GB**（已被 git 忽略）。

---

## 测试

项目已建立测试基线（对应需求文档 NFR-08）。

```bash
npm run typecheck   # TypeScript 类型检查（tsc --noEmit）
npm run test        # 前端单元测试（Vitest + jsdom），一次跑完退出
npm run test:watch  # 前端单元测试（监听模式，开发时用）
npm run test:rust   # Rust 单元测试（cargo test）
npm run test:e2e    # 端到端测试（Playwright）
npm run verify      # typecheck + 前端单元测试 + Rust 测试，交付前的合并闸口
pwsh -NoProfile -File scripts/test-native-verification.ps1  # 17 项原生验收脚本检查，不启动应用或发送桌面输入
```

> `npm run test:rust` 与 `npm run verify` 需要 `cargo` 在 PATH 中
> （Rust 工具链位于 `C:\Users\86159\.cargo\bin`）。

**当前状态**（2026-09-30 实测）：

| 类型 | 工具 | 用例数 | 结果 |
|---|---|---|---|
| 类型检查 | tsc | — | 通过 |
| 前端单元测试 | Vitest + jsdom + Testing Library | **585**（44 个文件，含真 CodeMirror） | 全绿 |
| Rust 单元测试 | cargo test（lib + bin） | **68**（66 lib + 2 bin） | 全绿；有既有命名警告 |
| Rust 集成测试 | cargo test --test real_fs | **9** | 全绿 |
| 端到端 | Playwright（本机 Edge，无头） | **167** | 全部通过，包含连续工作台、四种主题对比度、提示时序、键盘与触屏 |
| 前端构建 | npm run build（tsc + vite build） | 主 JS 1,937.39 KB（gzip 616.94 KB）；CSS 126.06 KB（gzip 25.83 KB） | 通过；Vite 提示主 chunk 超过 500 KB |
| 生产资源验收 | Playwright release 配置 | **88** | 全部通过，加载正式 dist 的 Worker、字体与样式，包含工作台布局、功能提示及既有编辑和渲染回归 |
| Windows 原生启动与复制 | 辅助功能树 + 发布脚本 | — | 最终根目录 EXE 2.686 秒找到控件、10 秒后响应、重复启动 1 个实例；真实复制、就地确认、CRLF 状态及三种视图键盘选择通过 |
| 原生验收脚本后台检查 | PowerShell 解析 + 模拟 UIA 控件 | **17** | 全部通过，退出码 0；未启动应用或发送桌面输入，覆盖离屏清理、精确名称、源窗口/用户标签保护和成功结果输出顺序 |
| Windows 原生菜单脚本 | 专用验收文件 + 原生菜单 | — | 上次菜单、路径复制、窗口分离等功能断言通过，随后清理失败导致整脚本退出失败；清理逻辑已修正并通过上述后台检查。按用户要求避免弹窗，修正后的前台整脚本尚未重跑；详见工作台验收 |

最终根目录 `mdreader.exe` 为 6,573,056 字节（6.27 MiB），SHA-256 为
`2a52c55124189ff04079354894ac10e960f3c6a734387000e6176e38594a2fca`，与发布产物一致。
本轮实际截图、原生结果和检查范围见 [`docs/workbench-ui-acceptance.md`](docs/workbench-ui-acceptance.md)。

后续自动回归默认使用无头 Edge。原生脚本会拉起应用、操作鼠标和切换窗口，须在允许占用前台的验收时段执行；
本轮收到「尽量不要弹窗影响正常工作」要求后，停止新增前台检查。

前端测试中，有 **14 例是文档一致性检查**（`src/docs.test.ts`）：它会验证文档自称的版本号与变更记录对应、
需求编号无缺号、`spec.md` 的决策编号连续、**第 7 节的缺口披露未被删除**，以及 README 列出了测试命令。
换句话说，本文档与 `docs/` 下的两份文档不是"写完就算"，而是有测试盯着的。

单元测试对编辑器采用**两层策略**：`EditorPane` / `App` 层用同接口的替身（编辑器内核在 jsdom 起不来），
`SourceEditor.test.tsx` 则在 jsdom 里跑**真 CodeMirror**（stub 掉 ResizeObserver），
验证"受控状态机 × 非受控编辑器"的两条粘合规则：文档变化往上抛、外部替换不打断光标。
`markdown/sourceRanges.test.ts` 覆盖 R-40 的精准映射；R-41 由预览源码编辑、CodeMirror 撤销历史测试和真实 Edge 用例覆盖；R-42 由文档布局/工作区单测和 Edge 标签分屏用例覆盖。

端到端包含完整主链路（编辑 → 保存 → 换文件再回来，内容确为保存后的版本），
以及渲染与视觉两类断言：标题/强调确实渲染成元素、原文记号不露出、视图三态切换、
代码块语言类名、表格外层滚动容器与表头吸顶、远程图片不发起任何请求、R-40 双向选中半句话、
R-41 在真实 Edge 中从预览展开标题/列表/引用/表格单元格/代码块源码编辑，验证撤销/重做跨视图与标签保留、
CodeMirror 的行号槽与 Markdown 语法着色、`Ctrl+F` 搜索面板、R-42 标签拖动排序/跨面板移动/边缘分屏、多标签草稿保留/去重、点击面板后的文件路由和布局恢复，
预览正文字号与代码块圆角、暗色主题下正文对比度 ≥ 4.5:1。

### 浏览器预览模式

界面在**检测不到 Tauri 运行时时**会自动落到"浏览器预览模式"，用内存实现驱动同一套界面逻辑，
并在顶栏显式标注"数据仅存于内存"。这不是为了发布，而是为了让主链路能在真实浏览器里被自动化测试覆盖
（真正的外壳级端到端需要 `tauri-driver`，属 P1）。

因此直接 `npm run dev` 在浏览器里打开也能操作，但**不会碰任何真实文件**。

> ⚠️ **外壳层已验证到哪一步**（2026-09-15）：
> 应用窗口**已首次启动并渲染成功**（页面加载、React 挂载、界面渲染、退出干净均有实测证据）。
> 但**本项目自己的 12 个 storage command 一次都没被真正调用过**——
> 启动阶段界面不发任何命令，原生对话框只验证了"弹出"与"取消"两个分支，
> **选中目录后的成功路径（`open_workspace` → `list_directory` → 文件树）尚未跑过**。
> 详见 [`docs/spec.md`](docs/spec.md) 第 7.1 / 7.2 节。
>
> 另有一处环境坑值得知道：从 WorkBuddy 的命令沙箱内启动本应用会**黑屏**
> （Chromium 子进程沙箱在该沙箱内无法初始化）。需求方自己启动不受影响；根因见 spec 决策 D21。

**几个刻意的取舍**

- **端到端不下载浏览器**：`playwright.config.ts` 使用 `channel: "msedge"`，直接调用本机已安装的
  Edge（实测位于 `C:\Program Files (x86)\Microsoft\Edge\`），因此无需 `playwright install`，
  不产生额外下载，也符合项目「离线可用」的取向。
- **测试不依赖原生层**：涉及文件读写的测试全部打在内存版 `StorageProvider` 上，
  所以不需要跑起 Tauri，也不碰真实磁盘。
- **真正的 Tauri 外壳级端到端**（窗口、原生对话框、托盘）需要 `tauri-driver` + 与 WebView2
  版本匹配的驱动，属 P1 范围，当前配置尚未覆盖。这一项**没有**被伪装成已完成。

**测试代码位置**

```
src/**/*.test.ts(x)   # 单元测试，与被测代码同目录
src/docs.test.ts      # 文档一致性检查（读入 docs/ 与 README 做断言）
src/test/setup.ts     # 单元测试环境初始化
e2e/*.spec.ts         # 端到端测试
```

---

## 目录结构

```
.
├── AGENTS.md              # 仓库硬规则（改动即提交、测试须全绿）
├── README.md              # 本文件
├── .gitattributes         # 行尾策略：仓库内 LF；.bat/.ps1 强制 CRLF
├── docs/
│   ├── requirements.md    # 需求基线（v0.6）
│   └── spec.md            # 决策轨迹与实现记录（活文档，须随改动更新）
├── scripts/
│   ├── setup-tauri-toolchain.ps1   # 工具链自检 / 安装（带 BOM 的 UTF-8，CRLF）
│   └── setup-tauri-toolchain.bat   # 双击入口（纯 ASCII，CRLF，优先调用 pwsh 7）
├── index.html             # 前端入口
├── package.json
├── vite.config.ts         # Vite 配置（含 Tauri 专用端口设置）
├── vitest.config.ts       # 单元测试配置
├── playwright.config.ts   # 端到端测试配置
├── tsconfig.json
├── e2e/                   # 端到端测试
│   ├── smoke.spec.ts      # 外壳加载与控制台报错
│   └── main-chain.spec.ts # 主链路：打开 → 展开 → 打开文件 → 编辑 → 保存
├── src/                   # 前端源码（React）
│   ├── main.tsx
│   ├── App.tsx            # 应用外壳：装配环境与状态、组合三个区块
│   ├── App.test.tsx
│   ├── App.css
│   ├── components/
│   │   ├── FileTree.tsx   # 文件树（受控组件）
│   │   ├── EditorPane.tsx # 编辑区：脏标记、编码/行尾提示、冲突处理
│   │   └── StatusBar.tsx  # 状态栏
│   ├── workspace/
│   │   ├── useWorkspace.ts# 工作区状态机（打开 / 编辑 / 保存 / 冲突）
│   │   └── caret.ts       # 光标行列与字数（纯函数）
│   ├── test/setup.ts      # 测试环境初始化（jest-dom + 手动 cleanup）
│   └── storage/           # 存储契约层
│       ├── types.ts       # StorageProvider 接口、类型与错误
│       ├── paths.ts       # 路径规范化与工作区边界校验
│       ├── text.ts        # 行尾风格处理
│       ├── memory.ts      # 内存实现（测试替身 / 浏览器预览）
│       ├── tauri.ts       # Tauri 适配器：command 包装 + 错误还原
│       └── environment.ts # 运行环境探测与装配
└── src-tauri/             # Rust 原生层
    ├── Cargo.toml
    ├── tauri.conf.json    # 应用配置（标识符、窗口、构建钩子）
    ├── capabilities/      # 权限配置（已加 dialog:default）
    ├── icons/
    └── src/
        ├── main.rs        # 二进制入口
        ├── lib.rs         # 入口：插件、全局状态、command 注册
        └── storage/       # 存储层实现
            ├── mod.rs     # 模块组织 + 契约测试
            ├── err.rs     # 错误类型（与前端错误类一一对应）
            ├── paths.rs   # 路径规范化与工作区边界（防逃逸）
            ├── text.rs    # 编码探测与行尾保持
            ├── fsops.rs   # 文件操作：原子写、回收站删除、冲突检测
            └── commands.rs# Tauri command + 文件监听
```

**关于行尾**：仓库内统一存 LF；但 `.bat` / `.ps1` 强制 CRLF（批处理在 LF 行尾下部分语法会失效）。
策略集中在 `.gitattributes`，不要让编辑器擅自改写。

---

## 已完成 / 待办

**已完成**
- [x] 需求基线文档 `docs/requirements.md` v0.13；`docs/spec.md` 决策轨迹与实现记录
- [x] Rust 工具链安装并通过端到端验证（`cargo new` → `cargo build` → 运行产物输出）
- [x] Tauri 2 脚手架（React + TS + Vite）合并进仓库根
- [x] 前端构建通过（tsc 无类型错误 + vite build）
- [x] 自包含发布 EXE 构建（`npm run build:exe`，Tauri custom protocol 内嵌前端，并校验根目录副本）
- [x] **当前测试基线**：前端/Rust/真实文件系统/Edge 端到端测试全部通过；本轮确切数量见上表（2026-09-30）
- [x] **文档一致性检查**纳入测试（`src/docs.test.ts`），保证文档不脱节、缺口披露不被删
- [x] **StorageProvider 契约层（前端）**：接口、错误分类、路径边界、内存实现
- [x] **StorageProvider 实现（Rust）**：路径边界（含符号链接防护）、编码与行尾保持、
      原子写入、回收站删除、外部改动冲突检测、文件监听
- [x] **接线**：`storage/tauri.ts` 适配器（command 包装 + 错误还原 + 监听器引用计数）与
      `storage/environment.ts` 运行环境装配
- [x] **P0 主链路**：打开工作区 → 文件树（展开、只看 .md）→ 打开文件 → 编辑 → `Ctrl+S` 保存
      → 冲突保护（加载磁盘版本 / 以我为准）；状态栏含路径、光标、字数、保存状态
- [x] **应用窗口首次启动并渲染成功**（2026-09-15）：页面对 dev server 的连接、React 挂载、界面渲染均已实测；
      详见 `docs/spec.md` 6.x 与 7.2
- [x] **Markdown 渲染**：remark/rehype AST 管线 + `rehype-sanitize` 白名单净化（R-20）、
      GFM（表格/任务列表/删除线/自动链接）、代码高亮（本地配色）、页内锚点、外链交给系统浏览器、
      远程图片不加载、表格滚动容器（R-17）、预览防抖（R-21）
- [x] **视图三态**：源码 / 分屏 / 预览，默认分屏（R-13）
- [x] **视觉系统**：设计变量 + 亮暗双主题 + 预览排版（R-26 的跟随系统与 R-27 的变量已就位）
- [x] **CodeMirror 6 编辑器**（R-08/R-09）：markdown 语法高亮、行号、当前行高亮、
      撤销重做、多选、括号与引号自动配对、`Tab` 缩进宽度 2、自动换行；主题走 CSS 变量与预览区共用色板
- [x] **离开保护（R-11）**：换文件 / 关工作区 / 关窗口三处确认，未保存改动不再被静默丢弃
- [x] **设置持久化（R-02/R-26/R-27）**：主题预设（跟随系统/纯白/蓝白/暖纸/深色，实时跟随系统变化）、
      正文字号、50%–200% 页面缩放、自适应/自定义页面宽度、上次工作区启动自动恢复
- [x] **大纲（R-22）**：侧栏标题列表，点击滚动到对应位置；源码视图下自动切到分屏
- [x] **相对链接（R-19 收尾）**：工作区内 `[文字](相对路径)` 点击即打开，越界/不存在有明确提示
- [x] **分栏可拖拽**（R-36）：拖动分隔条调整源码/预览比例，双击复位、方向键微调、比例持久化
- [x] **源码与预览双向定位**（R-40）：两侧选中内容互相定位，精确到行内文本，并滚动高亮所属区块
- [x] **预览源码编辑**（R-41）：双击段落、标题、列表、引用、表格单元格或代码块，在原位置展开对应 Markdown 源码；`Ctrl+Enter`/失焦提交、`Esc` 取消；撤销历史跨视图和打开的文档标签保留
- [x] **多文档标签与双面板**（R-42）：同栏拖动标签调整顺序，跨面板拖动可移动文档；拖到文档区边缘创建对应分屏；保留文档独立状态、批量离开保护与重启布局恢复
- [x] **数学公式**（R-37）：支持 `$…$` / `$$…$$`、`\(…\)` / `\[…\]` 定界符，并保守识别明显变量和独立多行等式；
      仅转换预览、源码保持原样，代码不参与推断；KaTeX 本地打包且产物经过白名单净化
- [x] **插入模块与标题格式**（R-38）：工具栏「格式」（正文/H1–H6）、「插入」（公式块/表格/代码块/
      引用/任务列表/链接/图片/分隔线）、加粗/斜体/链接按钮
- [x] **工作区图片**（R-18）：相对当前文档所在目录解析（`../` 也支持）、自定义协议取图、
      加载失败显示占位（说清是哪张图）、点击放大（Esc / 点击关闭）
- [x] **工作区图片**（R-18）：相对当前文档所在目录解析（`../` 也支持）、自定义协议取图、
      加载失败显示占位（说清是哪张图）、点击放大（Esc / 点击关闭）
- [x] **真实文件系统验证**：应用由 explorer 在沙箱外拉起、CDP 接管驱动，在真实磁盘上跑通
      打开工作区 → 文件树 → 打开 → 编辑 → Ctrl+S 写盘 → 图片（mdasset://）→ 公式 → 新建/重命名/删除；
      过程中修掉两个真 bug（见下）
- [x] **应用内确认框**：删除/丢弃改动的确认不再依赖系统对话框（原生 `ask()` 实测会在无人
      点击时返回 true，破坏性操作可能被静默放行）
- [x] **文件操作**（R-06）：侧栏「＋ 文件 / ＋ 文件夹」（新建位置跟随当前文件所在目录）、
      每行 ✎ 重命名 / 🗑 删除；名字本地校验（保留字符、保留名、结尾点空格）；
      删除走「离开保护 → 确认 → 系统回收站」；重命名会同步打开中的文件路径
- [x] **快捷键**（R-25）：`Ctrl+S` 保存、`Ctrl+F` 查找、`Ctrl+1…6`/`Ctrl+0` 标题、
      `Ctrl+Alt+M/I/K/T/Q/L/H` 插入公式块/行内公式/代码块/表格/引用/任务列表/分隔线

**待办（P0）**
- [ ] **在真实文件系统上跑一次主链路**：点「打开工作区」**选中**一个真实目录，做
      "打开文件 → 编辑 → `Ctrl+S` → 外部确认"——那 12 个 storage command 至今未被调用过，详见 `docs/spec.md` 7.1
- [ ] 相对链接的跨文件锚点定位（R-19 一半）
- [ ] 围栏代码内嵌语言高亮（R-16，源码侧；语言标签与一键复制也未做）
- [ ] `Ctrl+P` 跳文件、视图切换快捷键（R-25 剩余）、大纲滚动联动高亮（R-23）
- [ ] 查找面板本地化（R-24 的界面部分）
- [ ] 长文档性能实测与虚拟化（R-21 另一半）

> 完整缺口清单见 [`docs/spec.md`](docs/spec.md) 第 7 节。
>
> 另：**视觉系统只做过几何与计算样式的自动断言，"好不好看"没有被验证过**——
> 需要实机看一眼。设计取向与变量清单见 `src/App.css` 顶部注释。

> ⚠️ **两个刻意的取舍**（都写在 `docs/spec.md` 的 D30/D31）：
> 1. `$…$` 行内公式会把「价格 $5 与 $10」当成公式——与 Typora 行为一致，需要字面美元符号时用 `\$` 转义；
> 2. **确认框是应用内的，不是系统对话框**：原生 `ask()` 在本机实测会**在无人点击时返回 true**，
   删除因此可能被静默放行——破坏性操作的确认不能用它。改用应用内模态后行为可预测、也可端到端验证。
> 3. **粗体/斜体/链接没有快捷键**：`Ctrl+B`/`Ctrl+I` 在网页编辑区里被浏览器当作原生编辑命令拦下，
>    `Ctrl+Alt+B` 又被 Windows 当成 AltGr 输入字符，实测都到不了编辑器——宁可少一个快捷键，
>    也不给一个"按了没反应"的组合键。这三项走工具栏按钮。

> ⚠️ **沙箱环境提示（仅影响助手侧命令行）**：给依赖清单加新包后，Vite 会重新预打包，
> 其提交缓存时的清理动作会触发 WorkBuddy 的 safe-delete 批量删除保护，导致 `npm run dev`
> 在沙箱内起不来。绕行：`npm run build` + `vite preview`；或在自己终端里启动前先删一次
> `node_modules/.vite`。见 `docs/spec.md` D24。

**已知待决事项**
- 应用标识符当前为 `com.mdreader.app`（脚手架默认值 `com.tauri-app.mdreader` 已替换）。
  该值会烘进安装包且后期修改麻烦，正式发布前请确认是否要改成你自己域名的反写。

---

## IDE 建议

脚手架已在 `.vscode/extensions.json` 中推荐插件；另建议安装 `rust-analyzer`，以便在本机获得
Rust 代码补全与跳转。
