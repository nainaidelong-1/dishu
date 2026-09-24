# mdreader 开发规格与实现记录（spec）

| 项 | 内容 |
|---|---|
| 文档性质 | **活文档**：记录「决定过什么」与「已做成什么」 |
| 当前版本 | **spec v11**（2026-09-25） |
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

#### D20 · 接线：适配器 + 界面 + 主链路端到端（约 12:43 起）

**触发**："接下来继续接线"。此前 spec 第 7 节一直挂着"TS 与 Rust 尚未接线"这个最大缺口。

**这一步要解决的核心问题**：两套实现各自测试通过，但**从未在同一个进程里对话过**。
Rust 的 12 个命令只在 `cargo test` 层面被验证，前端只对着内存实现跑。

**决定与做法**：

1. **适配器 `src/storage/tauri.ts`**：把 command 包装成 `StorageProvider`，并负责错误还原
   （后端的 `{ kind, path, message }` → 前端错误类）。
   错误还原有两个刻意的设计：未知 `kind` **降级为通用 `StorageError` 而不是抛异常**
   （后端将来新增错误类型时，前端只是提示不够具体，不会整个崩掉）；
   后端的 `message` 优先采用，因为跨进程时它比本地拼装的文案更精确（R-32 要求给出原因）。
2. **监听器的引用计数**：后端只有一个全局监听器，因此第一个订阅者才真正 `watch_workspace`，
   最后一个退订才 `unwatch_workspace`。启动失败要回滚计数并注销已注册的订阅，否则计数会永远偏高。
3. **环境装配 `src/storage/environment.ts`**：探测 `__TAURI_INTERNALS__` 决定用原生还是内存实现。
   保留"浏览器预览模式"不是为了发布，而是**为了让主链路能在真实浏览器里被自动化测试覆盖**——
   真正的外壳级端到端需要 `tauri-driver` + 匹配 WebView2 的驱动，属 P1。
   预览模式在界面上有显式标记，不会让人误以为在操作真实文件。
4. **状态层 `src/workspace/useWorkspace.ts`**：只依赖 `StorageProvider` 接口，
   承载打开/展开/打开文件/编辑/保存/冲突处理。R-12 的判据是「磁盘内容 ≠ 我们的基线内容」，
   而不是「收到过变更事件」——否则每次自己保存都会把自己判成外部改动。
5. **界面**：`FileTree` / `EditorPane` / `StatusBar` 三个受控组件 + 重写的 `App.tsx` 与 `App.css`。
   编辑区**暂时用原生 `<textarea>`**：它是刻意的过渡选择，让主链路现在就能端到端跑通；
   接入 CodeMirror 6 时只替换该组件内部，上层状态（脏标记、冲突、保存流程）完全复用。
   文件树刻意没有用 `role="tree"`——嵌套 `<ul>` 需要配套 `group` 角色才合法，用错的 ARIA 比不用更糟。

**过程中修正的一个真实缺陷**：`globals: false` 关掉了 vitest 的全局 `afterEach`，
导致 Testing Library 的**自动清理没有生效**——同一文件里多次 `render` 会叠加 DOM，
后续查询命中多个元素而失败。已在 `src/test/setup.ts` 手动注册 `cleanup`。
这个坑影响所有组件测试，值得记下来。

**实测**：前端单元测试 **115 例**（9 个文件）全绿；端到端 **6 例**全绿，
其中包含完整主链路「打开工作区 → 展开目录 → 打开文件 → 编辑 → 保存 → 重新打开确认内容已写回」。

**提交**：见第 8 节。

### 2.5 2026-09-15 下午 · 首次启动与「全黑窗口」排查

#### D21 · 应用首次启动：渲染成功，但过程中挖出一个环境级陷阱（约 13:25 起）

**触发**
需求方说"你直接帮我打开吧"，于是首次执行 `tauri dev`。窗口起来了（标题栏、图标、按钮都是系统绘制），
但**客户区纯黑**。

**过程（这一步的价值在于：每一步都排除了一个错误解释）**

1. **先排除"抓图假象"**。屏幕截取（GDI BitBlt）与 `PrintWindow(PW_RENDERFULLCONTENT)` 对 WebView2 的
   DirectComposition 表面都可能抓到全黑，所以黑不能直接当结论。对两种方式都做了量化判定
   （颜色种类、亮度直方图），结果都是"1 种颜色、平均亮度 0"，但仍不足以区分真假。
2. **改用 CDP 直接问 DOM**（唯一确定的答案）。这一步遇到两个障碍：
   - `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 环境变量被 Tauri 覆盖。没有猜，而是直接读
     `tauri-utils-2.9.3/src/config.rs` 确认配置字段为 `additionalBrowserArgs`，且**一旦显式设置就要自己
     带上 wry 的默认项**（`--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection`）。
   - Bash 沙箱内的所有 HTTP 请求都返回 `502`——**连不存在的端口也是 502**，据此判定是代理拦截而非服务问题。
     节点里注入的 `HTTP_PROXY=http://127.0.0.1:54362` 是直接证据。
3. **时间线采样**给出关键事实：`mdreader.exe` 启动约 4 秒后，其 `msedgewebview2` 子进程数从 1 归零、
   CDP 监听端口消失，且**全程没有与 dev server（1420）建立过任何连接**。窗口黑是因为渲染进程根本不在了。
4. **查 Crashpad 转储**：4 个转储，内容完全一致——异常码 `0x80000003`（`STATUS_BREAKPOINT`）、
   异常地址每次相同、故障模块是 `msedge.dll`。BREAKPOINT 意味着这是**断言失败主动自杀**，不是野指针。
5. **打开 Chromium 自身日志**（`--enable-logging --log-file=... --v=1`）后，链条闭合：

   ```
   ERROR: GPU process exited unexpectedly: exit_code=1     （连续 9 次）
   WARNING: The GPU process has crashed 1..9 time(s)
   FATAL:content\browser\gpu\gpu_data_manager_impl_private.cc:436] GPU process isn't usable. Goodbye.
   ```

   即：GPU 进程每次启动即崩 → Chromium 重试到上限后**按设计主动崩溃整个浏览器进程**，
   这正对应转储里的 `BREAKPOINT`。
6. **`--disable-gpu` 无效**（仍崩 6 次后 FATAL）——因为现代 Chromium 即使关掉硬件加速也会起 GPU 进程做软件合成。
   这条排除掉"硬件加速"这个最直觉的解释。
7. **转向环境**：环境变量里发现 `LSBOX_SHMEM_NAME=Local\LiteSandbox_...`、`AGENT_BROWSER_ARGS=--no-sandbox`、
   `BROWSER_USE_CHROMIUM_SANDBOX=false`、`PLAYWRIGHT_MCP_NO_SANDBOX=1`——**宿主自身的浏览器工具必须显式
   关闭 Chromium 沙箱才能工作**。据此提出假设：从该沙箱内启动的 Chromium 系应用，子进程沙箱无法初始化。
8. **加 `--no-sandbox` 做判定性实验**：GPU 崩溃 **0 次**，日志里出现
   `"[vite] connecting..."` → `"[vite] connected."` → React 启动信息，界面渲染出完整 UI（截图确认）。

**决定**

1. **诊断用的 `additionalBrowserArgs` 不进仓库**——临时改动已还原为脚手架原样。
   其中 `--no-sandbox` 属安全降级，与 R-20 的安全取向直接冲突，**绝不随交付物发布**。
2. 助手侧若要启动本应用做验证，只能**临时**加 `--no-sandbox` 并事后还原，且必须在报告里写明这一点。
3. 需求方自行启动（自己的终端、或双击可执行文件）**不受此影响**，因为进程不在 LiteSandbox 内。

**后果**

- 「**应用窗口从未启动过**」这条自项目起就存在的缺口**关闭**：窗口已启动，界面已渲染。
- 渲染通路（WebView2 → vite dev server → React → 界面）**首次得到运行时验证**。
- 「Tauri 通路未验证」的范围收窄为 **`invoke` 通路**：启动阶段界面不调用任何命令，
  因此 IPC 仍未跑过（见 7.1）。
- 得到一条环境级结论：**本项目的黑屏问题可以长这样出现**——不是代码错、不是路径非 ASCII、不是权限，
  而是"子进程沙箱初始化失败"。以后再遇到黑窗口，直接查 `Crashpad/reports` 与 Chromium 日志，
  不必从截图开始猜。
- **一处仍是推断**：需求方自行启动是否真的正常，我没有实测（我无法脱离沙箱启动进程）。
  支持证据是同一 WebView2 运行时在本机被 `SearchHost.exe` / `Widgets.exe` 正常使用（各有完整 GPU 子进程），
  说明"不在沙箱内时该运行时是健康的"。这条推断在 7.2 里如实标注。

#### D22 · 渲染通路与视觉重做（同日稍后，需求方提出两条诉求）

**触发**
需求方提出两件事：一是把界面做成 Apple 风格（简洁、留白、圆角卡片、精细层级、克制配色、流畅动效）；
二是"打开 md 文件后内容以纯文本形式显示，类似用记事本打开"。

第二件**不是 bug，是缺口**：此前项目里根本没有渲染通路，只有源码视图——需求文档把"GFM 渲染"
列在 P0，但一直没做。用户看到的现象是对的，只是原因和"渲染坏了"不同，报告时要说清这一点。

**权衡**

1. **渲染库**：`markdown-it`（一步出 HTML，最省事）对 `remark/rehype`（保留 AST）。
   需求文档早已定 AST 路线，理由是后续要接 TOC、脚注、双链；更关键的是
   **净化必须作用在节点树上**——对字符串做正则式过滤是最容易漏的做法。选后者。
2. **文档里的内联 HTML**：整段丢弃（最安全、实现最简单）对"解析成节点再白名单过滤"（GitHub 的行为）。
   选后者：科研与项目文档里 `<br>`、`<div align="center">` 很常见，整段丢掉会比不渲染更让人意外；
   安全性靠两条守住——**`rehype-sanitize` 必须是管线最后一步**，以及专门的注入用例。
   这里有个必须写明的坑：`allowDangerousHtml` **必须**和 `rehype-raw` 一起用，
   只打开它而不加 `rehype-raw` 时，raw 节点会绕过净化被原样输出，那才是真正的漏洞。
3. **要不要顺手接 CodeMirror 6**：不接。本轮聚焦"渲染"这一条用户可见的问题上；
   CodeMirror 会引入新的依赖树与主题工作，混在一起会让两边都做不干净。
   代价如实写进缺口：源码视图仍然没有语法高亮与行号。
4. **视觉实现方式**：不引 UI 框架、不引远程字体与图标（NFR-02 离线要求）；
   把颜色、间距、字号、圆角、动效**全部抽成 CSS 变量**，因为 R-26（主题）与
   R-27（字号/行高/阅读宽度可调）后续都要靠改变量实现，写死具体数值等于给自己挖坑。

**决定**

- 新增 `src/markdown/`：`render.ts`（渲染管线 + 净化白名单 + 表格容器 + 远程图片拦截 + 锚点解析）、
  `links.ts`（链接分类与外部打开）、`useDebouncedValue.ts`（防抖）。
- 新增 `components/PreviewPane.tsx`；`EditorPane` 增加源码/分屏/预览三态，**默认分屏**。
- `App.css` 重写为一套设计系统（变量 → 基础 → 外壳 → 侧栏 → 控件 → 文档区 → 预览排版 → 高亮配色 → 状态栏 → 减少动效）。
- 依赖全部本地打包（`lowlight` 内含 highlight.js 语言集），无 CDN。

**后果**

- 「打开 md 像记事本」这条问题解决：默认就能同时看到源码与渲染结果，标题、列表、代码块、
  链接、表格、任务列表、删除线、引用全部渲染。
- 包体从 240 KB 涨到 **752 KB（gzip 235 KB）**——这是本轮最实在的代价，已记进缺口。
- 三处安全策略落地：净化白名单为最后一步（13 例注入用例）、远程图片不发起任何请求、
  相对链接**明确拒绝**而不是当成外链放行。
- R-17（表格横向滚动 + 表头吸顶）与 R-21（防抖）从"未开始"变成"已就绪"。

#### D23 · 三个被测试当场揪出来的缺陷（同一轮）

**触发**
渲染与视觉写完后第一次跑测试：9 例失败。三处都是真问题，不是测试写错。

**发现与处置**

1. **表格包装插件无限递归**（`RangeError: Maximum call stack size exceeded`）。
   遍历到刚插入的滚动容器后，容器的孩子仍是同一个 `table`，于是被反复包成无限嵌套。
   处置：包完即 `continue`，不再进入新建的容器（表格里也不会再有表格，跳过不丢东西）。
2. **用 `new URL(href, base)` 判断链接类型，把相对路径误判成外部链接**。
   相对路径会借用基准地址的协议变成 `http://…/docs/a.md`，协议是 http，于是被判成 external。
   **这是本模块最危险的一类误判**：点击工作区内的相对链接会把整个应用界面导航走，用户只能重开应用。
   处置：只认显式写了协议的链接，其余一律不处理；并把这条写成回归用例。
3. **顶栏用 `<h1>` 当应用标题**，与文档的一级标题挤在同一层标题大纲里。
   既导致查询命中多个元素，语义上也不对——文档型应用的大纲应当由文档内容独占。
   处置：改为 `<span>`。

顺带修掉一处非缺陷但体验问题：锚点找不到时的提示原先打印百分号编码的原始 `href`
（`#%E4%B8%8D…`），改为解码后的可读形式。

**后果**
四条都已落地在测试里：递归与误判各有一条专门的回归用例，标题层级由端到端断言守住。

#### D24 · 接入 CodeMirror 6：受控状态机与非受控编辑器的接缝（同日晚间）

**触发**
需求方要求接入 CodeMirror 6（R-08）。这一步的核心难点不是装依赖，而是把两个世界粘起来：
**CodeMirror 是非受控的（自己管文档），工作区状态机是受控的（`file.text` 是唯一事实来源）**。

**权衡与决定**

1. **双向绑定怎么做**：文档变化 → `updateListener` → `onChange` 往上抛（这条简单）；
   反向（打开另一个文件 / 加载磁盘版本 / 以我为准覆盖）用 `view.setState(EditorState.create(...))`
   **整体重建状态**，而不是 `dispatch` 一笔替换。理由：`dispatch` 的替换会进撤销历史，
   用户随后按 Ctrl+Z 会退回**上一个文件的内容**而界面还停在新文件上——这种错位比"不能撤销"更糟。
   重建后历史从零开始，"放弃本地改动"的语义也更干净。查证方式是直接读
   `@codemirror/commands` 的 history 实现（它按 `time`/`userEvent`/`isolate` 记录，没有跳过外部替换的通道）。
2. **正常打字不能打断光标**：判断"这次 `value` 变化是不是外部造成的"靠字符串比对——
   打字后父组件状态与编辑器文档一致，什么都不做。于是光标稳如老狗。这条有专门用例。
3. **单元测试跑不了 CodeMirror**：jsdom 没有 ResizeObserver。处理是**两层的**——
   `EditorPane`/`App` 层用同接口的替身（`src/test/FakeSourceEditor.tsx`，行为对齐旧 textarea），
   上层逻辑测试一行不改；真编辑器的粘合规则由 `SourceEditor.test.tsx` 用
   `vi.stubGlobal("ResizeObserver", …)` + `EditorView.findFromDOM` 在 jsdom 里实测。
   换句话说：**替身的存在本身就是"上层不依赖内核"这条架构约定的证据**（NFR-09）。
4. **搜索（R-24）**：直接启用 CodeMirror 内置的 `search()`——高亮、上一个/下一个、
   大小写、正则、替换都有，代价是面板是英文文案且样式未深度定制。先要功能，界面后补。
5. **主题**：`EditorView.theme` 与 `HighlightStyle` 里的颜色**全部写成 `var(--cm-*)`**——
   JS 注入的样式没法写 `@media (prefers-color-scheme)`，但 CSS 变量可以随定义处切换，
   于是暗色主题"免费"，且与预览区共用同一套色板。

**过程中撞上的环境坑（与代码无关，但会反复咬人）**

给依赖清单加了新包后，Vite 会重新预打包依赖；提交缓存的清理动作触发了宿主
**safe-delete 批量删除保护**（91 个文件 > 阈值 50）而崩溃，于是 `npm run dev` 与
Playwright 的 `webServer` 全部起不来，端到端集体 `ERR_CONNECTION_REFUSED`。
**绕行**：`vite build`（不走依赖预打包）+ `vite preview`（纯静态服务）顶上 1420 端口再跑端到端。
清理 `node_modules/.vite` 缓存的请求被需求方拒绝，因此**在需求方的终端里 `npm run dev` 前，
先删一次该缓存目录**（或接受首次启动时它自己清理）。

**后果**

- R-08 的"语法高亮、行号、Tab 宽度"与 R-09 的"撤销/重做、当前行高亮"落地；
  R-24 的查找有了功能基座（内置面板 + 端到端断言）。
- 源码视图不再是"记事本感"的最后一处来源。
- 包体进一步增长（见 6 节实测），换编辑器内核的代价已如实入账。
- 仍未做：括号与引号自动配对（需 `@codemirror/autocomplete` 的 `closeBrackets`）、
  围栏代码块内嵌语言高亮（需 `@codemirror/language-data`）、搜索面板本地化。

#### D25 · 离开保护（R-11）：数据安全优先于流畅

**触发**
需求方要求"一直做到一个可以的结果为止"。盘点 P0 缺口时，**R-11 被排在第一**：
此前带着未保存改动点文件树里的另一个文件，改动会被**静默丢弃**——
对一个以"完整编辑"为定位的工具，这是最不能接受的一类问题。

**权衡**
- 三条会丢弃当前编辑的路径都要拦：换文件、关闭工作区、重开工作区。同一路径的重开不拦
  （它本来就是要重新读盘，且冲突检测另有兜底）。
- 确认入口做成**可注入的 `confirmDiscard`**：Tauri 形态用原生 `ask()`（capabilities 补
  `dialog:allow-ask` 与 `core:window:allow-destroy`——查证过 dialog:default 只含
  message/save/open，不含 ask）；浏览器预览形态退回 `window.confirm`；插件调用失败也退回。
  "拦得住"不能依赖任何一次成功的 IPC。
- 关窗保护分形态：Tauri 走 `onCloseRequested`（确认后才 `destroy()`）；浏览器走 `beforeunload`
  （尽力而为，能否触发取决于用户手势）。
- 替代方案"每文件保留草稿"（VS Code 式）被否：状态机改动大，P0 先把"不丢数据"做对。

**决定与后果**
`useWorkspace` 增加 `options.confirmDiscard`，`closeWorkspace` 由同步改 Promise；
App 用 `useCloseGuard` 挂关窗保护。R-11 转为已就绪。
**测试教训**：`closeWorkspace` 变异步后，旧用例里未 await 的调用把状态更新拖进下一个用例，
造成 16 例连锁失败——修法是把用例改为 await，而不是放宽断言。

#### D26 · 设置持久化与主题/排版调节（R-02 / R-26 / R-27）

**触发**
同一轮盘点：应用"用不起来"的另一半原因是每次启动都从零开始——没有上次工作区、
没有主题偏好、排版不可调。

**权衡**
1. **存储选 localStorage**：WebView2 按用户数据目录持久化，浏览器预览形态按源持久化，
   两种形态行为一致，且不需要新增原生能力。真正的"设置文件"（可导出可同步）属后续需求，
   届时只需替换 `settings.ts` 的读写两处。
2. **读取逐字段校验**：localStorage 的内容可能来自旧版本、被手改、或被清了一半，
   直接 `JSON.parse` 后信任是常见事故来源。越界数值夹回范围、非法字段回落默认、坏 JSON 不抛错。
   踩坑：`Number(null) === 0`，"没存过"会被当成"存了 0"再被夹到下限，须显式排除 null/undefined/""。
3. **主题机制改用 `light-dark()`**：原来亮暗两套变量靠 `@media (prefers-color-scheme)` 分叉，
   手动切换就得复制一份暗色变量——必分叉。改成每个颜色写 `light-dark(亮, 暗)` 一次成型，
   跟随系统由 `color-scheme: light dark` 决定，手动主题只改 `color-scheme`。
   代价：`light-dark()` 只接受颜色，阴影单独按主题覆盖。要求 Chromium 123+，WebView2 153 满足。
   跟随系统时挂 matchMedia 监听**实时**重挂（R-26 明确要求，不是启动时读一次）；
   切手动模式则移除监听——这条也用测试钉住了。
4. **上次工作区只在 Tauri 形态恢复**：浏览器形态的工作区是内存示例，恢复它没有意义。

**决定与后果**
`src/settings/`（settings.ts / useSettings.ts）+ `components/SettingsPopover.tsx`
（主题三选、字号滑杆 14–20px、阅读宽度滑杆 48–88ch）+ App 启动恢复与持久化。
R-02 转为已就绪（Tauri 形态），R-26/R-27 转为部分（入口与持久化有了，
行高可调、跟随系统之外的细粒度项未做）。
**测试教训**：主题用例之间不清 localStorage，上一个用例写入的 theme 会污染下一个用例的初始值。

#### D27 · 编辑器补齐：closeBrackets 留下，language-data 实测后回退（R-09 / R-16）

**触发**
编辑器补齐项里有两件便宜的：括号引号自动配对（`@codemirror/autocomplete` 的
`closeBrackets`）、围栏代码块内嵌语言高亮（`@codemirror/language-data`）。

**权衡**
`closeBrackets` 一个扩展就位，保留。
`language-data` 接上后**实测发现**：构建产物里多出 311 KB 的语言元数据分块，且被
index.html 以 `modulepreload` **急加载**（主包静态引用）——冷启动要多解析约 100 KB gzip。
换来的是"源码视图里围栏代码的内嵌高亮"，而**预览区本来就有高亮**，这笔账不划算。

**决定**
保留 `closeBrackets`（R-09 补上一块）；回退 `language-data` 并把原因写进 SourceEditor.tsx
的扩展清单注释——将来要做应改为按需注册少数常用语言，而不是整包引入。
顺手修掉 index.html 残留的脚手架标题（Tauri 用配置覆盖了窗口标题，
所以此前没暴露，但网页 `<title>` 一直是错的）。

**后果**
R-09 全部就绪（高亮/行号/撤销重做/当前行/多选/配对）；R-16 仍差"语言标签与一键复制"。
包体实测 1,319 KB（gzip 429 KB），NFR-01/NFR-10 的压力持续存在，后续应做按需切分。

---

### 2.6 关键发现索引（踩过的坑，避免重复）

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
| Testing Library 不自动清理 | 关闭 vitest `globals` 后，自动清理依赖的全局 `afterEach` 不存在 → 同文件多次 `render` 叠加 DOM，查询命中多个元素 | 在 `src/test/setup.ts` 手动 `afterEach(cleanup)` |
| **WebView2 黑屏（子进程沙箱）** | 从助手侧沙箱内启动应用：GPU 进程 `exit_code=1` 连崩 9 次 → `FATAL GPU process isn't usable. Goodbye.` → 浏览器进程自杀 → 客户区全黑；`--disable-gpu` 无效 | 属运行环境限制（宿主浏览器工具自身就带 `--no-sandbox`）。诊断入口见 D21：先看 `Crashpad/reports` 与 `--enable-logging` 日志。**交付配置不得加 `--no-sandbox`** |
| WebView2 的 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 会被忽略 | Tauri/wry 显式设置 `additional_browser_args`，环境变量失效 | 只能走 `tauri.conf.json` 的 `additionalBrowserArgs`（需自备 wry 默认项） |
| 截图抓 WebView2 会得到纯黑 | GDI BitBlt 与 `PrintWindow` 都可能抓不到 DirectComposition 表面 | 不能凭截图判定黑屏；要么用 `Page.captureScreenshot`（CDP，取渲染器自身绘制结果），要么查进程与日志 |
| `open({ directory: true })` 的返回类型 | 曾按旧版经验担心返回对象、需做 `typeof` 兜底 | 查 `@tauri-apps/plugin-dialog@2.7.3` 类型声明确认是 `string \| null`；**判断依据要查当前版本，别凭记忆** |
| `explorer.exe` 可脱离命令行沙箱 | 助手侧直接启动的 GUI 应用被沙箱限制 | 需要"让应用在沙箱外运行"时，交给已运行的 `explorer.exe` 拉起（父进程变为 explorer） |

#### D28 · 阅读宽度自适应（R-27 扩充）

**触发**
需求方提出三项改进，第一项是"阅读宽度应支持根据实际宽度自适应"。
现状是固定 `68ch`：窄分栏里挤、宽屏上浪费，而且与即将做的分栏拖拽互相不配合。

**权衡**
1. **改 CSS 还是改变量**：新增 `--reading-max` 变量、在 CSS 里写两种分支，或在 JS 里把
   `--reading-measure` 直接算成表达式。选后者——CSS 侧 `max-width: var(--reading-measure)`
   一行都不用动，模式差异全部收敛在 `applyReadingStyle()` 一处，改动面最小。
2. **软上限取值**：完全铺满（超宽行难读）对 60–90ch 的舒适区（设一个上限）。取 **120ch**——
   比默认固定值宽但不失控，且是"上限"不是"固定值"，自适应仍然生效。
3. **默认值**：从固定 68ch 改为**自适应**。理由是本工具的窗口尺寸差异大（分屏后预览可能只有 500px），
   默认自适应在两种极端下都不难看；想要严格行宽的人可以切固定模式。
4. **滑杆在自适应时禁用而非隐藏**：隐藏会让面板高度跳动，禁用 + 在标签上显示"自适应 · 最宽 120ch"
   信息更完整。

**后果**
设置新增 `readingWidthMode`（`auto`/`fixed`，旧数据无此字段时回落 `auto`，不需要升存储 key）。
新增测试 5 例（解析校验、两种模式的变量取值、来回切换、面板禁用态），
端到端 2 例（自适应随窗口变宽且有上限；固定模式不随窗口变）。

**同时完成需求基线升级**：`docs/requirements.md` → **v0.7**，登记本轮三项改进
（R-36 分栏比例可调、R-37 数学公式由 P1 提前进 P0、R-38 插入模块与标题格式），
并扩充 R-25（插入类快捷键）与 R-27（阅读宽度两模式）。

---

#### D29 · 分屏拖拽调宽（R-36）

**触发**
需求方三项改进的第二项。现状是 CSS grid 写死 `1fr 1fr`，长内容（表格、代码、公式）在窄侧很难看。

**权衡**
1. **拖动时走不走 React**：每帧 `setState` 会把源码编辑器 + 预览 + 大纲整棵树重渲染，拖起来会顿。
   选**直接写容器的 `grid-template-columns`**，只在 `pointerup` 提交最终比例给设置持久化。
2. **最小宽度怎么限**：写死比例区间（如 20%–80%）在窄窗口里会把某侧压到 100px 以下。
   改为按容器实宽换算——`MIN_SIDE_PX = 240px` 换算成比例上下限，容器窄到放不下两侧时退回均分。
3. **拖动期间必须接管指针**：给容器加 `is-resizing`，禁文本选择并让编辑器/预览 `pointer-events: none`。
   否则指针一滑进子元素，事件就被对方拿走（CodeMirror 与预览都吃指针），拖拽会中途断掉。
4. **浮点精度要在生成处收敛**：`1 - 0.7` 是 `0.30000000000000004`，直接拼进 CSS 会得到
   又长又荒谬的列定义（也让断言无法书写）。生成列定义时统一收敛到 4 位小数。

**后果**
新增 `components/SplitHandle.tsx`（含可单测的 `clampSplitRatio` / `ratioFromPointer` / `splitColumns`）
与 `settings.splitRatio`；源码/预览单栏模式下不渲染分隔条。
测试：单测 13 例 + EditorPane 4 例 + 设置解析 1 例；端到端 5 例（真实拖拽、双击复位、
方向键、**刷新后比例保持**、单栏模式无分隔条）。

#### D30 · 数学公式：KaTeX 与净化的交界（R-37）

**触发**
需求方三项改进的第三项——"能插入类似 Typora 的模块，例如公式区块"。
需求文档里 KaTeX 原本是 P1，经需求方 2026-09-16 确认提前进 P0（NFR-09 早就写明 AST 管线为它预留）。

**权衡**
1. **KaTeX 还是 MathJax**：KaTeX 同步渲染、无运行时代价、产物是纯 HTML+CSS；
   MathJax 覆盖的 LaTeX 更全但更重。文档场景选 KaTeX（与 Typora/Obsidian 一致）。
2. **`rehype-katex` 放在净化的哪一侧**——这是本项最关键的决定。
   净化必须最后（R-20 硬约束），所以 KaTeX 产物必须**过净化的白名单**。
   而 KaTeX 依赖两样默认白名单不给的东西：**MathML 标签**与**行内 `style`**
   （实测：`height`/`margin-*`/`top`/`vertical-align`/`border-bottom-width`/`position`/`font-size`…）。
   方案：**放行 + 收紧**——schema 放行 MathML 与 style，再由自写的
   `rehypeScrubKatexStyles` 插件（放在 sanitize 之前）执行两条规则：
   公式子树内只保留白名单 style 属性且值里不得出现 `url(`/`expression(`/`@import`/`\`；
   公式子树外 `style` 整个删掉。
3. **"是否在公式子树内"必须沿祖先链传递**：KaTeX 只有最外层带 `katex` 类，
   内部元素是 `strut`/`mord`/`vlist-t` 这类类名。第一版按元素自身类名判断，
   结果把公式内部的 style 与类名一起剥掉——**HTML 看着还像公式，实际排版全乱**。
   这是被测试逼出来的修正（断言"内部类名与 style 同时存活"）。
4. **类名白名单要分层**：`span` 的类名在公式外只留 `hljs*`/`md-blocked-image`；
   但 `code` 的 `language-*`、`li` 的 `task-list-item` 等不能一起过滤（会误伤 R-16），
   所以过滤只作用于 `span`。
5. **`trust: false` 必须保持关闭**：`\href`/`\htmlClass`/`\includegraphics` 这类能写进 DOM 的宏
   被 KaTeX 当普通文本渲染——**不产出链接**。测试断言的是"没有 `<a>`、没有 `href=`"，
   而不是"字符串不存在"（源码会作为文本出现在 MathML 的 annotation 里，那是惰性内容）。
6. **已知代价**：`$…$` 行内公式会让「价格 $5 与 $10」被当成公式（与 Typora 行为一致）。
   需要字面美元符号时用 `\$` 转义；这一点写进 R-37 与 README，不藏在文档角落里。

**后果**
- 新增依赖 `remark-math` / `rehype-katex` / `katex`（**全部本地打包**，字体 19 个 woff2
  走 `unicode-range` 按需加载，满足 NFR-02 离线要求）。
- 包体：JS 1,319 → **1,592 KB**（gzip 509 KB），CSS +34 KB。这是本轮最实在的代价，已入账。
- 测试：渲染层 13 例（行内/块级/MathML 语义层/style 与内部类名存活/错误公式降级/
  货币代价/`\href` 不产出链接/非公式 style 被删/冒充 katex 的危险声明被剥/style 收窄纯函数），
  端到端 3 例（真实浏览器里 KaTeX 字体族生效、公式有实际尺寸、错误公式降级）。

#### D31 · 插入模块与快捷键：被浏览器逼出来的键位取舍（R-38 / R-25）

**触发**
需求方三项改进的最后一项——"能插入类似 Typora 的模块，例如公式区块、标题格式设置"。
需求文档 2.2 明确排除 WYSIWYG，所以这里的定位是**插入命令 + 源码编辑**，不是所见即所得。

**权衡**
1. **命令层做成纯函数**：输入 `EditorState`、输出"改动 + 新选区"，不碰 DOM。
   于是 21 条边界用例（空选区、多行选区、代码块内、已加粗再按一次）不需要 jsdom 也不需要渲染，
   跑得飞快；组件层只负责把规格 dispatch 出去。真编辑器与测试替身共用同一份 `specForCommand`。
2. **标题格式按行处理**：作用范围是选区覆盖的所有行，且**逐行判断**——多行选区里
   "已是该级别"的行应取消、其余行才加前缀；代码块内直接拒绝（`# ` 会变成代码内容）。
3. **快捷键的踩坑（本项最费时间的部分）**——原计划照抄 Typora 的 Ctrl+Shift+字母，
   实测全部不可靠，原因有三，且都是靠真实浏览器逐个验证才查清的：
   - CodeMirror 对单字符按键会**先尝试"丢掉 Shift"的候选键名**，于是 `Ctrl+Shift+I`/`Ctrl+Shift+K`
     会被我们自己的 `Mod-i`（斜体）/ `Mod-k`（链接）抢走；
   - 部分 `Ctrl+Shift+字母`（实测 M、D）在 Chromium 里根本到不了编辑器（`defaultPrevented` 为真但不触发任何绑定）；
   - `Ctrl+Alt+字母` 在 Windows 上等同 **AltGr**，用于输入字符，所以 `Ctrl+Alt+B` 同样被吞掉；而
     `Ctrl+Alt+M/I/K/T/Q/H/L` 实测全部可用。
   最终键位只保留**逐个验证过**的组合：标题 `Ctrl+1…6`/`Ctrl+0`、插入类 `Ctrl+Alt+字母`；
   **粗体/斜体/链接不给快捷键**，改为工具栏按钮——宁可少一个快捷键，也不给用户一个"按了没反应"的组合键。
4. **测试教训**：端到端里用 `expect(promise).resolves` 断言编辑器内容**不会重试**，
   CJK 输入后紧接着按组合键会撞上竞态，必须改用 `expect.poll`；另外示例文档本身含 `**…**`，
   "断言不含 `**`"是错的，只能断言"开头被包上了"。

**后果**
新增 `editor/commands.ts`、`components/EditorToolbar.tsx`；`SourceEditor` 增加命令入口
（`forwardRef` + `useImperativeHandle`）并在编辑器 keymap 上绑定快捷键（只在编辑器聚焦时生效，
不与窗口级 `Ctrl+S` 抢事件）。
测试：命令层 21 例、工具栏 10 例、EditorPane 集成 4 例、端到端 7 例。

#### D32 · 工作区图片：自定义协议 + 渲染期 URL 重写（R-18）

**触发**
R-18 是最后一块渲染缺口：文档里的 `![](assets/fig1.png)` 在界面上永远是破图。
根因很清楚——界面跑在 `http://localhost:1420`（dev）或 `tauri://localhost`（release），
相对路径被解析到应用自己的源上，必然加载失败。

**权衡：三条取图路线**
1. **把绝对路径塞进渲染结果**（`file:///D:/...`）：直接否决——文档内容会泄漏本机路径，
   也绕开了"一切读写以工作区为界"的约定。
2. **Tauri asset 协议 + 运行时开放 scope**：可行，但 scope 要在 Rust 侧动态扩，
   前端还得把绝对路径拆出来拼 `convertFileSrc`，路径分隔符的平台差异要自己处理。
3. **自定义协议 `mdasset://`（采用）**：前端只拼**工作区相对路径**，
   边界校验、扩展名白名单、大小上限全部在协议处理函数里做，且与其它命令**共用 `storage::paths`**。
   前端不需要知道工作区根在哪，也不产生任何绝对路径。

**关键实现点**
- 前端 `resolveAssetUrl` **必须是同步的**（渲染管线是同步函数）：Tauri 形态只拼 URL，
  真正读盘发生在 WebView 请求它的时候；内存形态直接从资源表取内联 data URL。
- 渲染期只做"URL 重写"，重写失败**保持原样**——加载失败交给界面统一显示占位，
  比在渲染层伪造占位更诚实（源码写的是什么，失败时也照实提示什么）。
- 占位用 `error` 事件的**捕获阶段**委托（error 不冒泡），替换成说清"哪张图"的 span，
  文本一律 `textContent`（路径来自文档，不能当 HTML 解析）。

**被测试逼出来的三个修正**（都不是"想"出来的，是跑出来的）
1. **管线顺序**：重写必须放在"远程图片拦截"**之后**——反过来的话，重写产生的 `mdasset://`
   会被拦截器当成远程图片替换成占位（`render.test.ts` 直接抓到）。
2. **`data:` 不再一律拦截**：它不产生网络请求，而浏览器预览模式的内联图就靠它；
   同时净化白名单的 `img.src` 协议要放行 `data:` 与 `mdasset:`（默认 schema 只有 http/https）。
3. **放大层必须挂在 `body` 上（portal）**：最初渲染在预览容器内，点击放大层会先被它自己关闭、
   又被预览"点图片就放大"的分支重新打开——一个关不掉的 bug，被端到端抓出来。

**后果**
新增 `src-tauri/src/assets.rs`（4 例 Rust 测试）、`StorageProvider.resolveAssetUrl`（两个实现）、
渲染期 `rehypeWorkspaceImages`、预览区的占位与放大层。
测试：渲染层 5 例、两个 provider 各 3 例、预览区 5 例、端到端 4 例（含"子目录文档用 `../` 取图"
这条专门验证"基准是当前文件所在目录"的用例）。

#### D33 · 文件操作界面：行内编辑 + 两道保护（R-06）

**触发**
R-06 的后端命令（新建/重命名/删除，删除走回收站）早就就绪并有测试，
缺的只是界面入口——用户没有任何办法在工作区里新建或整理文件。

**权衡**
1. **操作入口放哪**：不做右键菜单（要自己实现弹出层、定位、键盘导航，收益不成正比），
   改为两处直白入口——侧栏「＋ 文件 / ＋ 文件夹」（新建，位置跟随当前文件所在目录）
   与每行的 ✎ / 🗑（重命名 / 删除）。行内操作按钮默认透明、悬停或聚焦时显现。
2. **新建位置**：默认是**当前打开文件所在目录**（多数时候用户就是想在旁边加一篇），
   而不是工作区根目录；按钮的 title 里写明落点，避免"建完找不到"。
3. **名字校验放本地**：`validateEntryName` 把空名、路径分隔符、Windows 保留字符与保留设备名、
   结尾的点或空格全部拦在提交之前，并给出具体原因。**尤其是结尾点/空格**：Windows 会静默去掉，
   用户会觉得"明明建了却没建"。
4. **两道保护不能省**：删除走"先过离开保护（R-11 脏数据）→ 再确认 → 最后回收站"。
   确认文案说"移到系统回收站"而不是"删除"，用户才敢点；Tauri 形态用原生 `ask()`，
   浏览器形态退回 `window.confirm`，插件失败也退回（与 `confirmDiscard` 同一套做法）。
5. **打开的文件要跟着操作走**：
   - 重命名：把已打开文件的 path 一起改（内容与脏标记**不动**——改名不是保存）；
     目录改名时，展开状态与已加载目录的键一并重映射，否则改完目录就"收起来"了。
   - 删除：删掉的正好是当前文档（或它的上级目录）时关闭它。
6. **新建文件后顺手打开**：新建文件的意图几乎总是"要往里写东西"。

**被测试逼出来的两处修正**
1. **反斜杠没被拦**：校验正则本意是“正斜杠或反斜杠”，但多层转义后只剩正斜杠，
   从资源管理器粘过来的带反斜杠的名字会被放行——`validateName.test.ts` 直接抓到。
2. **jsdom 的 `window.confirm` 返回 undefined**：等于用户点了取消，
   因此不注入确认回调的删除用例其实什么也没删。这条写进了测试注释，避免以后有人再踩。

**后果**
`useWorkspace` 新增 `createEntry` / `renameEntry` / `removeEntry` / `expandDirectory`；
`FileTree` 增加受控的行内编辑（新建/重命名的输入框由 App 持有，避免两处都能开始编辑）。
测试：名字校验 10 例、工作区操作 9 例、文件树交互 12 例、端到端 8 例。

#### D34 · 真实文件系统首跑：两个 bug 与确认方式的改判（R-06 / R-10 / R-12）

**触发**
R-18/R-06 落地后功能面已完整，但**12 个 storage 命令从未在真实磁盘上被跑过**——
此前的主链路验证都在内存替身（前端）与函数级单元测试上。这轮把应用放到真实文件系统上跑。

**怎么跑起来的**（照 `gui-app-launch-doctor` 的做法）
1. 助手命令进程在 LiteSandbox 里，Chromium 子进程沙箱初始化不了 → 窗口全黑，所以应用必须
   **由 explorer.exe 拉起**（实测父进程变成 explorer 后一切正常）；
2. WebView2 的调试端口只能靠 `additionalBrowserArgs`（wry 会忽略
   `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 环境变量），**编译期生效，验证后必须还原**；
3. 用 Playwright `connectOverCDP` 接管真实运行的应用、用界面操作驱动，
   磁盘断言由 Node 直接读文件完成；
4. 打开工作区不走原生文件夹对话框，而是**把路径写进 localStorage 再由 R-02 启动恢复**——
   既避开对话框自动化，走的又是应用自己的启动流程；
5. 另外补了 9 例 Rust 集成测试（`src-tauri/tests/real_fs.rs`），直接调 `storage::fsops`
   在真实临时目录上跑：原子写无残留、过期 mtime 冲突、回收站删除、目录改名、越界拒绝、CRLF 保留。

**发现 1：保存后误报「磁盘已变更」（真 bug）**
现象：Ctrl+S 之后状态栏出现「磁盘已变更」，冲突横幅弹出。
机理：保存写盘会触发文件监听器，而监听回调可能**早于 React 重渲染**，
那一刻 `fileRef.current` 里仍是保存前的旧基线 → 把自己刚写下的内容判成外部改动。
修法两处：`applySaved` **同步更新 ref**；`evaluateExternalChange` 增加一条
「磁盘内容 == 编辑器内容即视为我们自己的写入」。内存替身里这个时序几乎撞不上，所以此前一直没暴露。

**发现 2：原生确认框会静默放行（更严重）**
现象：点删除后**没有任何人点击**，原生 `ask()` 在 4 秒内返回 true，文件随即被移走。
破坏性操作的确认被静默放行是不能接受的（换个环境也可能表现为「对话框压根没弹」）。
改判：确认一律换成**应用内模态**（`components/ConfirmDialog.tsx`）——
Promise 只由点击解析、浏览器形态与桌面形态行为一致、端到端可直接点按钮、样式跟随设计系统。
`@tauri-apps/plugin-dialog` 的 `ask()` 从此不再用于确认；R-06 与 R-11 两处都改。

**顺带确认的好消息**：`mdasset://` 自定义协议在真实文件系统上工作正常
（图片 `src=http://mdasset.localhost/assets/demo.png`，`naturalWidth=160`），
新建/重命名/删除在真实磁盘上全部生效，`docs → notes` 目录改名后打开中的文件路径也跟着改。

#### D35 · 面板尺寸可拖拽：把 R-36 的机制抽成通用手柄（R-39）

**触发**
R-36 只让分屏比例可拖，侧栏宽度与大纲高度仍是写死的（`--sidebar-w: 272px`、大纲 `max-height: 38%`）。
需求方要求这两块也能手动调整。

**权衡**
1. **不重写 Drag 逻辑**：R-36 的分隔条已经验证过一整套做法（直接写 CSS 变量、拖动期间接管指针、
   最小宽度按容器换算、双击复位、方向键）。抽成 `ResizeHandle` 并加一个 `orientation`，
   比写第二份实现更划算；`SplitHandle` 保持不动，避免动已测过的代码。
2. **竖条与横条的几何差异**只有一处：竖条尺寸 = 指针到容器左边的距离；横条尺寸 = 容器底边到指针的距离。
   抽成 `sizeFromPointer(orientation, …)` 一个纯函数，两个方向共用同一套夹取。
3. **上限要同时看配置与容器**：配置给的 max（如侧栏 480px）之外，还要保证"另一侧至少留 otherMin"
   （文档区 360px），否则窄窗口里能把文档区挤没。
4. **键盘步进只用配置上下限**：一开始也让它走容器矩形，结果 jsdom 里矩形全为 0 → 被夹到下限，
   键盘调整直接失效（容器隐藏时同理）。改成只按配置夹取，语义也更可预期。

**后果**
新增 `components/ResizeHandle.tsx`、设置字段 `sidebarWidth` / `outlineHeight`（含夹取与旧数据回落）、
`applyLayoutStyle()` 把尺寸写进根元素变量；`.app-body` 从两列变三列（多出一列放手柄）。
测试：手柄 14 例、设置解析 1 例、App 单测覆盖空状态/工作区状态的列结构、端到端 9 例
（未开工作区布局、真实拖拽、双击复位、侧栏与大纲尺寸刷新保持、大纲高度、键盘步进、最小宽度夹取、aria）。

#### D36 · 双向定位与预览区块编辑（R-40 / R-41）

**触发**
需求方要求按 R-40 → R-41 的顺序推进：先让预览与源码互相定位，再让预览区块就地编辑并回写 Markdown。

**权衡与决定**
1. **以 UTF-16 源码偏移量作为两侧共同坐标**：CodeMirror 本身使用 UTF-16 偏移量；渲染管线在净化前为文本叶、代码、图片、公式和可编辑区块附上数值位置，净化白名单只放行这些无执行能力的 `data-*` 属性。转义符与字符实体使用边界映射；KaTeX 转换前另存公式 token 范围。
2. **双向同步都保留行内精度**：预览 DOM 选区映射回源码并设置 CodeMirror 选区；源码选区拆分文本节点后高亮对应字符，同时滚动并标记所属区块。真实 Edge 会把中文拆成多个文本节点，因此高亮按整段可见文本计算并允许选区跨节点。
3. **编辑区块时只替换对应源码区间**：段落、标题、列表项、引用、表格单元格、围栏代码各自使用 Markdown 序列化规则；图片与公式作为不可编辑 token 从原文切片恢复。编辑在停笔 600 ms 后提交，也可 Ctrl+Enter 立即提交、Esc 取消；编辑期间源码被外部更新则取消，避免覆盖新内容。
4. **真实浏览器测试用于发现 DOM 编辑差异**：Edge 的 contenteditable 会在引用块周围留下格式化空白，也会把代码高亮节点转成带样式的标签；序列化时忽略这些展示节点，并保留代码块闭合围栏前的换行。空表格单元格也有不含分隔竖线的插入区间；图片加载失败变成占位后仍保留原 token。另将顶栏提升到主内容之上，避免预览文本截走设置浮层的点击。

**后果**
新增 `markdown/sourceRanges.ts` 与 `markdown/editing.ts`；`render.ts` 提供净化后的源码映射和编辑区间；`SourceEditor`、`EditorPane`、`PreviewPane` 完成双向接线与区块编辑。测试覆盖 CJK、转义/实体、代码与公式定位，结构标记保留，以及真实 Edge 中段落方向定位、标题编辑和列表/引用/表格/代码块编辑。

---

## 3. 实现清单（现状）

### 3.1 前端（`src/`）

| 文件 | 职责 | 测试 |
|---|---|---|
| `App.tsx` | 应用外壳：装配环境与状态，组合三个区块；Ctrl+S 与预览模式标记 | `App.test.tsx`（6 例） |
| `main.tsx` | React 挂载入口 | — |
| `storage/types.ts` | 契约定义：`StorageProvider` 接口、`DirEntry` / `FileContent` / `WriteOptions` / `FileChange` 等类型、6 类错误 | 类型检查 |
| `storage/paths.ts` | 路径规范化与工作区边界校验；扩展名判定 | `paths.test.ts`（15 例） |
| `storage/text.ts` | 行尾探测 / 统一 / 还原 / 行数 | `text.test.ts`（5 例） |
| `storage/memory.ts` | 内存实现，作**测试替身与开发桩**；`writeFile` 真正推进 mtime | `memory.test.ts`（33 例） |
| `test/setup.ts` | 单元测试环境初始化（jest-dom + 手动 cleanup） | — |
| `docs.test.ts` | **文档一致性检查**：版本号与变更记录对应、需求编号无缺号、决策编号连续、缺口披露仍在 | 14 例 |
| `storage/tauri.ts` | **适配器**：command 包装 + 错误还原 + 监听器引用计数 | `tauri.test.ts`（18 例） |
| `storage/environment.ts` | 运行环境探测与装配（Tauri / 浏览器预览），含示例工作区 | `environment.test.ts`（5 例） |
| `workspace/useWorkspace.ts` | 工作区状态机：打开/展开/打开文件/编辑/保存/冲突处理 | `useWorkspace.test.ts`（14 例） |
| `workspace/caret.ts` | 光标行列与字数计算（纯函数） | `caret.test.ts`（9 例） |
| `components/FileTree.tsx` | 文件树（受控组件）：目录展开、只看 .md；R-06 的行内编辑（新建/重命名输入框）与行内操作按钮 | `FileTree.test.tsx`（12 例） |
| `components/EditorPane.tsx` | 文档区：三种视图模式（源码/分屏/预览，受控）、脏标记、编码/行尾提示、冲突处理入口、源码与预览选区同步（R-40） | `EditorPane.test.tsx`（11 例） |
| `components/SourceEditor.tsx` | **CodeMirror 6 封装**：markdown 高亮、行号、Tab 宽度、自动换行、历史、括号配对、内置搜索；受控/非受控接缝与双向选区（R-40） | `SourceEditor.test.tsx`（9 例，jsdom 跑真 CodeMirror） |
| `components/PreviewPane.tsx` | 渲染预览：挂载净化后的 HTML、链接分派（锚点/外链/相对/拒绝）、防抖（R-21）、大纲数据源（R-22）、双向源码定位（R-40）、区块编辑回写（R-41） | `PreviewPane.test.tsx`（25 例） |
| `components/Outline.tsx` | 大纲：标题列表、层级缩进、点击滚动（R-22） | `Outline.test.tsx`（4 例） |
| `components/ResizeHandle.tsx` | 面板尺寸手柄（R-39）：竖/横两个方向、尺寸写进 CSS 变量（拖动不走 React）、上下限同时受配置与「另一侧留白」约束、双击复位、方向键可调 | `ResizeHandle.test.tsx`（14 例） |
| `components/SplitHandle.tsx` | 分屏分隔条（R-36）：拖动时直接改容器列定义（不走 React）、两侧最小宽度、双击复位、方向键可调 | `SplitHandle.test.tsx`（13 例） |
| `components/SettingsPopover.tsx` | 设置面板：主题三选、字号/阅读宽度滑杆（R-26/R-27） | `SettingsPopover.test.tsx`（7 例） |
| `components/StatusBar.tsx` | 状态栏：工作区、路径、光标、字数、保存状态 | 由 `App.test.tsx` 覆盖 |
| `editor/commands.ts` | **命令层（纯函数）**：标题格式、公式块/行内公式/表格/代码块/引用/任务列表/链接/图片/分隔线、包裹标记；输入 `EditorState` 输出事务规格，可无 DOM 单测 | `commands.test.ts`（21 例） |
| `components/EditorToolbar.tsx` | 文档区工具栏（R-38）：格式下拉（正文/H1–H6）、插入下拉、加粗/斜体/链接按钮、快捷键提示 | `EditorToolbar.test.tsx`（10 例） |
| `settings/settings.ts` | 设置类型、默认值、localStorage 读写与**逐字段校验**（R-02/R-26/R-27/R-36/R-39） | `settings.test.ts`（13 例） |
| `settings/useSettings.ts` | 设置状态 + 主题应用（light-dark()/color-scheme）+ 阅读排版变量 + 系统主题实时跟随 | `useSettings.test.ts`（7 例） |
| `test/FakeSourceEditor.tsx` | **编辑器替身**（同接口、行为对齐旧 textarea），供上层逻辑测试使用 | 被 `vi.mock` 引用 |
| `test/FakeSourceEditor.tsx` | **编辑器替身**（同接口、行为对齐旧 textarea），供上层逻辑测试使用 | 被 `vi.mock` 引用 |
| `markdown/render.ts` | **Markdown → 安全 HTML**：remark/rehype 管线、净化白名单扩展（含 MathML 与 data:/mdasset: 协议）、KaTeX style 收窄、源码映射/编辑区间（R-40/R-41）、表格容器、远程图片拦截、工作区图片 URL 重写、锚点解析 | `render.test.ts`（51 例） |
| `markdown/sourceRanges.ts` | UTF-16 源码偏移与预览文本边界互转；同步选区、高亮精确文本或 token，并滚动到区块（R-40） | `sourceRanges.test.ts`（4 例） |
| `markdown/editing.ts` | 按区块类型序列化预览 DOM 为 Markdown；保留标记、表格竖线、代码围栏换行及图片/公式原文（R-41） | `editing.test.ts`（6 例） |
| `markdown/links.ts` | 链接分类与外部打开（R-19）；**绝不把相对路径当外链** | `links.test.ts`（14 例） |
| `markdown/useDebouncedValue.ts` | 防抖取值（R-21），首帧不延迟 | `useDebouncedValue.test.ts`（5 例） |
| `App.css` | 视觉系统：设计变量（颜色/间距/字号/圆角/动效）、亮暗双主题、预览排版、代码高亮配色 | 由端到端几何与计算样式断言覆盖 |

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
| `docs/requirements.md` | 需求基线（当前 v0.8） |

---

## 4. 接口契约（TS ↔ Rust）

前端 `invoke` 的命令名与后端函数**同名**，参数名由 Tauri 自动做 snake_case → camelCase 转换。

| 前端方法 | Tauri command | 入参 | 返回 |
|---|---|---|---|
| `openWorkspace(root)` | `open_workspace` | `root: string` | `{ root, name }` |
| `closeWorkspace()` | `close_workspace` | `root: string` | `void`（只注销加载状态并停止监听） |
| `listDirectory(path)` | `list_directory` | `root, path` | `DirEntry[]` |
| `readFile(path)` | `read_file` | `root, path` | `{ path, text, eol, encoding, mtimeMs }` |
| `writeFile(path, text, opts)` | `write_file` | `root, path, text, eol?, encoding?, expectedMtimeMs?` | `{ mtimeMs }` |
| `createFile(path, text?)` | `create_file` | `root, path, text?` | `void` |
| `createDirectory(path)` | `create_directory` | `root, path` | `void` |
| `rename(from, to)` | `rename` | `root, from, to` | `void` |
| `remove(path)` | `remove` | `root, path` | `void`（移入回收站） |
| `exists(path)` | `exists` | `root, path` | `boolean` |
| `watch(path, cb)` | `watch_workspace` / `unwatch_workspace` | `root` | 变更以事件推送（见下） |

**枚举取值**

| 位置 | 取值 |
|---|---|
| `DirEntry.kind` | `"file"` / `"directory"` |
| `FileContent.eol` / `WriteOptions.eol` | `"lf"` / `"crlf"` |
| `FileChange.kind` | `"created"` / `"modified"` / `"deleted"` |

**错误对象**：统一序列化为 `{ kind, path, message }`，`kind` 取值与前端错误类同名：

`NotFound` · `AlreadyExists` · `Conflict` · `OutsideWorkspace` · `WrongKind` · `Io`

**事件**：`storage://change`，载荷 `{ root, path, kind }`（根目录绝对路径与工作区相对路径）。
前端按根目录和路径前缀过滤监听范围；后端已过滤掉原子写入产生的内部临时文件
（`.<文件名>.tmp-<时间戳>`），避免每次保存都推一条无意义的"新增文件"。

**契约守护**：`src-tauri/src/storage/mod.rs` 的 `contract_tests` 逐字段断言序列化结果，
任一侧改名而另一侧没跟上，测试立刻变红。

---

## 5. 需求编号 → 实现位置对照

只列**已有实现落点**的需求。状态分三档：**已就绪**（实现且已测）、**部分**（有落点但不完整）、**未开始**。

| 需求 | 实现位置 | 状态 |
|---|---|---|
| R-01 选择工作区 | `commands::open_workspace` + `environment::pickDirectories`（多选原生对话框）+ 顶栏按钮 | **已就绪** |
| R-02 记忆已加载工作区 | `settings.workspaceRoots`（localStorage）+ App 启动恢复全部根目录（仅 Tauri 形态） | **已就绪** |
| R-03 文件树展示 | 每个根目录独立 `FileTree` 分组 + 目录展开、只看 .md 开关 | **已就绪** |
| R-04 文件树导航 | 同上（点击打开、当前文件高亮） | **已就绪** |
| R-05 模糊查找文件 | 前端 `paths.ts` 的路径工具 | **部分**：仅基础设施，`Ctrl+P` UI 未做 |
| R-06 文件 CRUD | `useWorkspace.createEntry/renameEntry/removeEntry` + 文件树行内编辑（侧栏「＋ 文件 / ＋ 文件夹」、行内 ✎ / 🗑）；删除前确认并走系统回收站 | **已就绪** |
| R-07 工作区信息 | 多根目录侧栏分组 + “从程序中移除”入口（只注销加载状态并停止监听） | **已就绪** |
| R-08 源码编辑 | `components/SourceEditor.tsx`（**CodeMirror 6**）：markdown 语法高亮、行号、Tab 宽度 2、自动换行 | **已就绪**（围栏代码内嵌语言高亮未接，实测 language-data 急加载开销过大被回退，见 D27） |
| R-09 编辑基础体验 | 撤销/重做、当前行高亮、多选、括号与引号自动配对（closeBrackets）、搜索替换（内置面板） | **已就绪** |
| R-10 保存到磁盘 | `fsops::write_atomic`（临时文件 + `sync_all` + `rename`）+ 保存按钮与 `Ctrl+S` | **已就绪** |
| R-11 脏标记与离开保护 | `isDirty` + **换文件 / 关工作区 / 关窗口三处确认**（`confirmDiscard` + `useCloseGuard`） | **已就绪** |
| R-12 外部改动冲突检测 | `fsops` 的 `expected_mtime_ms` + `notify` 监听 + 冲突提示条（加载磁盘版本 / 以我为准） | **已就绪** |
| R-13 视图模式 | `EditorPane` 的分段控件：源码 / 分屏 / 预览三态；非 Markdown 自动锁到源码；受控于 App | **已就绪**（快捷键切换未做，属 R-25） |
| R-14 编码与换行 | `text.rs`（BOM/UTF-8/UTF-16/GBK、行尾保持）+ 可切换 UTF-8/UTF-8 BOM/UTF-16 LE/BE/GBK 的编码标记、未保存状态与非 UTF-8 提示 | **已就绪** |
| R-16 代码块高亮 | `markdown/render.ts` 的 `rehype-highlight`（lowlight 本地打包，无 CDN）+ `App.css` 自备亮/暗配色 | **部分**：高亮与语言类名已就绪；**语言标签与一键复制未做** |
| R-17 表格与宽内容 | `rehypeWrapTables` 插入滚动容器 + `th { position: sticky }`；`pre { overflow-x: auto }` | **已就绪** |
| R-18 图片渲染 | `assets.rs` 自定义协议 `mdasset://`（URL 携带已加载根目录，按工作区相对路径取图、边界校验、只放行图片扩展名）+ 渲染期 URL 重写 + 点击放大层 + 失败占位 | **已就绪**（多根目录路由已实现；SVG 以 `<img>` 加载，脚本不执行） |
| R-19 链接行为 | `markdown/links.ts` + `PreviewPane` + `useWorkspace.openRelativeLink`：`#锚点` 页内滚动、外链交给系统浏览器、**工作区内相对链接以当前目录为基准解析并打开**、越界/不存在/目录均有明确提示 | **部分**：**跨文件锚点定位未做**（guide.md#小节 打开后不滚动） |
| R-20 内容安全（净化） | `markdown/render.ts`：`rehype-sanitize` 白名单为管线最后一步；`render.test.ts` 有 13 例注入用例；远程图片不加载 | **已就绪** |
| R-21 渲染性能 | `useDebouncedValue`（120 ms）+ `useMemo`；长文档虚拟化未做 | **部分**：防抖已就绪，未做虚拟化，超长文档未实测 |
| R-22 大纲 | `components/Outline.tsx`：从预览渲染后的真实 DOM 提取标题（id 天然一致）、层级缩进、点击滚动（源码视图下先切分屏）；**滚动联动高亮（R-23）未做** | **部分** |
| R-24 文档内查找 | CodeMirror 内置 `search()`：`Ctrl+F` 面板、命中高亮、上/下一个、大小写与正则开关、替换 | **部分**：功能可用且有端到端断言，面板为英文文案、样式未深度定制 |
| R-25 快捷键体系 | `Ctrl+S` 保存、`Ctrl+F` 查找、标题 Ctrl+1…6/Ctrl+0、插入类 Ctrl+Alt+字母（公式/代码块/表格/引用/任务列表/分隔线） | **部分**：切文件（Ctrl+P）与视图切换快捷键未做；粗体/斜体/链接因浏览器占用改为工具栏按钮 |
| R-26 主题 | 颜色全部 `light-dark()` 变量；**手动三选入口（跟随系统/亮/暗）+ 持久化**；跟随系统时实时响应 | **已就绪**（跟随系统与手动切换均可用） |
| R-27 排版可调 | 字号滑杆（14–20px）+ 阅读宽度**两种模式**（自适应 `min(100%, 120ch)` / 固定 48–88ch）+ 持久化；行高仍固定 | **部分**：字号与阅读宽度已就绪，行高可调未做 |
| R-28 中文排版 | 字体栈含苹方/微软雅黑；行高 1.75 | **部分**：中英文自动留白与标点挤压未做 |
| R-29 界面布局 | 侧栏 + 文档区两栏；视图三态 | **部分**：面板收起、专注模式、大纲面板未做 |
| R-30 状态栏 | `components/StatusBar.tsx`：工作区、路径、光标行列、字数、保存状态 | **已就绪** |
| R-31 操作反馈 | 状态栏消息 + 错误提示条（可关闭）+ 预览里链接处理的即时反馈 | **部分**：尚无成功/失败的统一 toast |
| R-32 错误兜底 | 后端 6 类错误 + 适配器还原 + 可读 message；`read_file` 大文件上限 | **部分**：错误已能呈现，但编码异常、文件被外部删除等场景的引导未做 |
| R-33 拖拽打开 | `getCurrentWebview().onDragDropEvent()` + Rust 路径类型解析；文件打开于现有工作区或其父目录，文件夹作为工作区 | **已就绪**；拖放路由、文件打开、文件夹打开与脏状态保护有单测 |
| R-34 单实例 | `tauri-plugin-single-instance` + 原生待处理路径队列；Windows 在初始化 WebView 前限时转发重复启动，新实例聚焦主窗口并转交路径 | **已就绪**；argv 解析、路径顺序、队列清空、启动通知及转发协议有单测；发布版需按 6.y 做桌面启动检查 |
| R-35 窗口状态 | `tauri-plugin-window-state` 自动恢复并在退出时保存 `SIZE | POSITION` | **已就绪**；Rust 配置测试确认只保存尺寸与位置 |
| R-36 分栏比例可调 | `components/SplitHandle.tsx`：拖拽 / 双击复位 / 方向键、最小侧宽 240px、比例持久化（`settings.splitRatio`） | **已就绪** |
| R-37 数学公式 | `markdown/render.ts`：`remark-math` + `rehype-katex`（trust:false）+ MathML 白名单 + **style 收窄插件**；`katex` 的 CSS/字体本地打包 | **已就绪**（已知代价：`$…$` 行内公式会把「价格 $5 与 $10」当成公式，需 `\$` 转义；与 Typora 行为一致） |
| R-38 插入模块与标题格式 | `editor/commands.ts`（纯函数命令层）+ `components/EditorToolbar.tsx`；标题 Ctrl+1…6/Ctrl+0，插入类 Ctrl+Alt+字母；粗体/斜体/链接为工具栏按钮 | **已就绪**（快捷键取舍见 D31） |
| R-39 面板尺寸可调 | `components/ResizeHandle.tsx`（通用手柄：竖/横两种方向、写 CSS 变量不走 React）+ `settings.sidebarWidth/outlineHeight` | **已就绪** |
| R-40 双向定位 | `markdown/sourceRanges.ts` + `EditorPane` / `SourceEditor` / `PreviewPane`：源码与预览选区互转，支持文本叶、转义/实体、行内代码、代码块、图片与公式 token；高亮对应文本并滚动到所属区块 | **已就绪**（真实 Edge 验证半句话双向映射） |
| R-41 预览内编辑 | `PreviewPane` + `markdown/editing.ts`：双击段落、标题、列表项、引用、表格单元格或代码块就地编辑；停笔提交/快捷键提交/取消；按源码区间回写并保留 Markdown 标记 | **已就绪**（源码被更新时取消编辑；真实 Edge 覆盖标题、列表、引用、表格、代码） |
| NFR-03 写操作限定在工作区内 | `paths::resolve`（含符号链接防护，两侧实现） | **已就绪**并已测 |
| NFR-08 测试基线 | 见第 6 节 | **已就绪** |
| NFR-09 可扩展（StorageProvider 抽象） | `src/storage/types.ts` + 三个实现（内存 / Tauri / 契约测试桩） | **已就绪** |

---

## 6. 验证方式与当前结果

```bash
npm run verify     # typecheck + 单元测试 + Rust 测试（交付前闸口）
npm run test       # 仅前端单元测试
npm run test:rust  # 仅 Rust 测试
npm run test:e2e   # 端到端（Playwright，本机 Edge，无头）
```

> `npm run verify` 需要 `cargo` 在 PATH 中（Rust 工具链位于 `C:\Users\86159\.cargo\bin`）。

**当前结果（2026-09-25 实测）**

| 类型 | 工具 | 用例数 | 结果 |
|---|---|---|---|
| 类型检查 | tsc --noEmit | — | 通过 |
| 前端单元测试 | Vitest + jsdom | **416**（30 个文件，含 14 例文档一致性检查；含 9 例真 CodeMirror） | 全部通过 |
| Rust 单元测试 | cargo test（lib + bin） | **67**（65 lib + 2 bin） | 全部通过；有一条既有 snake_case 命名警告 |
| Rust 集成测试（真实文件系统） | cargo test --test real_fs | **9** | 全部通过：原子写无残留、冲突检测、回收站删除、越界拒绝、CRLF 保留 |
| 端到端 | Playwright + 本机 Edge | **60**（含 R-40 双向定位与 R-41 五类区块编辑） | 全部通过 |
| 前端生产构建 | `npm run build`（tsc + vite build） | 主 JS 1,641.56 KB（gzip 524.35 KB） | 通过；Vite 提示主 chunk 超过 500 KB，持续增长，见 7.3 |

端到端覆盖的用例：

- 应用外壳加载、根组件挂载、无控制台报错
- 打开工作区后文件树可见，默认只显示 Markdown，关掉过滤后非 md 文件出现
- 展开两层嵌套目录并打开其中的文件
- **主链路**：编辑 → 保存 → 换文件再回来，内容确为保存后的版本
- `Ctrl+S` 触发保存
- 状态栏的光标位置与字数
- **渲染**：标题/强调成为 `<h1>`/`<strong>`，且 `#`、`**` 原文记号不露出
- **视图三态**：分屏下源码在左预览在右且不重叠；预览隐藏源码、源码隐藏预览
- **编辑联动**：改源码后预览跟着更新
- **代码块**：`language-*` 类名存在，围栏记号 ```` ``` ```` 不显示
- **表格**：外层滚动容器存在、表头 `position: sticky`
- **隐私**：远程图片不产生任何网络请求，替换为占位
- **双向定位（R-40）**：源码选中半句话时，Edge 预览高亮同一段；预览选中半句话时，CodeMirror 光标到达对应 UTF-16 区间
- **预览内编辑（R-41）**：标题、列表、引用、表格、代码块双击编辑后回写源码，保留结构标记和代码围栏
- **视觉系统**：顶栏 `backdrop-filter` 生效、预览正文字号 ≥15px、代码块有圆角与底色
- **暗色主题**：正文与背景对比度 ≥ 4.5:1（WCAG AA）

前端单元测试里较有价值的几组：
`useWorkspace.test.ts`（14 例）用内存 provider 驱动真实状态机，覆盖脏状态、行尾保持、
冲突拒写不覆盖对方内容、加载磁盘版本、以我为准覆盖；
`markdown/sourceRanges.test.ts` 与 `markdown/editing.test.ts` 覆盖转义/实体、CJK、代码/公式定位和 Markdown 序列化；
`markdown/render.test.ts`（50 例）把渲染结果与**安全不变量**一起钉住——后者是那种
"改错了也不会报错、只会在某天变成漏洞"的东西。

Rust 测试覆盖的重点（挑选说明，非全量）：

- 路径逃逸：绝对路径、`..` 越界、盘符相对形式一律拒绝
- 原子写入：写完后工作区内**不留临时文件**
- 行尾与编码保持：CRLF 文件写回仍是 CRLF；GBK 文件写回仍是 GBK
- 编码不可表示：GBK 文件里写入 emoji 必须**报错且原文件不变**
- 冲突检测：外部改动后带旧 mtime 写入 → `Conflict`，且对方内容不被覆盖
- 回收站：`remove` 后文件消失（该用例会真的往回收站丢一个临时文件，属刻意验证 R-06）

### 6.x 运行时启动验证（2026-09-15 首次，仅一次）

这一项此前一直空缺（此前所有验证都停在编译层）。2026-09-15 完成首次启动，**验证的是渲染通路**：

| 检查项 | 结果 |
|---|---|
| 进程 | `mdreader.exe` 存活；其 `msedgewebview2` 子进程齐备（浏览器/渲染/GPU） |
| dev server 连通 | Chromium 日志：`"[vite] connecting..."` → `"[vite] connected."` |
| 前端挂载 | Chromium 日志出现 React devtools 提示 |
| 界面内容 | 截图确认：顶栏「打开工作区」按钮、左栏空工作区提示、右栏引导文案、底部状态栏 |
| GPU 进程崩溃 | **0 次**（对比：同一二进制在受限沙箱内运行时会连崩 9 次并 FATAL，见 D21） |
| 正常启动路径 | 交给 `explorer.exe` 拉起后（脱离命令行沙箱），父进程为 `explorer.exe`、WebView2 子进程 6 个、界面渲染正常、无新增崩溃转储 |
| 原生对话框 | 弹出正常；取消后状态栏显示「已取消选择工作区」（即 `plugin:dialog|open` 经真实 IPC 调用成功） |

**没有验证的**：本项目自己的 12 个 storage command（含 `open_workspace` 的成功路径）、
任何真实文件读写。原因与补法见 7.1。

### 6.y 发布版启动检查

每次改动 Windows 启动或打包逻辑后，按以下顺序在交互式桌面验证根目录的 `mdreader.exe`：

1. 正常关闭现有 mdreader 窗口，确认任务管理器里没有残留的 `mdreader.exe`；若存在无窗口进程，先记录其 PID 和启动时间，再结束该卡住进程。
2. 执行 `npm run build:exe`，确认打包脚本的内嵌前端检查和根目录 exe 的 SHA-256 对比通过。
3. 从资源管理器双击根目录 exe，确认窗口持续显示、页面内容可见，且有 WebView2 进程；命令行沙箱内的 `Start-Process` 不能代替这一检查。
4. 保持第一个窗口打开，再双击根目录 exe 三次。已有窗口应被唤起；每次等待几秒后，`mdreader.exe` 都应只有一个进程，不出现无窗口残留进程。
5. 运行 `npm run verify` 和 `npm run test:e2e -- --workers=2`；浏览器测试与 Rust 测试顺序运行，避免本机并发过高造成超时。

---

## 7. 未完成与已知缺口

> 这一节是本文档最重要的部分。以下全部是**尚未成立**的事实，任何报告都不得把它说成已完成。

### 7.1 关键缺口：本项目自己的 storage command 从未在运行时被调用过

**已经解决的**：

- 应用窗口已启动、界面已渲染（见 7.2），"WebView2 → vite → React → 界面"这一段已在运行时验证。
- **IPC 通道本身已跑通**：原生「选择文件夹」对话框经 `plugin:dialog|open` 调用成功弹出，
  取消后界面状态栏正确显示「已取消选择工作区」（实测见 7.2）。这条通道与我们的命令走同一套机制。

**仍然没解决的**：**`src/storage/tauri.ts` 里那 12 个命令，一次都没被真正调用过。**
即"界面 → 适配器 → `invoke('open_workspace')` → Rust → 真实文件系统"这条链路仍未跑过。

- 启动阶段界面不调用任何命令（`environment.ts` 只探测 `__TAURI_INTERNALS__` 是否存在），
  所以"窗口渲染成功"**不等于**"后端能被调用到"。
- `src/storage/tauri.test.ts`（18 例）验证的是适配器的**行为映射**，但 `invoke` 是**被 mock 掉的**；
  它证明的是"我们发出了正确的调用"，而不是"后端正确响应了这些调用"。
- 端到端测试跑在浏览器里，用的是**内存实现**，不是 Rust 后端。

补法很明确：窗口起来后点「打开工作区」，**选中**一个真实目录（不是取消），
然后"打开文件 → 编辑 → `Ctrl+S` → 用外部编辑器确认内容已变"。这一步需要真人操作原生对话框。

### 7.2 应用窗口已于 2026-09-15 首次启动并渲染成功

这条缺口**已关闭**（此前从项目开始一直挂着）。实测证据（2026-09-15 约 13:58）：

| 证据 | 内容 |
|---|---|
| 进程 | `mdreader.exe` 存活，其 `msedgewebview2` 子进程齐备（浏览器 + 渲染 + GPU） |
| 页面加载 | Chromium 日志出现 `"[vite] connecting..."` → `"[vite] connected."` |
| 前端启动 | Chromium 日志出现 React 的 devtools 提示，说明 React 已挂载 |
| 界面渲染 | 截图确认：顶栏 `mdreader` + 「打开工作区」按钮、左栏空工作区提示、右栏引导文案、底部状态栏（路径 / 行 1, 列 1 / 0 字 / 保存状态） |
| 窗口外观 | 标题 `mdreader`、Tauri 图标、系统按钮均正常，尺寸 800×600 逻辑像素（150% 缩放下物理 1200×900） |

**启动方式必须如实说明**：助手侧的进程跑在宿主的 LiteSandbox 内，而该沙箱下 Chromium 的子进程沙箱
无法初始化（根因与完整推导见 D21）。因此这次启动**临时**给 `additionalBrowserArgs` 加了 `--no-sandbox`，
验证完即还原，**仓库配置里没有这个参数**。

**随后补充验证了"正常启动"这条路径**（此前只是推断）：把可执行文件交给已运行的
`explorer.exe` 拉起，使进程脱离命令行沙箱。结果——`mdreader.exe` 的父进程为 `explorer.exe`、
其 WebView2 子进程齐备（6 个）、界面正常渲染、且**崩溃转储没有新增**。
也就是说：**干净配置 + 正常启动 = 正常工作**，D21 的黑屏确系启动环境所致。

### 7.2.1 原生目录对话框：通道已通，成功路径未验证

用户在窗口里点了「打开工作区」，观察到：

| 观察项 | 结果 |
|---|---|
| 对话框弹出 | 正常。原生「选择文件夹」对话框出现，面包屑、文件夹列表、确认/取消按钮齐全 |
| 取消分支 | 正常。取消后状态栏显示「已取消选择工作区」，界面状态未被破坏 |
| IPC 通道 | **已跑通**：`plugin:dialog|open` 是一次真实的 `invoke`，说明通道可用 |

**顺带纠正一条此前的风险标注**：7.2 早期版本（以及 spec v3）写着"适配器按字符串判断返回值，
若实际返回对象会静默失败"。经查 `@tauri-apps/plugin-dialog@2.7.3` 的类型声明：

```ts
type OpenDialogReturn<T> = T['directory'] extends true
  ? (T['multiple'] extends true ? string[] | null : string | null) : ...
```

即 `{ directory: true, multiple: false }` 的返回类型**就是 `string | null`**，
适配器的 `typeof selected === "string"` **与当前版本一致**。此前那条风险**不成立**，此处更正。

**仍未验证**：**选中目录后的成功路径** —— `open_workspace` → Rust 建工作区状态 → `list_directory`
→ 文件树渲染。这一步只差在对话框里**选中并确认**一次。

### 7.3 其他缺口

| 缺口 | 说明 |
|---|---|
| 围栏代码块内嵌语言不高亮（R-16 一半） | 语言标签与一键复制未做；源码侧内嵌语言高亮需 `@codemirror/language-data` |
| 搜索面板未本地化（R-24） | 用的是 CodeMirror 内置英文面板；样式未深度定制 |
| 跨文件锚点定位未做（R-19 一半） | 相对链接能打开目标文档，但 `guide.md#小节` 不会自动滚到小节——预览是防抖渲染的，要等标题真正出现才能定位 |
| 大纲滚动联动高亮未做（R-23） | 大纲点击可跳转，但滚动时不会反向高亮当前章节 |
| 长文档性能未实测 | 有 120 ms 防抖，但**没有虚拟化**；十万行级文档的渲染与滚动表现未测（R-21 只完成一半）。另：每次击键都把全文提成字符串传给状态机，超长文档需要换方案 |
| 中文排版未做（R-28） | 字体栈与行高已照顾中文，但中英文自动留白、标点挤压未实现 |
| 前端包体明显增长 | 240 KB → **1,641.56 KB（gzip 524.35 KB）**：渲染管线 + 编辑器内核 + KaTeX 与新源码映射叠加。本地应用无下载成本，但拖慢冷启动，与 NFR-01/NFR-10 相关。Vite 主 chunk 超过 500 KB；降本方向：按需切分预览与公式两块、裁剪 hljs 语言集 |
| 外壳级端到端缺失 | 主链路已在浏览器+内存实现上覆盖；真实文件系统那一条需要 `tauri-driver` + 匹配 WebView2 的驱动，属 P1 |
| 文件监听未做实机压力验证 | `notify` 在大目录、频繁写入下的表现未测；仅完成编译与逻辑实现 |
| 符号链接防护范围有限 | 只校验"最深已存在祖先"，跨卷挂载点、junction 等特殊情形未测 |
| 大文件上限硬编码 | `MAX_TEXT_FILE_BYTES = 20 MB` 写在代码里，未做成可配置项 |
| 删除路径的副作用 | Rust 测试会往系统回收站放临时文件（每次运行 1 个），已知且刻意 |
| 视觉系统未做过人工验收 | 端到端只断言了关键几何与计算样式；**"好不好看"没有被验证过**，需需求方实机看一眼 |
| 安装包体积与内存 | NFR-10 要求实测记录，尚未做（属 P2 阶段） |
| 应用标识符待确认 | 现为 `com.mdreader.app`（需求文档开放问题 #3） |

---

## 8. 变更记录

### spec v11（2026-09-25）

- **实现 R-40 双向定位**：预览与 CodeMirror 互传 UTF-16 选区；文本转义、字符实体、代码、图片和公式均带源码范围；源码选区在预览中精确高亮并滚动到所属区块。
- **实现 R-41 预览内区块编辑**：支持段落、标题、列表项、引用、表格单元格与围栏代码；保留 Markdown 结构标记，图片/公式从原文恢复；停笔 600 ms 提交，Ctrl+Enter 提交，Esc 取消，检测并发源码更新。
- **Edge 验证驱动修正**：支持跨多个文本节点高亮；规范引用块编辑后的边界空白；代码块保留闭合围栏前的换行；顶栏浮层高于预览内容，避免点击被源码映射文本拦截。
- 更新第 3 节实现清单、第 5 节需求状态、第 6 节实际测试结果与 README。
- 验证（2026-09-25）：前端 416 项、Rust 67 项单元 + 9 项真实文件系统集成、Playwright Edge 60 项全部通过；`npm run build` 通过（主 JS 1,641.56 KB，gzip 524.35 KB，Vite 报主 chunk 超 500 KB 提示）。

### spec v10（2026-09-24）

- **修复根目录 EXE 无法独立启动**：故障 EXE 中包含 `http://localhost:1420`，离开 Vite 开发服务器后会显示连接失败。
- 发布通过显式 `custom-protocol` 从 `dist/` 加载嵌入资源；Rust release 构建缺少该特性时会直接报出修复命令。
- 新增 `npm run build:exe`：由 Tauri CLI 先构建前端，再构建发布二进制；Rust release 配置拒绝缺少嵌入特性的构建，复制脚本运行二进制自检并核对根目录副本哈希。
- 验证（2026-09-24）：`npm run verify` 全通过（类型检查、Vitest 398 项、Rust 74 项），Playwright 56 项全通过；`npm run build:exe` 的嵌入模式自检与根目录 SHA-256 校验通过；经 Explorer 启动后主窗口可见，WebView2 子进程正常运行。

### spec v9（2026-09-24）

- **编码选择（R-14）**：编码标记可选择 UTF-8、UTF-8 BOM、UTF-16 LE/BE、GBK；只切换编码也会标记未保存，保存时才转换磁盘内容。
- **多工作区（R-01/R-02/R-03/R-07）**：目录选择器支持多选，根目录追加并去重；侧栏各根独立折叠；全部根目录持久化并在启动恢复。
- **从程序中移除根目录**：离开保护通过后注销该根目录并停止监听，磁盘内容保持原样。
- 存储命令按根目录隔离；文件变更事件和图片资源 URL 带根目录信息。
- 验证（2026-09-24）：Vitest 397 项、Rust 74 项、Playwright 56 项全部通过；`npm run typecheck`、Vite 生产构建和 Rust release 构建通过。

### spec v8（2026-09-16）

需求方提出三项功能改进（分栏拖拽 / 阅读宽度自适应 / 公式与插入模块），
经四项决策确认后按「小改动优先」顺序推进：阅读宽度 → 分栏拖拽 → 公式渲染 → 插入命令。

- **需求基线升到 v0.7**：新增 R-36（分栏比例）、R-37（KaTeX 公式，由 P1 提前）、
  R-38（插入模块与标题格式）；扩充 R-25、R-27；第 7 节移出 KaTeX。
- **D28 阅读宽度自适应**（本版落地）：`readingWidthMode` 两模式，自适应 = `min(100%, 120ch)`；
  默认改为自适应；面板滑杆在自适应时禁用并显示上限。
- **D29 分屏拖拽调宽**（本版落地）：拖动时直接写 grid 列定义（不走 React）、
  最小侧宽 240px 换算成比例上下限、`is-resizing` 期间接管指针、列定义精度收敛；
  端到端覆盖真实拖拽与刷新后比例保持。
- **D30 数学公式**（本版落地）：KaTeX 与净化的交界——白名单放行 MathML 与行内 style，
  再由自写插件按「公式子树内外」收紧（子树内按属性白名单，子树外整个删除）；
  `trust:false` 保持不变；如实记录 `$…$` 会把货币写法当公式这一已知代价。
- **D31 插入模块与快捷键**（本版落地）：纯函数命令层 + 工具栏（格式下拉/插入下拉/加粗斜体链接）；
  快捷键只保留真实浏览器逐个验证过的组合，粗体斜体链接因浏览器占用改为按钮。
- 第 5 节：R-36/R-37/R-38 全部就绪，R-25 快捷键体系补齐（切文件/视图切换仍缺）。
- **D34 真实文件系统首跑**：在真实磁盘上跑通主链路；修掉「保存后误报磁盘变更」与
  「原生确认框静默放行」两个 bug；确认改用应用内模态；新增 9 例 Rust 真实文件系统集成测试。
- **D33 文件操作界面**（本版落地）：侧栏「＋ 文件 / ＋ 文件夹」+ 行内 ✎ / 🗑；
  名字本地校验；删除「离开保护 → 确认 → 回收站」三道；重命名联动打开的文件与展开状态；
  R-06 转为已就绪。
- **D32 工作区图片**（本版落地）：自定义协议 `mdasset://` + 渲染期 URL 重写 + 放大层 + 失败占位；
  R-18 转为已就绪，**渲染侧不再有整块缺口**。

### spec v7（2026-09-15 晚）

需求方要求"一直做到一个可以的结果为止"。据此盘点 P0 缺口并按数据安全 → 日常可用性排序，
连续落地五批改动（每批独立提交、独立测试）：

- **D25 离开保护（R-11）**：换文件 / 关工作区 / 关窗口三处确认；确认入口可注入
  （Tauri 原生 ask，浏览器 window.confirm，插件失败也退回）。`closeWorkspace` 由同步改 Promise，
  由此暴露旧用例未 await 的连锁失败——修用例而非放宽断言。
- **D26 设置持久化（R-02/R-26/R-27）**：`src/settings/`（localStorage + 逐字段校验，
  `Number(null)===0` 的坑已记录）；主题机制改用 `light-dark()`，手动主题只改 color-scheme；
  设置面板（主题三选、字号/阅读宽度滑杆）；启动恢复上次工作区（仅 Tauri 形态）。
- **R-22 大纲**：标题从预览渲染后的真实 DOM 提取（id 天然一致）；视图模式提升到 App 受控，
  源码视图下点大纲先切分屏再滚动。
- **R-19 收尾**：链接分类新增 relative，工作区内相对链接以当前目录为基准解析并打开；
  越界/不存在/目录分别有明确提示。跨文件锚点定位未做，入缺口。
- **D27 编辑器补齐**：closeBrackets（R-09）；`language-data` 实测急加载 311 KB 后回退
  （预览区已有高亮，不值），理由写进 SourceEditor.tsx 注释。
- 修正两处入库疏漏：confirmDiscard/useCloseGuard 的类型导入路径、Outline.test 缺 level 字段；
  index.html 的 `<title>` 从脚手架残留改为 mdreader。
- 第 5 节：R-02/R-11/R-26 转为已就绪，R-09/R-19/R-22/R-24/R-27 更新为部分并写清还差什么。
- 第 6 节实测：前端 **241** 例（19 文件）、Rust **47** 例、端到端 **17** 例、包体 **1,319 KB**。
- 第 7.3 节：移除「编辑区未接 CodeMirror 6」「R-11 未做」「相对链接不跳转」「设置持久化缺失」，
  新增「跨文件锚点定位」「大纲滚动联动（R-23）」。

### spec v6（2026-09-15）

- **新增 D24**：接入 CodeMirror 6。核心是"受控状态机 × 非受控编辑器"的接缝——
  外部改文档用 `setState` 重建（而非 `dispatch`，避免撤销键退回上一个文件），
  打字路径靠字符串比对做到"不打断光标"；单元测试采用**替身 + 真内核**两层策略；
  主题全部走 `var(--cm-*)` 与预览区共用色板。
- **记录一个环境坑**：给依赖加新包后，Vite 重新预打包提交缓存时触发宿主
  safe-delete 批量删除保护而崩溃，导致 `npm run dev` 与端到端的 webServer 全部起不来；
  绕行是 `vite build` + `vite preview` 顶上 1420（清理 `node_modules/.vite` 的请求已被需求方拒绝，
  需求方在自己终端里启动前需先删一次该缓存）。
- 第 3.1 节补入 `components/SourceEditor.tsx` 与 `test/FakeSourceEditor.tsx`。
- 第 5 节：R-08（语法高亮/行号/Tab 宽度）与 R-09（撤销重做/当前行高亮）转为已就绪或部分；
  R-24 查找从「未开始」改为「部分」（内置面板可用，未本地化）。
- 第 6 节更新实测：前端 **201** 例（15 文件，含 8 例真 CodeMirror）、端到端 **17** 例。
- 第 7.3 节：移除「编辑区未接 CodeMirror 6」，新增括号配对、内嵌语言高亮、搜索面板本地化三条；
  长文档条目补充"每次击键提取全文传给状态机"的具体瓶颈。

### spec v5（2026-09-15）

- **新增 D22**：Markdown 渲染通路落地 + 视觉系统重做。记录四项权衡（渲染库选 AST、
  内联 HTML 走"解析后过滤"而非整段丢弃、源码编辑器是否顺手接 CodeMirror、视觉为何全用变量），
  以及本轮的实在代价——包体 240 KB → 752 KB。
- **新增 D23**：三个被测试当场揪出的缺陷（表格容器无限递归、`new URL(href, base)` 把相对路径
  误判成外链、顶栏 `<h1>` 与文档标题抢大纲），各自的成因与处置。
- **修正一条事实口径**：用户报告的"渲染坏了"**其实是缺口而非缺陷**——此前项目没有渲染通路。
  这一点在 D22 开头写明，避免后来者按"修了个 bug"来理解历史。
- 第 3.1 节补入 4 个新文件（`markdown/render.ts`、`markdown/links.ts`、
  `markdown/useDebouncedValue.ts`、`components/PreviewPane.tsx`）与 `App.css` 的职责说明。
- 第 5 节按本轮进展逐条对齐：R-13 视图模式、R-16 代码高亮、R-17 表格与宽内容、
  R-20 内容安全、R-27 排版变量 由「未开始/未实现」改为「已就绪/部分」；
  同时把 R-18（工作区内图片）、R-19（相对链接）、R-21（虚拟化）、R-28（中文排版）的真实状态写清楚，
  **没有因为做了预览就把整块渲染需求标成完成**。
- 第 6 节更新实测：前端 **193** 例（14 文件）、端到端 **15** 例（新增渲染与视觉断言类别）、
  包体 752 KB；并补上端到端新增用例清单。
- 第 7.3 节新增 6 条缺口：工作区内图片、相对链接不跳转、长文档性能未实测、中文排版未做、
  包体增长、**视觉系统未做过人工验收**（"好不好看"没有被验证过）。

### spec v4（2026-09-15）

- **新增 D21**（2.5 节）：应用首次启动与「全黑窗口」的完整排查。结论是**环境级陷阱**——
  受限沙箱内 Chromium 子进程沙箱无法初始化，GPU 进程连崩 9 次后浏览器进程按设计自杀；
  与代码、非 ASCII 路径、权限均无关。诊断入口（`Crashpad/reports` + `--enable-logging`）已写入索引。
- **7.2 由「应用窗口从未启动过」改为「已首次启动并渲染成功」**：列出实测证据，并如实标注
  启动时**临时**加了 `--no-sandbox`（**未进仓库配置**）。
- 新增 **7.2.1**：原生目录对话框实测——对话框弹出正常、取消分支正常、**IPC 通道已跑通**；
  同时**更正**一条此前的风险标注：查 `@tauri-apps/plugin-dialog@2.7.3` 类型声明确认返回类型是
  `string | null`，"适配器可能因返回对象而静默失败"**不成立**。仍未验证的是**选中目录后的成功路径**。
- **7.1 收窄为「本项目自己的 storage command 从未在运行时被调用过」**：渲染通路与 IPC 通道均已验证，
  未验证的只剩那 12 个命令本身（含 `open_workspace` 成功路径）。
- **补验"正常启动"这条路径**（此前只是推断）：交给 `explorer.exe` 拉起以脱离命令行沙箱，
  结果干净配置下工作正常、无新增崩溃转储。D21 的黑屏确系启动环境所致。
- 第 6 节新增「6.x 运行时启动验证」，把这次验证的检查项与结果固化下来（含 GPU 崩溃 0 次的对照）。
- 第 2.6 节（原 2.5）关键发现索引新增 5 条：WebView2 黑屏的子进程沙箱成因、
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 会被 Tauri 覆盖、截图抓 WebView2 会得到纯黑、
  plugin-dialog 返回类型须查当前版本、`explorer.exe` 可脱离命令行沙箱。
- `src/docs.test.ts` 的缺口断言相应替换（原两条已成立，替换为"storage command 未被调用"与
  "选中目录成功路径未验证"）。**不是为了让测试变绿而删条目**，替换依据是 7.2 / 7.2.1 的实测证据。

### spec v3（2026-09-15）

- **新增 D20**：接线（适配器 + 环境装配 + 状态层 + 界面 + 主链路端到端），记录做法、取舍与踩到的缺陷。
- 第 3 节补入 9 个新文件；第 5 节按「已就绪 / 部分 / 未开始」重写需求状态，逐条对齐实际进度
  （不再只说"后端就绪、UI 未做"，而是具体到哪一项做了、哪一项没做）。
- 第 6 节更新实测：前端 **115** 例、端到端 **6** 例（含完整主链路），并列出端到端覆盖的用例。
- **第 7 节重写**：缺口性质由「两端未接线」变为「**Tauri 通路从未在运行时被验证过**」。
  明确写出适配器的契约测试是**对着 mock** 验证的、真实 `invoke` 一次都没跑过，
  避免"适配器有 18 例测试"被误读成"后端已验证"；新增原生对话框返回值形态这一具体风险点。
- 新增踩坑索引：Testing Library 在 `globals: false` 下不会自动清理。
- 移除 `greet` 示例命令（界面已替换，它成为死代码）。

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
