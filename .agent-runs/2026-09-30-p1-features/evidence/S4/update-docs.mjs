import fs from 'node:fs';
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const write = (p, s) => fs.writeFileSync(p, s, 'utf8');
function replace(s, a, b) { if (!s.includes(a)) throw new Error(`Missing anchor: ${a.slice(0, 100)}`); return s.replace(a, b); }
function section(s, from, to, body) { const i=s.indexOf(from), j=s.indexOf(to,i+from.length); if(i<0||j<0)throw new Error(`Missing section: ${from}`);return s.slice(0,i)+body+'\n\n'+s.slice(j); }

let s=read('docs/requirements.md');
if (s.includes('**v0.18**')) {
s=replace(s,'**v0.18**','**v0.19**');
s=replace(s,'| 日期 | 2026-09-30 |','| 日期 | 2026-10-01 |');
s=replace(s,'R-01/R-02/R-03/R-07/R-14 已实现；发布 EXE 内嵌前端并可离线启动','P0 功能已实现；R-45–R-47 已实现；检查范围见 p0-acceptance.md 与 p1-release.md');
s=replace(s,'| 首版范围 | **仅 P0** |','| 首版范围 | **P0**；本轮按用户授权追加 P1 的 R-45–R-47 |');
s=replace(s,'| 严格控制范围，Mermaid/全文搜索仍后置 |','| 首版历史范围保留；2026-10-01 追加全文搜索、Mermaid、HTML/PDF 导出，按 R-45–R-47 实施 |');
s=replace(s,'| 跨文件全文搜索（P1） | 可调用系统级搜索工具，性能远超浏览器实现 |','| 跨文件全文搜索（R-45） | 前端扫描当前草稿；Rust 有界枚举与流式读取磁盘文本，结果显示截断与跳过情况 |');
s=replace(s,'所有写操作限定在工作区内；删除/重命名必须二次确认；移入回收站而非硬删除','文档写操作限定在工作区内；导出仅允许原生保存对话框选择的目标并签发单次授权；删除/重命名二次确认，删除走回收站');
s=replace(s,'优先级只有一级：**列在这里的就必须做，没列的就不做。**','5.1–5.6 是已确认的 P0；5.7 是本轮用户明确授权的 P1。其他工作仍按第 7、12 节管理。');
s=replace(s,'## 6. P0 非功能需求',`### 5.7 本轮 P1：检索、图表与导出

| ID | 需求 | 验收要点 |
|---|---|---|
| R-45 | 工作区全文搜索 | Ctrl+Shift+F；遍历全部已加载根目录，普通文本/源码/Markdown，当前未保存草稿优先；字面匹配及大小写开关；文件/行号/上下文；定位已有标签并选择源码，不重置历史；可取消；查询、目录条目、文件大小、总读取、结果数均有上限，显示跳过与截断 |
| R-46 | 离线 Mermaid | mermaid 围栏按需加载本地 Tiny 12.0.0；流程图、时序图等可预览；保留源码复制、精准定位与双击编辑整个围栏；固定严格配置、无远程资源、生成 SVG 单独净化；错误显示源码与原因；记录 Tiny 类型及复杂度限制 |
| R-47 | 当前文档 HTML/PDF 导出 | 取点击时草稿，原文及撤销历史不变；独立 UTF-8 HTML 内嵌本地图、KaTeX WOFF2、样式、完成渲染的 Mermaid；等待字体/图片；缺失或危险资源明确拒绝；Windows WebView2 后台 PDF 隐藏程序界面；原生保存对话框选目标及确认覆盖，签发单次授权；临时文件成功后原子替换，失败保留旧目标；超时/取消可见 |

使用入口、大小限制和原生实测边界见 [p1-features.md](p1-features.md)；最终检查与 EXE 身份见 [p1-release.md](p1-release.md)。本轮计划 R48–R50 是状态保留、安全、测试/提交约束，不追加为产品需求编号。

---

## 6. P0 非功能需求`);
s=replace(s,'写操作严格限定在工作区内；删除走回收站','文档写操作严格限定在工作区内；导出仅允许原生保存对话框选择并确认的目标，以窗口/格式绑定的单次授权写入；删除走回收站');
s=replace(s,'**已建立（2026-09-14）**：Vitest + jsdom 单元测试 54 例、Playwright 端到端冒烟 1 例，均通过。`StorageProvider` 的内存实现即打桩替身；「打开文件夹 → 编辑 → 保存」主链路的端到端用例待 UI 接上存储层后补','2026-09-14 初始基线为 54 单元 + 1 冒烟；目前覆盖浏览器内存主链路、真实 Rust 文件系统、渲染、安全、编辑历史、检索与导出。最新数量与执行证据见 p1-release.md，历史原生主链路见 spec D34');
s=replace(s,'便于 P1 插入公式与图表','公式与图表已接入，后续扩展继续遵循安全边界');
s=replace(s,'| 跨文件全文搜索 | P1 |\n| Mermaid 图表 | P1 |\n','');
s=replace(s,'| 导出 PDF / HTML / 长图 | P1 |','| 长图导出 | P1（HTML/PDF 已按 R-47 实现） |');
s=replace(s,'| 多根工作区、多文档对比、演示模式 | P2 |','| 高级文档 Diff、演示模式 | P2（多根工作区与双文档分屏已实现） |');
s=replace(s,'| **P1** | 跨文件全文搜索、Mermaid、书签与位置记忆、Git 状态标记、导出 PDF/HTML、系统文件关联、macOS/Linux 实测与打包、更细的中文排版 |','| **P1** | 书签与关闭后阅读位置记忆、Git 状态标记、长图导出、系统文件关联、macOS/Linux 实测与打包、更细的中文排版 |');
s=replace(s,'| **P2** | 插件系统、wiki 双链与反向链接、多文档对比、演示模式、多根工作区、安装器与自动更新、国际化 |','| **P2** | 插件系统、wiki 双链与反向链接、高级文档 Diff、演示模式、安装器与自动更新、代码签名、国际化 |');
s=replace(s,'建议 P0 只认 `.md`，但把扩展名做成配置项','已支持 `.md/.markdown/.mdown/.mkd` 及普通文本/源码打开；待决定扩展名配置与 MDX 语义');
s=section(s,'## 10. P0 验收清单（Definition of Done）','## 11. 风险与对策',`## 10. P0 验收清单（Definition of Done）

功能入口和逐项覆盖见 [p0-acceptance.md](p0-acceptance.md)。以下勾选只代表已记录的检查范围，非所有设备认证。

- [x] Rust/Node/MSVC 工具链安装与真实编译运行；README 记录构建命令。
- [x] 现有本机可构建内嵌前端 EXE；应用历史上已实际启动并渲染，单实例与窗口状态已有本机证据。
- [x] 多根目录恢复、文件树、快速打开、排序、拖放及文档标签/分屏。
- [x] 编辑/原子保存/编码行尾、CRUD 与回收确认、脏状态和冲突保护；D34 记录真实应用写盘主链路。
- [x] GFM、公式、代码高亮/复制、表格、本地图片、链接锚点与恶意内容净化。
- [x] 大纲跟随、查找替换、快捷键、主题/字号/行高/宽度/缩放、折叠与专注模式、状态反馈。
- [x] 预览源码编辑、双向定位、跨视图/标签撤销；当前 P1 搜索、图表和导出有测试及独立审查。
- [x] 测试基线与浏览器「打开 → 编辑 → 保存」主链路已接线；当前证据见 p1-release.md。
- [ ] 在全新机器从零构建/正常启动；Windows 10 和不同 WebView2 版本的完整兼容性。
- [ ] 目录选择器确认及实际原生导出对话框/WebView2 PDF 回调的实机检查。
- [ ] 物理断网下完整原生操作一遍；当前已覆盖无外部请求、本地资源与内嵌前端。
- [ ] 冷启动、总进程内存、2000 文件树、跨机器性能和完整 WCAG AA 审计；安装器体积尚无产物。

本轮按用户要求无头/后台检查，不启动前台应用、不操作用户文档、不清理缓存。

---`);
s=replace(s,'### v0.18（2026-09-30）相对 v0.17',`### v0.19（2026-10-01）相对 v0.18

- 新增 R-45 全文搜索、R-46 离线 Mermaid、R-47 独立 HTML/Windows PDF 导出。
- NFR-03 明确原生目标授权的导出例外；原文档写入仍受工作区边界约束。
- 修正过时缺口、验收与路线，保留原生导出实测、AA、跨机器性能及兼容性缺口。

### v0.18（2026-09-30）相对 v0.17`);
write('docs/requirements.md',s);
}

s=read('README.md');
s=replace(s,'（当前 v0.18）','（当前 v0.19）');
s=replace(s,'- 当前状态：**P0 主链路 + Markdown 渲染预览 + 视觉系统 + CodeMirror 6 编辑器已就位**','- 当前状态：**P0 + 全文搜索、离线 Mermaid、独立 HTML/Windows PDF 导出已实现**\n- P1 使用说明与限制：[`docs/p1-features.md`](docs/p1-features.md)；最终检查与 EXE 身份：[`docs/p1-release.md`](docs/p1-release.md)');
s=replace(s,'npm install          # 安装前端依赖（约 27 个包）','npm install          # 安装 package-lock 锁定的前端依赖');
s=section(s,'**当前状态**（2026-09-30 实测）：','单元测试对编辑器采用',`**当前交付检查（2026-10-01）**：完整执行结果、测试数量、构建资源和根目录 EXE 的字节数/SHA-256 统一记录在 [P1 发布记录](docs/p1-release.md)。此前工作台的本机启动、复制、菜单与窗口检查保留在 [工作台验收](docs/workbench-ui-acceptance.md)，不能替代本轮原生导出实测。

回归默认使用无头 Edge、最多 4 个 Vitest 进程及 2 个浏览器进程；原生脚本后台检查不启动应用或发送桌面输入。原生保存/覆盖对话框和实际 WebView2 PDF 回调本轮未实机操作，修正后的前台菜单整脚本也未重跑。

前端包含 **15 例文档一致性检查**（src/docs.test.ts）：版本/变更记录、R-01–R-47 编号、连续决策、当前缺口、导出授权与路线清单都会检查。历史缺口不会当成当前状态。`);
s=section(s,'> ⚠️ **外壳层已验证到哪一步**','**几个刻意的取舍**',`**原生检查边界**：D34 已在真实应用里跑通恢复工作区、文件树、打开/编辑/写盘、图片、公式、新建/改名/回收。目录选择器的确认分支尚未实机验证；本輪原生导出保存对话框与实际 WebView2 PDF 打印回调尚未实机验证。详见 [spec 第 7 节](docs/spec.md)。

从受限命令行沙箱直接启动可能因 Chromium 子进程初始化失败而黑屏；历史根因见 D21。正常桌面启动的历史结果见工作台验收，本轮只做不弹窗的嵌入资源检查。`);
s=replace(s,'- **测试不依赖原生层**：涉及文件读写的测试全部打在内存版 `StorageProvider` 上，\n  所以不需要跑起 Tauri，也不碰真实磁盘。','- **浏览器测试用内存存储**；Rust 集成测试及导出边界测试使用临时目录的真实文件系统，验证读写/路径/原子替换；均不启动前台应用。');
s=replace(s,'需求基线（v0.6）','需求基线（v0.19）');
s=s.replace(/v0\.13/g,'v0.19');
const image='- [x] **工作区图片**（R-18）：相对当前文档所在目录解析（`../` 也支持）、自定义协议取图、\n      加载失败显示占位（说清是哪张图）、点击放大（Esc / 点击关闭）\n';
if(s.split(image).length===3)s=replace(s,image+image,image);
s=section(s,'**待办（P0）**','> ⚠️ **沙箱环境提示',`**本轮 P1 功能**

- Ctrl+Shift+F 全文搜索，当前未保存内容优先；结果可定位，截断/跳过有提示。
- mermaid 围栏离线预览；复制原始代码、双击编辑、错误回退均保留。
- 工具栏“导出”选择独立 HTML 或 Windows PDF；包含草稿、本地图片、公式字体和完成的图表，不修改原文。
- 浏览器开发模式支持下载 HTML，PDF 明确提示只在 Windows 桌面版可用。

使用、资源上限、Tiny 图表限制及 PDF 超时行为见 [P1 功能说明](docs/p1-features.md)。

**仍需推进**：书签/关闭后位置记忆、Git 界面、长图导出、文件关联、安装更新、跨平台；检查缺口包括原生选择器和打印实测、英文查找面板、源码代码围栏内嵌语言高亮、十万行/跨机器性能、完整 AA。详细路线见需求第 12 节。

**既有取舍**：字面美元符号请写成反斜杠转义；删除/丢弃改动采用应用内确认，避免历史原生 ask() 布尔返回异常。Ctrl+B/I/K 已在 CodeMirror 命令层实现；早期不可达现象保留在 D31 历史记录。`);
write('README.md',s.replace('本輪','本轮'));

s=read('docs/spec.md');
s=replace(s,'**spec v23**（2026-09-30）','**spec v24**（2026-10-01）');
s=replace(s,'## 3. 实现清单（现状）',`#### D47 · 有界检索、离线图表与原生授权导出（R-45–R-47）

**触发**：需求方确认继续推进功能路线；本轮按全文搜索 → Mermaid → HTML/PDF 导出实施，并要求每次提交及后台检查。

**决定**：搜索以当前草稿优先，磁盘枚举/读取均在原生层设上限，披露跳过与截断。Tiny 12.0.0 锁版、离线按需加载，预先拒绝资源和配置，再净化 SVG；完整围栏保留编辑与复制。导出捕获当前草稿，内嵌本地图/KaTeX 字体/图表并等待资源完成；原生层拥有保存及覆盖确认，前端只持有短期单次 grant，不接受输出路径。Windows PDF 使用主线程 WebView2 COM + 异步完成通知，临时文件成功后替换，超时等待晚回调清理。用户允许控制器直接实施并复用现有代理独立审查。

**验证**：每步测试与独立审查后提交；最终全量结果见 [p1-release.md](p1-release.md)。本轮不操作原生导出对话框或实际打印回调，保留第 7 节边界；操作系统身份检查与替换间竞争窗口仍存在。

---

## 3. 实现清单（现状）`);
s=replace(s,'### 3.2 后端（`src-tauri/src/`）',`### 3.1.1 本轮 P1 增补

| 文件 | 职责 | 测试 |
|---|---|---|
| search/workspaceSearch.ts、components/WorkspaceSearch.tsx | 所有根目录有界检索、草稿优先、取消、UTF-16 命中及源码定位 | search 单测、WorkspaceSearch/App 单测、workspace-search E2E |
| markdown/mermaid.ts | 本地延迟加载、固定 strict、资源/CSS 转义预检、安全 SVG、队列与取消 | mermaid 单测、mermaid 生产 E2E |
| export/snapshot.ts、export/runtime.ts、export/exportDocument.ts、export/export.css | 独立草稿快照/字体/图片、原生授权、异步打印、打印隔离和清理 | export 单测、export 开发/生产 E2E |

### 3.2 后端（src-tauri/src/）`);
s=replace(s,'注册 dialog / opener 插件、两个全局状态、12 个 command','注册插件、工作区/窗口/导出状态及 command（以 generate_handler! 为准）');
s=replace(s,'| `storage/commands.rs` | Tauri command 层、工作区与监听器状态、`notify` 监听并推送 `storage://change` | 编译期 + 集成待补 |','| `storage/commands.rs` | 工作区/监听命令，搜索专用有界目录和文件读取 | 编译期、契约、临时目录集成 |\n| `export.rs` | 受限图片读取、原生保存/覆盖确认、窗口/格式/过期/单次 grant、身份复核、HTML 原子替换、Windows PDF COM 回调/超时锁 | export 原生单元测试；实际对话框/打印回调未实测 |');
s=replace(s,'需求基线（当前 v0.8）','需求基线（当前 v0.19）');
// 当前实现清单不固定逐文件例数，避免总数变化时误报；历史章节数字保留。
const a=s.indexOf('### 3.1 前端'),b=s.indexOf('### 3.2 后端');
s=s.slice(0,a)+s.slice(a,b).replace(/（\d+ 例）/g,'').replace(/\| `test\/FakeSourceEditor.tsx`[^\n]+\n(?=\| `test\/FakeSourceEditor.tsx`)/,'')+s.slice(b);
s=replace(s,'设置面板：主题三选、字号/阅读宽度滑杆','设置面板：系统/纯白/蓝白/暖纸/深色、字号/行高/宽度/缩放');
s=replace(s,'| `readFile(path)` | `read_file` | `root, path` | `{ path, text, eol, encoding, mtimeMs }` |','| `readFile(path)` | `read_file` | `root, path` | `{ path, text, eol, encoding, mtimeMs }` |\n| `listDirectoryLimited(path, limit)` | `list_directory_limited` | `root, path, limit`（最多 1000） | `{ entries, truncated }` |\n| `readFileLimited(path, maxBytes)` | `read_file_limited` | `root, path, maxBytes` | 文本内容；原始字节超限则错误 |');
s=replace(s,'**枚举取值**',`导出命令独立于工作区写入：read_export_asset(root, path) 限制为工作区内单图 8 MiB；prepare_export_destination(format, suggestedName, root, sourcePath) 在原生层选择/确认目标并签发 grant；write_export_html(grant, html) / print_export_pdf(grant) 不接受输出路径。grant 绑定当前窗口、格式、120 秒有效期且只能消费一次。PDF 超时保持快照/窗口锁直到 export://pdf-settled 或正常关闭窗口，见 p1-features.md。

**枚举取值**`);
const rows = {
  'R-05': '`components/QuickOpen.tsx` + workspace 索引，Ctrl+P 模糊过滤/键盘/鼠标 | **已就绪**',
  'R-13': '`EditorPane` 原生下拉与 Ctrl+\\；每文档模式、左右/上下分屏 | **已就绪**',
  'R-16': '`markdown/render.ts` 本地高亮 + `PreviewPane` 语言标签/复制中/成功/失败 | **已就绪**；源码侧代码围栏语言包未接',
  'R-19': '`markdown/links.ts` + `PreviewPane/useWorkspace`，页内及跨文件锚点、相对文件、系统外链 | **已就绪**',
  'R-21': '120ms 防抖 + render Worker（80000 字符/2000 行）+ 取消旧任务，保留旧预览 | **已就绪**；5000 行本机样本已测，十万行/跨机器指标未认证',
  'R-22': '`Outline` DOM 标题、点击跳转与文末滚动联动 | **已就绪**（含 R-23）',
  'R-25': '保存/查找替换/Ctrl+P/Ctrl+\\/前后文件/Ctrl+B/I/K/标题/插入 | **已就绪**，见 p0-acceptance.md',
  'R-26': '`SettingsPopover/useSettings` 跟随系统/纯白/蓝白/暖纸/深色，持久化与系统变化 | **已就绪**',
  'R-27': '字号、行高、50%–200% 缩放、自适应/自定义宽度与持久化 | **已就绪**',
  'R-28': 'CJK 字体、CSS 中文拉丁间距/标点保留间距/行内代码边距 | **已就绪**；更细排版仍可扩展',
  'R-29': '文件树/大纲独立折叠、视图三态、F8 专注 | **已就绪**',
  'R-32': '后端错误类型、大文件上限、编码/权限/外部删除可读提示，保留草稿 | **已就绪**',
  'R-38': '`editor/commands.ts` + `EditorToolbar` 标题/模块、字体大小/颜色/高亮/下划线，Ctrl+B/I/K | **已就绪**',
  'R-44': '连续工作台、功能提示、surfaceMotion/reading-studio 鼠标/触屏/减少动态 | **已就绪**；原生前台脚本限制见 workbench-ui-acceptance.md',
  'NFR-03': '文档路径 resolve；导出只允许原生签发窗口/格式限定 grant，身份复核与临时替换 | **已就绪**；保留 OS 竞争窗口限制'
};
for(const [id,body] of Object.entries(rows)){
 const re=new RegExp(`^\\| ${id} ([^|]+)\\|.*$`,'m');
 if(!re.test(s))throw new Error(`row ${id}`);
 s=s.replace(re,(_m,label)=>`| ${id} ${label.trim()} | ${body} |`);
}
s=replace(s,'| NFR-08 测试基线',`| R-45 全文搜索 | search/workspaceSearch + WorkspaceSearch + storage 有界 API | **已就绪**；多根/草稿/定位/取消/截断测试 |
| R-46 离线 Mermaid | markdown/mermaid + PreviewPane | **已就绪**；资源预检、SVG 净化、复制/双击和离线检查 |
| R-47 HTML/PDF 导出 | export/* + App/EditorPane + export.rs | **已就绪**；保存选择与 WebView2 原生回调未实机检查 |
| NFR-08 测试基线`);
s=replace(s,'**当前结果（2026-09-27 实测）**','**历史结果（2026-09-27 实测）**\n\n当前完整检查、构建及根目录 EXE 身份统一见 [p1-release.md](p1-release.md)。以下保留当时的数字，不代表本轮原生导出已实测。');
s=replace(s,'任何真实文件读写。原因与补法见 7.1。','任何真实文件读写。这是该次启动检查的历史边界；后续 D34 已补存储主链路，当前缺口见 7.1。');
s=section(s,'### 6.y 发布版启动检查','## 7. 未完成与已知缺口',`### 6.y 发布版检查

自动回归默认后台执行：npm run verify → 无头开发/生产 E2E → test-native-verification.ps1 → npm run build:exe。复制脚本运行 --verify-embedded-frontend 并核对根目录/发布 EXE SHA-256，不启动 GUI；并发上限避免打扰用户工作。

只有用户明确允许占用前台的时段才运行原生 UI 检查：先保存并正常关闭 mdreader，再从资源管理器启动，检查显示/响应/重复启动和导出对话框/实际 PDF。发现残留只记录 PID/时间并调查，不强行结束用户进程。应用运行导致 EXE 无法覆盖时请求正常关闭，先完成其余构建与检查。

---`);
s=section(s,'## 7. 未完成与已知缺口','## 8. 变更记录',`## 7. 未完成与已知缺口

### 7.0 当前范围（2026-10-01）

P0 功能状态见 p0-acceptance.md；R-45–R-47 的用法/限制见 p1-features.md，当前测试与发布身份见 p1-release.md。历史日志中的“未实现”仅代表当时，不覆盖当前实现清单。

### 7.1 原生检查边界

- D34 已在真实应用中通过恢复工作区、树、打开/编辑/Ctrl+S 写盘、本地图片、公式、新建/改名/回收主链路；不能再称存储命令未调用。Rust 测试亦使用临时目录真实文件系统。
- **目录选择器的确认分支尚未实机验证**：历史只检查弹出/取消；通过启动恢复加载工作区不等于原生多目录选择确认已测。
- 菜单脚本历史功能断言通过后在清理环节失败；后台模拟已覆盖修正，**修正后的前台整脚本尚未重跑**，详见 workbench-ui-acceptance.md。
- **原生导出保存对话框与实际 WebView2 PDF 打印回调尚未实机验证**。无头测试验证独立 HTML、字体/图片/图表、打印隔离和 Chromium PDF；Rust 验证授权/IO/异步状态，Windows COM 编译通过。以上不能替代实际保存/覆盖确认和 WebView2 输出。
- 本轮未开前台窗口或操作桌面。历史正常启动/单实例证据可追溯；嵌入前端检查只确认打包配置与资源，不能证明本轮 GUI 的显示和持续响应。
- PDF 60 秒超时等待回调清理；运行库不回调时窗口锁需正常关窗后重开。身份复核与原子替换之间仍存在 OS 竞争窗口。

### 7.2 非功能及兼容性

- **跨机器性能**未认证：全部硬件冷启动 <1.5s、5000 行 <1s、2000 文件树阈值、十万行文档/监听压力、总进程内存。已有 Worker 与本机 5000 行样本不构成通用保证；预览尚无虚拟化，全文状态提取仍可能增加超长文档成本。
- **完整 WCAG AA 审计**未完成；已有关键文字对比度、键盘、触屏、减少动态与几何检查。外观仍需需求方实机体验。
- **Windows 10**、不同 WebView2、多显示器、macOS/Linux 尚需相应机器实测。Mermaid 12 依赖 ES2024，当前无头 Edge 与本机已安装新运行库版本不等于旧版 WebView 支持证明。
- 中文系统字体跨机器字形可能不同；仅 KaTeX 字体内嵌导出。物理断网的完整原生工作流未重跑，自动检查覆盖无远程请求与本地资源。
- 输出文件校验不能构成跨进程锁；Windows junction 临时目录逃逸/父目录替换已测，更多跨卷/挂载/压力组合仍未认证。

### 7.3 其他待办

| 缺口 | 当前说明 |
|---|---|
| 源码围栏内嵌语言高亮 | 预览代码高亮/语言标签/复制已实现；CodeMirror 内嵌 language-data 未接 |
| 文档查找界面 | 功能可用；CodeMirror 内置查找面板仍是英文 |
| 大文件上限 | 常规文本 20 MiB 仍为固定值；搜索/导出另有更小资源边界，见 p1-features.md |
| 包体与冷启动 | 主 chunk 超过 500 KB 的构建提示保留；Mermaid/导出按需切分，实测资源见 p1-release.md，更多裁剪尚可做 |
| Rust 测试副作用 | 回收测试会向系统回收站放临时文件；本轮不清缓存 |
| 分发与资源认证 | 尚无安装器、自动更新、签名或所有设备内存指标认证；标识符 com.mdreader.app 待正式发布确认 |
| 后续功能 | 书签/关闭后位置记忆、Git 界面、长图导出、文件关联、高级 Diff/演示、插件/双链/国际化；见 requirements 第 12 节 |

---`);
s=replace(s,'### spec v23（2026-09-30）',`### spec v24（2026-10-01）

- D47 / R-45–R-47：有界全文搜索、Tiny 离线图表、当前草稿 HTML/PDF 与原生目标 grant。
- 更新当前接口/实现对照；纠正已实现功能仍列缺口、旧存储“从未调用”及旧路线。
- 文档测试检查当前第 7 节真实边界，R-01–R-47 连续，最终结果引用 p1-release.md。
- 默认检查在后台进行；保留目录确认/原生导出、AA、跨机器性能及 GUI 检查边界。

### spec v23（2026-09-30）`);
write('docs/spec.md',s);

s=read('docs/p0-acceptance.md');
s=replace(s,'2026-09-30 补充 R-43 右键快捷菜单与 R-44 动态界面改版；最新外观与鼠标反馈见 [动态界面](expressive-ui-acceptance.md)','2026-10-01 当前完整回归及根目录 EXE 身份见 [P1 发布记录](p1-release.md)；新增检索/图表/导出用法见 [P1 功能](p1-features.md)。最新工作台外观见 [工作台验收](workbench-ui-acceptance.md)，前序动态反馈见 [动态界面](expressive-ui-acceptance.md)');
s=replace(s,'npx playwright test --config playwright.release.config.ts --workers=1\npowershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-release.ps1','npx playwright test --config playwright.release.config.ts --workers=2\npwsh -NoProfile -File scripts/test-native-verification.ps1');
s=replace(s,'发布检查脚本要求先正常关闭应用。它通过 Explorer 启动根目录 EXE，在 Windows UI Automation 中寻找真实的「快速打开」控件，等待 10 秒检查响应，再重复启动检查单实例；不修改已有文档。','以上自动检查无头/后台进行，不弹原生窗口。verify-release.ps1 会启动应用并操作前台，只有明确允许占用桌面时运行；先保存并正常关闭用户应用，不强行结束进程。本轮未运行该前台脚本。');
s=replace(s,'发布包约 6.2 MiB，开发目录包含 node_modules、Rust target 和测试输出，不能用开发目录大小代表交付包；本次没有清理缓存。','根目录 EXE 的当前字节数/哈希见 p1-release.md；历史约 6.2 MiB 不是当前测量。开发目录含 node_modules、Rust target 和测试输出，不能代表交付包；本次没有清理缓存。');
s=replace(s,'Worker 和公式字体均随 EXE 本地打包，保持离线使用；浏览器内存模式不替代原生文件系统测试。','Worker、Mermaid 和公式字体随 EXE 本地打包；浏览器内存模式不替代原生文件系统/打印检查。目录选择确认及原生导出对话框/实际 PDF 回调尚未实机验证。');
write('docs/p0-acceptance.md',s);
s=read('docs/p1-features.md');
s=replace(s,'120 秒有效的一次性授权','120 秒有效的一次性授权（grant）');write('docs/p1-features.md',s);
