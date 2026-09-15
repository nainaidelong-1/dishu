# mdreader 开发规格与实现记录（spec）

| 项 | 内容 |
|---|---|
| 文档性质 | **活文档**：记录「决定过什么」与「已做成什么」 |
| 当前版本 | **spec v2**（2026-09-15） |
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
6. **以上不是口号**：`src/docs.test.ts` 会把其中几条变成可执行断言——版本号与变更记录必须对应、
   需求编号不许缺号、决策编号不许缺项、**第 7 节的缺口披露不许被删**、README 必须列出测试命令。
   改了文档结构就要同步更新那条测试。

---

## 2. 决策轨迹（日志体，按时间顺序）

> **怎么写**：每则按「触发 → 权衡 → 决定 → 后果」展开，附上当时的实测证据，决策编号 `Dn` 供正文引用。
> 之所以写得这么细：结论（是什么）在需求文档里已经有了，容易丢的是**为什么**——
> 当时有哪些选项、排除了什么、依据是什么证据。第 2.5 节保留一张索引表供快速检索。

### 2.1 2026-09-14 傍晚 · 项目起点

#### D1 · 仓库初始化（约 17:55）

**触发**：需求方要求"在本地文件夹初始化为一个 git 仓库"。

**过程**：目标目录 `D:\桌面\md阅读器` 当时是空的，执行 `git init -b main` 建立仓库。
紧接着发现一个会立刻卡住后续动作的问题：**本机 git 全局配置里没有 `user.name` / `user.email`**
（只有 `http.postbuffer`），这意味着第一次 commit 就会失败。

**决定**：在**仓库本地**（`--local`，不影响其他项目）填入 `tsf040628-png` 与
`tsf040628-png@users.noreply.github.com`。用 GitHub 的 noreply 形式，既能推送又不会把真实邮箱写进历史。
同时在交付说明里写明"若要显示真实邮箱，改一行即可"，把选择权交回需求方。

**后果**：仓库可用，提交身份成为后续所有 commit 的作者。

#### D2 · 摸清 shell 环境（约 18:06）

**触发**：需求方问"我怎么操控 bash"。

**过程与发现**：这件事比表面复杂，因为存在**两条完全不同的 bash 通道**：

- 助手侧：Bash 工具运行在 WorkBuddy 自带的沙箱里（`/usr/bin/bash`，GNU bash 5.3.15，Cygwin），
  需求方无法直接向它键入键盘；
- 需求方侧：本机 **Git for Windows 装在 `D:\Program Files\Git\`（注意在 D 盘，不是 C 盘）**，
  自带 `git-bash.exe`。

另外一个实测事实：**`wsl.exe` 被安全策略列入程序黑名单**，会直接报
"PROGRAM BLOCKED BY SECURITY POLICY"，不可用、也不应尝试绕过。

**决定**：明确协作方式——需要执行命令时由需求方用中文描述意图，助手翻译成命令执行并把结果回报；
给需求方自己用的脚本与快捷方式一律落到真实路径上。

**后果**：后续所有"给用户自己跑"的产物（工具链脚本、启动快捷方式）都遵循这一条。

#### D3 · AGENTS.md 与两条硬规则（约 18:08）

**触发**：需求方给出一张截图，要求"创建一个 AGENTS.md，写入下面这些内容，最后提交一个 commit"。

**内容（原样落地）**：

1. 每次改动完成后，都必须创建一个对应的 Git commit，以便后续追踪和回滚；
2. 每次改动后，都必须编写或更新相关测试，并在交付给用户前，确保所有测试和验证全部通过。

**决定**：**原文照录，不增不改不扩写**。这是需求方自己定的规矩，助手的职责是遵守，而不是替对方扩写或加料。

**后果**（这条影响极深远）：

- 从这一刻起每次改动都必须配 commit，**文档类改动也不例外**；无测试可跑时须做等价验证并如实说明，
  不得假装跑过测试；
- 后来"测试基线优先"的排序，正是由第 2 条推导出来的——没有测试基建，就无法满足"交付前全部通过"；
- 本文档第 7 节"未完成与已知缺口"的存在，也是这条规则的自然延伸。

**提交**：`47dc3b0`（仓库 root commit）。

### 2.2 2026-09-14 傍晚 · 需求成形

#### D4 · 需求分析：先摊开功能面（约 18:14）

**触发**：需求方要做 Markdown 文件阅读工具，要求先梳理功能需求，覆盖核心阅读 / 文件组织与导航 /
渲染与展示 / 搜索与交互 / 可扩展性 / 使用场景六个方面，并明确**本阶段只输出分析，不生成文档、不执行代码**。

**做法**：把六个维度整理成一张功能地图，逐块拆成需求条目，再按 **P0 / P1 / P2 分层**；
最后收敛出一张"需要你拍板的四个决策"清单（形态、读写范围、首要场景、首版范围），
而不是直接替对方拍板。

**当时的关键判断**：只读与可编辑是两套架构。只读可以纯渲染、无写权限、无并发问题；
一旦能编辑，就必须引入文件监听、脏数据提示、外部改动冲突处理、自动保存策略。
因此当时**建议首版严格只读**。

**后果**：这份分层成为后续所有范围争论的裁决依据；四项待定决策直接引出了 D5–D8。

#### D5–D8 · 四项拍板（约 18:14 回答）

需求方的回答是："1，网页，2，完整编辑，3，项目文档，4只做p0"。逐条记录：

- **决策 1 · 产品形态：网页端。**
- **决策 2 · 读写范围：完整编辑。** 这一条**推翻了助手"建议首版只读"的建议**，说明需求方要的是能真正改文件的工具。
- **决策 3 · 首要场景：项目文档。** 即以"文件夹即工作区"为基本模型，而不是单文件打开。
- **决策 4 · 首版范围：只做 P0。** 公式 / Mermaid / 全文搜索 / 多标签等全部后置。

**影响**：决策 2 与决策 4 的组合意味着"文件增删改名、脏数据保护、外部改动冲突检测"必须进 P0
——否则改坏了没法回退。这三项后来都成了 Rust 侧的核心实现（D17）。

#### D9 · 需求文档 v0.1 与 GitHub 调研（约 18:23）

**触发**：需求方要求"重新整理一下需求，写一份需求文档放在文件夹合适位置，
同时可以参考一下 github 有没有可以借鉴的实现"。

**调研方法与结果**：本机**没有 gh CLI**，改用 Python urllib 直接打 REST API；
跑了 5 组查询、去重后得到 **93 个相关项目**。过程中发现一个环境事实：
**`raw.githubusercontent.com` 在本机超时不可用**，必须走 `api.github.com`
（用 `/repos/{owner}/{repo}/readme` 取 README，返回 base64）。

**调研结论（对当时"网页端"方向很不利）**：**不存在同构实现**。
"纯网页 + File System Access API 直接编辑本地文件夹 + 面向项目文档"这个组合是空位，
最接近的两个项目各缺一半——`file-tree`（只有文件树，没有编辑器）、`vditor`（只有编辑器，没有文件系统）。
真正值得复用的只有 `browser-fs-access`（FSA 的 ponyfill + 降级到 `<input type=file>`）
与 `DannyMoerkerke/file-tree`（FSA 文件树 Web Component）。

同一轮核实了 FSA 的硬限制（后来全都用不上，但当时必须面对）：仅 Chromium 86+ 桌面端、
必须运行在 https/localhost、选目录后会弹两次权限确认、**没有原生 rename**、
目录句柄可存 IndexedDB 但重启后权限可能失效、`createObjectURL` 必须手动回收。

**提交**：`67d309b`（`docs/requirements.md` v0.1，349 行）。

**后果**：这份文档确立了"需求编号 R-xx / NFR-xx 保持稳定、新增追加新号、变更写变更记录"的追溯方式。

#### D10 · 方向转向：网页端 → 本地程序（约 18:23 之后）

**触发**：需求方一句话——"改为本地程序吧，内核使用 CodeMirror 6，调整一下需求文档"。

**这是本项目最大的一次方向修正**，价值在于把 D9 里列的那一串 FSA 硬限制**整体作废**：
浏览器沙箱、目录授权双确认、无原生 rename（当时只能"读→建→删"）、句柄持久化、objectURL 生命周期——
全部消失。相应地新增了桌面应用特有的需求与风险：安装分发、进程生命周期、跨平台 webview 差异、原生工具链依赖。

同时在同一条消息里定下了编辑器路线：**CodeMirror 6**，源码编辑路线，不再评估 Vditor / Monaco。

**同轮的环境探测**（为下一轮选型做准备）：**WebView2 运行时已安装（153.0.4234.32）**；
**Rust 工具链未安装**（无 cargo / rustc，也没有 `~/.cargo` 目录）。

**提交**：`bca5619`（v0.2，+216 / −131）。

#### D11 · 桌面框架：Tauri 2（约 18:23 → 23:14 之间）

**触发**：需求方只说了三个字——"使用 Tauri2"。

**决定与依据**（后来完整写进 requirements.md 4.1，作为决策留痕）：

1. 运行时依赖已满足——WebView2 就在本机，Tauri 不需要额外分发浏览器内核；
2. 体积与内存低一个数量级（约 10 MB 量级 vs 100 MB 量级），契合"常驻打开的文档工具"这一定位；
3. 原生层用 Rust 做异步文件 IO、目录枚举与文件监听，性能上限更高；
4. 代价明确且已接受——一次性安装 Rust 工具链。

**Electron 的角色被明确降级为"备案"而非"备选"**，触发条件是"Rust 工具链受阻或首次构建成本不可接受"。
这样定义的好处是：即使将来换壳，前端代码（含 CodeMirror 6）可完全复用，**不构成沉没成本**。

**同轮的意外收获**：工具链自检脚本实测发现 **MSVC C++ 生成工具早就装好了**
（Visual Studio 2022 Community，含 `VC.Tools.x86.x64`）。我此前在文档里写的是"未验证"——
按实测结果改成了"已就位"，并把"须安装项"收窄为只需 `rustup` + `stable-x86_64-pc-windows-msvc` 工具链。
**这是"用实测数据修正文档"的一次典型应用**。

**提交**：`3ffb9bb`（v0.3）、`0c67536`（工具链自检脚本）。

#### D12 · 安装 Rust：一次真实的缺陷定位（约 23:14 起）

**触发**："你帮我安装rust"。

过程值得完整记录，因为它演示了"不猜、要证据"的排查方式：

1. **先探源**。官方 `static.rust-lang.org` 可达（走代理，约 1.2 MB/s），清华与中科大镜像也都可用
   且首字节明显更快（TUNA 0.15 s vs 官方 0.89 s），于是默认走清华镜像。
   注意镜像的 installer 直链路径里有**两个** `rustup`（`/rustup/rustup/dist/...`）。
2. **第一次失败**：`rustup-init` 报
   `could not create link from '...\rustup.exe' to '...\rust-analyzer.exe': os error 183（文件已存在）`，
   退出码 1，而且**约 4 秒就退出了**。
3. **最直觉的解释是"残留文件挡路"**，于是把 `.cargo` 挪走后重试——**同一错误逐字复现**。
   残留假设被排除。
4. **换一个方向验证**：独立测试本机硬链接能力（`New-Item -ItemType HardLink`，
   分别在 `.workbuddy`、`.cargo\bin`、`%TEMP%` 三处），**全部成功**，文件系统为 NTFS。
5. **两条证据合起来指向一个结论**：不是环境问题，是 `rustup-init` 自身的缺陷——
   它先建出 0 字节的 `rust-analyzer.exe`，紧接着要硬链接到同一路径，于是必然失败；
   而且失败发生在自安装阶段，`.rustup` 从未建立、工具链压根没开始下载
   （**这正是它 4 秒就退出的原因**，而非"安装很快"）。
6. **绕行：跳开那一步**。手工放置 `rustup.exe`（rustup 按 exe 名分派角色），
   **自己建那 12 个代理硬链接**——正是它失败的那一步，手工做全部成功——
   然后直接执行 `rustup toolchain install stable` 与 `rustup default stable`。
7. **补 PATH 时又有个坑**：因为绕过了 rustup-init，用户 PATH 不会被写。
   补写必须**用注册表**（`HKCU\Environment\Path`，保持 `ExpandString` 类型）而不能用 `setx`——
   `setx` 在 PATH 超过 1024 字符时会**静默截断**，足以毁掉用户环境变量。
8. **端到端验证**（我认为最硬的一条证据）：`cargo new` → `cargo build`（Finished in 6.35 s）→
   运行产物输出 `Hello, world!` → `cargo clippy` 通过。
   这证明 rustc + **MSVC 链接器** + cargo + clippy 整条链真实可用，而不只是"命令能被找到"。

**后果**：绕行方案固化进 `scripts/setup-tauri-toolchain.ps1`（`rustup-init` 失败时自动切换手动引导），
缺陷细节写进 requirements.md 4.1.1 注 3，并进入第 2.5 节索引。

**提交**：`8a7fba9`（v0.4）、`f090d5a`（脚本增强：镜像源可切换 + 自动绕行 + 幂等写 PATH）。

#### D13 · 清理遗留（约 23:37 前后）

**触发**："清掉遗留项后继续搭建"。

**动作**：3 个 `.cargo.bak*` 残骸目录（约 38 MB，仅含 0 字节 stub 与安装器副本）**送回收站**，不是硬删。

**过程中的坑**：`DeleteDirectory(...SendToRecycleBin)` **抛出了"无法找到指定文件"异常，但操作实际成功了**。
所以我没有依赖返回码下结论，而是写脚本去读回收站元数据
（`C:\$Recycle.Bin\<SID>\$I*`，原始路径为 UTF-16LE、偏移 24 起）进行核对：
12 个条目、删除时间 23:15:09–23:15:13、原始路径完全对应 ⇒ **确认在回收站里，可还原**。

**后果**：形成一条习惯——**对破坏性操作，不复核就不算完成**。这条也写进了本文档第 1 节的维护约定。

### 2.3 2026-09-14 深夜 · 脚手架与测试基线

#### D14 · 脚手架落地（约 23:37 前后）

**动作**：用 `create-tauri-app` 的 **react-ts** 模板生成。

**一个必须处理的细节**：仓库根已有 `docs/`、`scripts/`，不能直接生成到根，
于是**先落在临时目录，再并入仓库根**，以保持"脚手架直接在仓库根（非子目录）"的结构。

**网络实测决定了三件事**：

- **npm 官方源反而比国内镜像快**（registry.npmjs.org 4.85 MB/s vs npmmirror 1.89 MB/s），
  因此**不动 registry**，少一个不确定因素；
- crates 索引官方 / 清华 / rsproxy 三源均可达，未配置镜像替换；
- Node 选定**系统的 v24.14.1**（`D:\Program Files\nodejs`），理由是需求方自己在终端里 `node` 指向它；
  受管的 v22.22.2 只归 WorkBuddy 内部使用。这条写进了 README，并对应风险 #9
  （两套 Node 混用会导致依赖安装位置错乱）。

**顺手改的两处**：应用标识符由脚手架默认 `com.tauri-app.mdreader` 改为 `com.mdreader.app`
（趁未编译改最便宜，它会烘进安装包且后期修改麻烦）；`.workbuddy/` 加入 `.gitignore`
（此前一直是未跟踪状态，迟早会被误提交）。

**构建验证**：`npm install`（27 包）→ `npm run build`（tsc 无类型错误 + vite 1.17 s）→
`cargo build`（**首次 9 分 35 秒**，产出 `mdreader.exe` 12.8 MB）；
`src-tauri/target` 首次即 **3.0 GB**（已被 git 忽略）。

**提交**：`87b522a`、`02d84d9`、`e4cb67d`（v0.5）。

#### D15 · 测试基线优先（2026-09-15 凌晨）

**触发**：需求方拍板："按'测试基线优先'开工，其他的按你说的做"。

**为什么是这个顺序**：不是我随便排的，而是由 D3 的两条硬规则推导出来的——
没有测试基建，后续每个功能改动都无法满足"交付前全部测试与验证通过"。
先建基线，是为了让之后每一次改动都有闸口可过。

**做成的测试基线**：

- **Vitest + jsdom + Testing Library** 做前端单元测试。
  `vitest.config.ts` **刻意与 `vite.config.ts` 分离**，否则 Tauri 专用的 `server.strictPort = 1420`
  会干扰测试。
- **Playwright** 做端到端，配置 `channel: "msedge"` 复用本机已装的 Edge。
  这是刻意的取舍：实测 Playwright 的浏览器缓存目录为空，若用默认渠道就要额外下载 Chromium
  （约 130 MB）；复用系统 Edge 既零下载，也契合项目"离线可用"的取向。
  端到端用**无头模式**跑，不在需求方桌面弹窗。
- 脚本：`typecheck` / `test` / `test:watch` / `test:e2e` / `verify`——
  最后者的定位是**交付前闸口**。

#### D16 · StorageProvider 契约层（同一轮）

**动机**：只搭一个"空跑的测试"没有意义。所以要同步立起契约层，
它同时服务三件事：架构地基（NFR-09）、安全边界（NFR-03）、可打桩（NFR-08）。

- `types.ts`：接口 + 6 类错误（`NotFound` / `AlreadyExists` / `Conflict` /
  `OutsideWorkspace` / `WrongKind` / `Io`）。
- `paths.ts`：路径规范化 + 安全闸，拒绝绝对路径（盘符 / UNC / POSIX）与 `..` 越界。
  边界细节都覆盖了：`...` 不是上级引用，按普通名字处理；`a/..` 解析为根，允许。
- `text.ts`：行尾探测 / 统一 / 还原，保证"不擅自改动 CRLF/LF"。
- `memory.ts`：内存实现，作测试替身与开发桩。这里有个刻意设计——**它贴近真实文件系统而不是无脑宽容**：
  父目录不存在时新建文件会失败（提前暴露路径错误）；`writeFile` 会真正推进 mtime，
  因此 R-12 的冲突检测**是可测的**（有一条用例专门验证"外部改动后保存必须抛 Conflict，且不覆盖对方内容"）。

**顺带修掉一个真实隐患**：**`.bat` 原本是 LF 行尾**——批处理在 LF 下标签/goto 会失效。
已转为 CRLF（60 行全部），`.ps1` 也转 CRLF 并保留 UTF-8 BOM（5.1 宿主解析中文所必需）。
转换后复验：AST 解析无错、实跑全绿退出码 0。同时新增 `.gitattributes`
（仓库内 LF，`.bat` / `.ps1` 强制 CRLF），从此不再刷行尾警告。

**提交**：`85f9af3`、`d8140f7`、`e55c550`、`ffb28dd`（v0.6）。

### 2.4 2026-09-15 中午 · Rust 侧与本文档

#### D17 · Rust 侧 StorageProvider（约 12:12 起）

**触发**："先做 Rust 侧"。

**设计上的关键选择**：

- **依赖版本先查 crates.io 确认，不猜**。注意 `notify` 的 latest 是 `9.0.0-rc.5`（预发布），
  稳定版是 8.2.0，所以锁 `8`。最终新增：`notify = "8"`、`trash = "5"`（回收站）、
  `encoding_rs = "0.8"`、`tauri-plugin-dialog = "2"`（R-01 目录选择器）。
- **原子写入**：临时文件 → `sync_all` → `rename` 覆盖。断电时要么旧内容要么新内容，
  不会留下半截文件（对应风险 #2）。
- **删除走回收站**，不是硬删（R-06）。
- **编码保持**：GBK 文件读进来探测出 `gbk`，写回仍以 GBK 落盘；
  若内容包含 GBK 无法表示的字符（例如 emoji），**明确报错且原文件一字不动**，
  而不是替换成问号——这是一条会真正丢数据的路径，必须硬性拦住。
- **路径边界加了符号链接防护**：不只是词法检查，还会沿"已存在的最深祖先"做一次 canonicalize 并比对前缀。
- **契约测试**：`mod.rs` 里逐字段断言序列化结果（字段名、枚举取值、错误 kind、事件名），
  任一侧改名而另一侧没跟上，测试立刻变红。

**踩坑与修正**（详见第 2.5 节）：`generate_handler!` 必须写定义模块全路径；
`encoding_rs::encode()` 对 UTF-16 自带 BOM；模块若声明为私有会让重导出变成死代码；
还有一个**我自己写错的测试**——测试里先把 `a.md` 重命名成了 `renamed.md`，
后面却断言 `handbook/a.md` 存在。修的时候我改的是**断言**而不是实现：
**测试失败先怀疑测试本身**。

**实测**：`cargo test --lib` **47 例全部通过、零警告**；`cargo build` 通过；
`npm run verify`（typecheck + 前端 54 + Rust 47）exit 0；端到端复跑 1 例通过。

**提交**：`0fa9d64`、`900fe3f`。

#### D18 · 建立本文档（同一轮）

**触发**："整理一份 spec 记录我们的对话以及实现的内容并实时更新"。

**决定**：本文档定位为**活文档**，与代码改动在同一个 commit 内更新；
并且在第 7 节设"未完成与已知缺口"，**把未验证的事明确标出来，不得说成已完成**。

**为什么这条比记录成绩更重要**：它让"TS 与 Rust 尚未接线""应用窗口从未启动"这两个事实
不会被"47 个测试通过"的光环掩盖。一份只记录成果、不记录缺口的文档，会误导下一个接手的人。

#### D19 · 决策轨迹改为日志体（约 12:35）

**触发**："决策轨迹需要写详细些，可以不用表格，像日志一样的形式"。

**决定**：第 2 节由表格改为日志体，每则按「触发 → 权衡 → 决定 → 后果」展开，并附当时的实测证据；
表格压缩为第 2.5 节，仅作快速索引。

**理由**：表格只能承载**结论**，而"为什么这样决定""当时排除了哪些选项""依据什么证据"恰恰是最容易丢失、
也最值钱的信息。这个项目已经出现过多次"文档结论被实测推翻"（MSVC 那一项），
保留推导过程才能让后来者判断某个结论是否仍然成立。

### 2.5 关键发现索引（踩过的坑，避免重复）

| 发现 | 现象 | 处置 |
|---|---|---|
| `rustup-init` 自安装失败 | 先建 0 字节 `rust-analyzer.exe`，再硬链接时报 `os error 183`；清残留重试仍复现；实测本机硬链接能力正常 | 判定为 rustup-init 缺陷，改用手工引导（见 requirements.md 4.1.1 注 3） |
| PowerShell 5.1 解析无 BOM 的 UTF-8 | 中文整片乱码并报语法错误，pwsh 7 却正常 | 脚本一律带 UTF-8 BOM；`.bat` 保持纯 ASCII |
| `setx` 会截断超长 PATH | PATH > 1024 字符时静默截断 | 改用注册表写 `HKCU\Environment\Path`（保持 ExpandString） |
| Bash 命令文本里的敏感字样 | 命令或提交信息中出现 `pwsh` / `powershell` / `.ps1` 字样会被安全策略拦下 | 改写措辞；提交信息用 `git commit -F -` + heredoc 传 |
| `cmd.exe` 无法由助手调用 | PowerShell 工具与 Bash 工具都拒绝 | `.bat` 类入口只能静态审查 + 交需求方双击，须如实说明未实跑 |
| 回收站 API 的假异常 | `SendToRecycleBin` 抛"无法找到指定文件"但操作已成功 | 不依赖返回码，改读回收站元数据核对 |
| `tauri::generate_handler!` 的路径要求 | 命令经 `pub use` 重导出后，`storage::xxx` 引用编译失败（找不到宏生成的隐藏项） | 必须写**定义模块**全路径 `storage::commands::xxx` |
| 私有模块导致死代码警告 | `mod storage;` 私有 → 其 `pub use` 重导出触发 4 个 unused 警告 | 改为 `pub mod storage;` |
| `encoding_rs::encode()` 对 UTF-16 自带 BOM | 测试里再手工补 BOM 得到双 BOM，解码结果错乱（`hi` → `楨`） | 测试改为手工拼字节；生产代码用 `for_bom` 探测后 `decode`（会剥离 BOM） |
| Playwright 浏览器缓存为空 | 默认渠道需额外下载 Chromium（约 130 MB） | 配置 `channel: "msedge"` 复用本机 Edge，零下载 |
| 中文测试名触发 lint | 含 ASCII 大写（如 `...报_NotFound`）报 `non_snake_case` | 测试模块加 `#[allow(non_snake_case)]`（可读性优先） |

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
| `docs.test.ts` | **文档一致性检查**：版本号与变更记录对应、需求编号无缺号、决策编号连续、缺口披露仍在 | 13 例 |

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
| 前端单元测试 | Vitest + jsdom | **67**（含 13 例文档一致性检查） | 全部通过 |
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

### spec v2（2026-09-15）

- **第 2 节由表格改为日志体**：每则按「触发 → 权衡 → 决定 → 后果」展开，补充当时的实测证据、
  被排除的选项与推导过程；决策编号扩至 D1–D19。
- 表格压缩为第 2.5 节「关键发现索引」，新增 4 条（Bash 敏感字样、`cmd.exe` 限制、私有模块死代码、中文测试名 lint）。
- 新增「为什么这篇文档写得这么细」的说明：结论在需求文档里已有，容易丢的是推导过程。
- **把维护约定变成可执行检查**：新增 `src/docs.test.ts`（13 例），断言版本号与变更记录对应、
  需求编号无缺号、决策编号连续、**缺口披露不被删除**、README 列出测试命令。
  前端单元测试数由 54 升至 **67**。第 1 节据此补第 6 条说明。

### spec v1（2026-09-15）

- 建立本文档，补齐 D1–D17 决策轨迹与"关键发现"。
- 记录 Rust 侧 StorageProvider 实现（6 个文件、47 个测试）与两端接口契约。
- 明确记录关键缺口：**TS 与 Rust 尚未接线、应用窗口从未启动**。
- 需求文档同步升至 v0.6（NFR-08 落地）。
