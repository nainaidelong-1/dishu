# mdreader 开发规格与实现记录（spec）

| 项 | 内容 |
|---|---|
| 文档性质 | **活文档**：记录「决定过什么」与「已做成什么」 |
| 当前版本 | **spec v1**（2026-09-15） |
| 与需求文档的关系 | [`requirements.md`](requirements.md) 定义**要做什么**（R-xx / NFR-xx 编号为唯一需求标识）；本文档记录**决策轨迹、实现位置、验证方式与缺口** |
| 更新时机 | **与代码改动同一个 commit 内更新**，不允许事后补 |

> 为什么要有这份文档：需求文档只描述目标状态，无法回答"某条需求做到哪一步了""某个决策是哪天因为什么改的"。
> 本文档就是这两个问题的答案，也是接手者（包括未来的自己与 AI）的第一入口。

---

## 1. 维护约定

1. **每次改动必须同步更新本文档**，至少涉及：第 3 节实现清单、第 7 节未完成与缺口、第 8 节变更记录。
2. 决策一旦变化，必须回写第 2 节决策轨迹，并同步 `requirements.md` 的变更记录与编号。
3. **不得把未验证的事写进"已完成"**。未跑通、未实机验证的，一律写进第 7 节缺口并注明原因。
4. 测试结果必须写实际数字与日期，不接受"应该没问题"。
5. 改动与文档不一致时，以代码为准，并立刻修文档。

---

## 2. 决策轨迹（来自对话，按时间顺序）

### 2026-09-14

| # | 事件 / 决策 | 结论 | 影响 |
|---|---|---|---|
| D1 | 在 `D:\桌面\md阅读器` 初始化 git 仓库 | 默认分支 `main`；提交身份 `tsf040628-png` | 项目起点 |
| D2 | 建立 `AGENTS.md` | 两条硬规则：每次改动建对应 commit；每次改动配套测试且交付前全绿 | 约束了后续所有工作方式 |
| D3 | 需求分析 | 梳理六维功能地图，并分层 P0 / P1 / P2 | 成为后续范围控制的依据 |
| D4 | **决策 1**：产品形态 | 网页端 → **本地程序** | 浏览器沙箱相关风险整体消失 |
| D5 | **决策 2**：读写范围 | **完整编辑**（读 + 写 + 文件增删改名） | 文件 CRUD、脏数据保护、冲突检测进入 P0 |
| D6 | **决策 3**：首要场景 | **项目文档**（文件夹即工作区） | 以工作区为基本模型 |
| D7 | **决策 4**：首版范围 | **只做 P0** | 公式 / Mermaid / 全文搜索 / 多标签全部后置 |
| D8 | **决策 5**：编辑器内核 | **CodeMirror 6** | 源码编辑路线，不再评估 Vditor / Monaco |
| D9 | **决策 6**：桌面框架 | **Tauri 2**（Electron 仅作备案） | 原生层语言为 Rust，引入工具链前置成本 |
| D10 | 安装 Rust 工具链 | rustc / cargo 1.98.1，`stable-x86_64-pc-windows-msvc` | 解除了唯一的开工阻塞项 |
| D11 | 脚手架落地 | `create-tauri-app` 的 **react-ts** 模板，**直接落在仓库根** | 定下目录结构 |
| D12 | 测试基线（测试优先级由需求方拍板） | Vitest + jsdom + Testing Library + Playwright（复用本机 Edge，无头） | NFR-08 落地 |
| D13 | StorageProvider 契约层（前端侧） | 接口、错误分类、路径安全边界、内存实现 | 打桩能力与安全边界同时到位 |
| D14 | 环境统一 | Node 用**系统 v24.14.1**；npm 用**官方源**（实测比镜像快） | 消除工具链混用风险 |
| D15 | 行尾策略 | `.gitattributes`：仓库内 LF，`.bat` / `.ps1` 强制 CRLF | 修掉了批处理 LF 行尾的真实隐患 |

### 2026-09-15

| # | 事件 / 决策 | 结论 | 影响 |
|---|---|---|---|
| D16 | **Rust 侧 StorageProvider 实现** | 路径边界 / 编码 / 原子写 / 回收站 / 文件监听，全部以 Tauri command 暴露 | 存储层两端就位 |
| D17 | 建立本文档 | 每次改动同步更新 | 决策与实现可追溯 |

### 过程中的关键发现（踩过的坑，避免重复）

| 发现 | 现象 | 处置 |
|---|---|---|
| `rustup-init` 自安装失败 | 先建 0 字节 `rust-analyzer.exe`，再硬链接时报 `os error 183`；清残留重试仍复现；实测本机硬链接能力正常 | 判定为 rustup-init 缺陷，改用手工引导（见 requirements.md 4.1.1 注 3） |
| PowerShell 5.1 解析无 BOM 的 UTF-8 | 中文整片乱码并报语法错误，pwsh 7 却正常 | 脚本一律带 UTF-8 BOM；`.bat` 保持纯 ASCII |
| `setx` 会截断超长 PATH | PATH > 1024 字符时静默截断 | 改用注册表写 `HKCU\Environment\Path`（保持 ExpandString） |
| `tauri::generate_handler!` 的路径要求 | 命令经 `pub use` 重导出后，`storage::xxx` 引用会编译失败（找不到宏生成的隐藏项） | 必须写**定义模块**全路径 `storage::commands::xxx` |
| `encoding_rs::encode()` 对 UTF-16 自带 BOM | 测试里再手工补 BOM 会得到双 BOM，解码结果错乱 | 测试改为手工拼字节；生产代码用 `for_bom` 探测后再 `decode`（会自行剥离 BOM） |
| Playwright 浏览器缓存为空 | 若用默认渠道需额外下载 Chromium | 配置 `channel: "msedge"` 复用本机 Edge，零下载且契合离线取向 |

---

## 3. 实现清单（现状）

### 3.1 前端（`src/`）

| 文件 | 职责 | 测试 |
|---|---|---|
| `App.tsx` | ⚠️ **仍是脚手架示例界面**（Greet 按钮），待替换为文件树 + 编辑器 | `App.test.tsx` 冒烟 |
| `main.tsx` | React 挂载入口 | — |
| `storage/types.ts` | 契约定义：`StorageProvider` 接口、`DirEntry` / `FileContent` / `WriteOptions` / `FileChange` 等类型、6 类错误 | 类型检查 |
| `storage/paths.ts` | 路径规范化与工作区边界校验；扩展名判定 | `paths.test.ts`（15 例） |
| `storage/text.ts` | 行尾探测 / 统一 / 还原 / 行数 | `text.test.ts`（5 例） |
| `storage/memory.ts` | 内存实现，作**测试替身与开发桩**；`writeFile` 真正推进 mtime | `memory.test.ts`（33 例） |
| `test/setup.ts` | 单元测试环境初始化（jest-dom） | — |

### 3.2 后端（`src-tauri/src/`）

| 文件 | 职责 | 测试 |
|---|---|---|
| `lib.rs` | 入口：注册 dialog / opener 插件、两个全局状态、12 个 command | 编译期 |
| `storage/mod.rs` | 模块组织 + **契约测试**（字段名、枚举取值、错误 kind、事件名） | 3 例 |
| `storage/err.rs` | `StorageError { kind, path, message }`，kind 与前端错误类一一对应 | 契约测试覆盖 |
| `storage/paths.rs` | 路径规范化与边界校验；**沿最深已存在祖先 canonicalize**，防符号链接逃逸 | 9 例 |
| `storage/text.rs` | BOM / UTF-8 / UTF-16 / GBK 探测与解码；编码还原；不可表示字符时报错 | 11 例 |
| `storage/fsops.rs` | 列目录 / 读 / **原子写**（临时文件 + `sync_all` + `rename`）/ 新建 / 重命名 / **回收站删除** / 存在性 | 24 例 |
| `storage/commands.rs` | Tauri command 层、工作区与监听器状态、`notify` 监听并推送 `storage://change` | 编译期 + 集成待补 |

### 3.3 工程与脚本

| 文件 | 职责 |
|---|---|
| `vitest.config.ts` | 单元测试（jsdom），与 `vite.config.ts` 分离 |
| `playwright.config.ts` | 端到端（本机 Edge，无头） |
| `.gitattributes` | 行尾策略 |
| `scripts/setup-tauri-toolchain.ps1` / `.bat` | 工具链自检与安装（默认只检查；`-Install` 才安装；`-Source` 换源） |
| `docs/requirements.md` | 需求基线（当前 v0.6） |

---

## 4. 接口契约（TS ↔ Rust）

前端 `invoke` 的命令名与后端函数**同名**，参数名由 Tauri 自动做 snake_case → camelCase 转换。

| 前端方法 | Tauri command | 入参 | 返回 |
|---|---|---|---|
| `openWorkspace(root)` | `open_workspace` | `root: string` | `{ root, name }` |
| `listDirectory(path)` | `list_directory` | `path: string` | `DirEntry[]` |
| `readFile(path)` | `read_file` | `path: string` | `{ path, text, eol, encoding, mtimeMs }` |
| `writeFile(path, text, opts)` | `write_file` | `path, text, eol?, encoding?, expectedMtimeMs?` | `{ mtimeMs }` |
| `createFile(path, text?)` | `create_file` | `path, text?` | `void` |
| `createDirectory(path)` | `create_directory` | `path: string` | `void` |
| `rename(from, to)` | `rename` | `from, to` | `void` |
| `remove(path)` | `remove` | `path: string` | `void`（移入回收站） |
| `exists(path)` | `exists` | `path: string` | `boolean` |
| `watch(path, cb)` | `watch_workspace` / `unwatch_workspace` | — | 变更以事件推送（见下） |

**枚举取值**

| 位置 | 取值 |
|---|---|
| `DirEntry.kind` | `"file"` / `"directory"` |
| `FileContent.eol` / `WriteOptions.eol` | `"lf"` / `"crlf"` |
| `FileChange.kind` | `"created"` / `"modified"` / `"deleted"` |

**错误对象**：统一序列化为 `{ kind, path, message }`，`kind` 取值与前端错误类同名：

`NotFound` · `AlreadyExists` · `Conflict` · `OutsideWorkspace` · `WrongKind` · `Io`

**事件**：`storage://change`，载荷 `{ path, kind }`（工作区相对路径）。
前端只订阅一次，再按路径前缀自行过滤监听范围；后端已过滤掉原子写入产生的内部临时文件
（`.<文件名>.tmp-<时间戳>`），避免每次保存都推一条无意义的"新增文件"。

**契约守护**：`src-tauri/src/storage/mod.rs` 的 `contract_tests` 逐字段断言序列化结果，
任一侧改名而另一侧没跟上，测试立刻变红。

---

## 5. 需求编号 → 实现位置对照

只列**已有实现落点**的需求；未列出的表示尚未开始（UI 类需求基本都在此列）。

| 需求 | 实现位置 | 状态 |
|---|---|---|
| R-01 选择工作区 | `commands::open_workspace` + `tauri-plugin-dialog` 注册 | 后端就绪；**前端选择器未接** |
| R-03 文件树数据 | `commands::list_directory` | 后端就绪；前端 UI 未做 |
| R-05 模糊查找文件 | 前端 `paths.ts` 的路径工具 | 仅基础设施，UI 未做 |
| R-06 文件 CRUD（回收站） | `fsops::create_file` / `create_directory` / `rename` / `remove`（`trash::delete`） | 后端就绪并已测；UI 未做 |
| R-10 保存到磁盘（原子写） | `fsops::write_atomic` | 后端就绪并已测（含"不留临时文件"用例） |
| R-12 外部改动冲突检测 | `fsops::write_file` 的 `expected_mtime_ms` + `commands::watch_workspace` | 后端就绪并已测；前端提示 UI 未做 |
| R-14 编码与换行 | `text.rs`（BOM/UTF-8/UTF-16/GBK、行尾保持） | 后端就绪并已测 |
| R-18 图片渲染 | 待补（将走 Tauri 自定义协议） | 未开始 |
| R-20 内容安全（净化） | 待接入 `rehype-sanitize` | 未开始 |
| R-32 错误兜底 | 后端 6 类错误 + 可读 message；`read_file` 大文件上限 | 后端部分就绪；前端呈现未做 |
| NFR-03 写操作限定在工作区内 | `paths::resolve`（含符号链接防护） | 就绪并已测 |
| NFR-08 测试基线 | 见第 6 节 | 就绪 |
| NFR-09 可扩展（StorageProvider 抽象） | `src/storage/types.ts` + `src-tauri/src/storage/` | 就绪 |

---

## 6. 验证方式与当前结果

```bash
npm run verify     # typecheck + 单元测试 + Rust 测试（交付前闸口）
npm run test       # 仅前端单元测试
npm run test:rust  # 仅 Rust 测试
npm run test:e2e   # 端到端（Playwright，本机 Edge，无头）
```

> `npm run verify` 需要 `cargo` 在 PATH 中（Rust 工具链位于 `C:\Users\86159\.cargo\bin`）。

**当前结果（2026-09-15 实测）**

| 类型 | 工具 | 用例数 | 结果 |
|---|---|---|---|
| 类型检查 | tsc --noEmit | — | 通过 |
| 前端单元测试 | Vitest + jsdom | 54 | 全部通过 |
| Rust 单元测试 | cargo test --lib | **47** | 全部通过，零警告 |
| 端到端 | Playwright + 本机 Edge | 1 | 通过 |
| 二进制编译 | cargo build | — | 通过（增量约 2 分钟） |

Rust 测试覆盖的重点（挑选说明，非全量）：

- 路径逃逸：绝对路径、`..` 越界、盘符相对形式一律拒绝
- 原子写入：写完后工作区内**不留临时文件**
- 行尾与编码保持：CRLF 文件写回仍是 CRLF；GBK 文件写回仍是 GBK
- 编码不可表示：GBK 文件里写入 emoji 必须**报错且原文件不变**
- 冲突检测：外部改动后带旧 mtime 写入 → `Conflict`，且对方内容不被覆盖
- 回收站：`remove` 后文件消失（该用例会真的往回收站丢一个临时文件，属刻意验证 R-06）

---

## 7. 未完成与已知缺口

> 这一节是本文档最重要的部分。以下全部是**尚未成立**的事实，任何报告都不得把它说成已完成。

### 7.1 关键缺口：两端尚未接线

**TS 与 Rust 目前是两套独立实现，还没有接在一起。** 具体缺：

- 缺少 `invoke` 适配器（计划放在 `src/storage/tauri.ts`）：把 Tauri 命令包装成 `StorageProvider` 实现，
  并把后端的 `{ kind, path, message }` 还原成对应的 TS 错误类。
- 前端界面仍是脚手架示例（Greet 按钮），**没有任何界面在调用存储层**。
- 因此 Rust 的 12 个命令**只在 `cargo test` 层面被验证过**，尚未在真实运行的应用里被调用过一次。

### 7.2 应用窗口从未启动过

`npm run tauri dev` 至今没有执行过。编译链路已多次验证，但窗口图标、标题、WebView2 实际渲染表现均未经实机确认。

### 7.3 其他缺口

| 缺口 | 说明 |
|---|---|
| 主链路端到端用例缺失 | 「打开文件夹 → 编辑 → 保存」的 E2E 尚未编写，需先有 UI 与适配器 |
| 文件监听未做实机压力验证 | `notify` 在大目录、频繁写入下的表现未测；仅完成编译与逻辑实现 |
| 符号链接防护范围有限 | 只校验"最深已存在祖先"，跨卷挂载点、junction 等特殊情形未测 |
| 大文件上限硬编码 | `MAX_TEXT_FILE_BYTES = 20 MB` 写在代码里，未做成可配置项 |
| 删除路径的副作用 | Rust 测试会往系统回收站放临时文件（每次运行 1 个），已知且刻意 |
| 安装包体积与内存 | NFR-10 要求实测记录，尚未做（属 P2 阶段） |
| `greet` 示例命令未删 | 为保持示例界面可用而暂时保留，替换 UI 后即删 |
| 应用标识符待确认 | 现为 `com.mdreader.app`（需求文档开放问题 #3） |

---

## 8. 变更记录

### spec v1（2026-09-15）

- 建立本文档，补齐 D1–D17 决策轨迹与"关键发现"。
- 记录 Rust 侧 StorageProvider 实现（6 个文件、47 个测试）与两端接口契约。
- 明确记录关键缺口：**TS 与 Rust 尚未接线、应用窗口从未启动**。
- 需求文档同步升至 v0.6（NFR-08 落地）。
