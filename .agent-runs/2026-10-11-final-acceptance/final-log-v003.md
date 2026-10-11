# 地书最终测试与功能盘点 v003
修订说明：本版本取代 v001/v002。v002 的 ledger 与 S1 accepted evidence 引用已按独立评审意见修正；独立总验收 v003 已 PASS，记录于 `reviews/final-acceptance-review-v003.md`。本报告引用 `state-v0025.json` 与 `events.jsonl` seq1–25。S1/S2 和总验收均通过；最终 consolidation/closure review 与审计记录 Git 提交仍在进行。

- 验收日期：2026-10-11（Asia/Shanghai）
- 源码基线：`1c1a23667f18abb0e6b4dd22b2fec7c347eb2f0f`
- 目标：最终自动化测试、发布产物一致性核对、当前缺陷与后续功能盘点。
- 执行限制：测试使用 headless Edge；未启动桌面窗口、安装器或 Office/WPS，不清缓存；未修改产品源码、文档或测试。
- 独立评审：S1 PASS（`reviews/S1-review-v002.md`）；S2 PASS（`reviews/S2-review-v001.md`）。

## 自动测试与构建

所有批准的自动检查在重试后退出码为 0。初次运行均遇到沙箱 `spawn EPERM`，保留了原失败输出，并按相同命令重试。

| 命令 | 结果 | 范围/限制 |
|---|---|---|
| `npm run verify` | PASS，退出码 0 | TypeScript 通过；Vitest 68 个文件、867 项通过；Rust 97 library + 2 binary + 9 filesystem tests，共 108 项通过。Rust 有一个测试函数命名警告。 |
| `npm run test:e2e -- --workers=4 --timeout=60000` | PASS，退出码 0 | headless Edge，219/219 通过，约 3.4 分钟；这些 E2E 使用浏览器测试壳，不能证明 Tauri/WebView 原生窗口已启动。 |
| `npm run build` | PASS，退出码 0 | 702 个模块转换。仍有 Vite 大 chunk 警告：主 JS 2,022.97 kB、Mermaid chunk 2,898.96 kB；另有 Tauri WebView 动态/静态导入警告。体积是冷启动/加载优化信号，不等于已确认的用户卡顿。 |

完整命令、首次失败与重试日志：`evidence/s1-commands-v001.md`。测试副作用的更正记录：`evidence/s1-artifact-side-effects-v002.md`；该 v002 取代其中错误恢复陈述的 v001。

## 发布文件身份

- 根目录与 `src-tauri/target/release/` 的 `地书.exe` 相同：7,601,152 bytes，SHA-256 `5832DDAE1EDBC8D27E4F38F1923207058494B29E6F2B69831D9D2981C3010F04`。
- 根目录与 NSIS bundle 的 `地书_0.1.0_x64-setup.exe` 相同：4,121,301 bytes，SHA-256 `48A2D5395C12F5D4DCAAB44A931433ADA23BCD38EE5BCB4DFB25C05681B594AF`。
- 隐藏参数 `--verify-embedded-frontend` 在根目录与 release EXE 均返回 0，但只检查 `custom-protocol` 编译标记；它不验证资源完整性、实际加载或 WebView 启动。
- 工作区还存在旧命名文件 `mdreader-preview-editor.exe` 和 `src-tauri/target/release/bundle/nsis/mdreader_0.1.0_x64-setup.exe`。它们本轮未删除；向他人分发时需确保只选用当前 `地书.exe` 与 `地书_0.1.0_x64-setup.exe`。

## 发现

### 确证问题

1. **P2，发布文档过期。** `docs/spec.md:1520` 和 `docs/requirements.md:456` 仍称安装包没有产物；当前根目录和 NSIS bundle 已有同 hash 的品牌安装包，且规格 v35 已记载生成。建议更新状态，写清“已构建，安装/卸载/升级尚未实机验收”。S2 独立评审确认，见 `evidence/s2-audit-v001.md#D-01` 与 `reviews/S2-review-v001.md`。本轮遵循只读审计范围，没有改这些文档。

2. **本轮测试流程的 E2E 输出路径有跨 run 覆盖缺陷。** `e2e/ui-refinement-s02.spec.ts` 将图像与清单写到固定旧验收路径，覆盖了历史 4 张 after PNG 和 4 份 manifest。4 份 manifest 已从保留日志精确重建，长度和 SHA-256 与旧 inventory 完全一致；原 4 张 after PNG 未找到副本，无法恢复。当前 after 路径中的图与 before 图一致，不能冒充历史 after 图。当前应用 E2E 仍是 219/219 通过；这是审计证据损失和测试隔离问题，不是已观察到的用户文档丢失或应用测试失败。建议以后使用唯一 run-scoped 输出目录，并测试该目录不得指向历史基线。详细核验：`evidence/s1-artifact-side-effects-v002.md`。

### 本轮未确认新的产品代码缺陷

静态审查确认主题、标签/分屏、全文搜索、草稿恢复、Word 导出和预览代码高亮已存在。阅读位置/书签只存位置元数据，R-50 单独保存未保存全文，二者语义一致。Word 学术风格目前为通用中文论文预设，不等于任何学校的指定模板。

## 未验证边界

- Tauri 桌面窗口、嵌入资源真实服务与 WebView2 首次/持续启动未验证；本轮隐藏 EXE 检查仅为构建标志检查。
- Windows 原生文件夹选择、保存/覆盖提示、PDF 回调、注册表文件关联实写与双击打开未验证。
- 当前安装包的实际安装、卸载、升级、旧数据迁移未执行。
- Word/WPS 的分页和公式视觉效果没有在真实 Office 环境验证；自动检查不等于真实文档排版验收。
- Windows 10、旧版 WebView2、多屏、长时间响应、冷启动、内存，以及完整 WCAG AA 验收未覆盖。

这些是本轮明确未验证的集成/兼容边界，不能视为通过，也不能单凭缺少实测断言功能失败。

## 后续功能建议

| 优先级 | 建议 | 原因/范围 |
|---|---|---|
| P1 | **可配置的论文排版 Profile** | 在现有通用 Word 风格基础上，允许按学校/期刊保存页面边距、字体字号、标题编号、页眉页脚、摘要/目录/参考文献等设置，并在导出前预览。和用户近期对论文 Word 格式的要求最相关。先做可控字段，不承诺兼容任意 Word 模板。 |
| P1 | **离线文献库与引用管理** | 导入 BibTeX/CSL-JSON、补全引用键、生成文末参考文献，并让预览与 Word 导出使用一致样式。当前只是 Markdown 引用文本，没有自动引文流程；成本高，需先界定引用语法、样式范围和依赖许可。 |
| P2 | **源码围栏语言支持与查找本地化** | 将少量常用语言解析器按需加载，并把源码查找/替换界面本地化。预览侧代码高亮和全文搜索已实现，因此不重复建设它们。 |
| P2 | **发布生命周期与更新链** | 先在干净环境实测安装、卸载、升级与数据迁移；确定持续对外发布后再评估代码签名和自动更新。 |

外部设计参考与适配限制记录于 `research/prior-art-v001.md`（Zettlr export profiles、citations 工作流）；本轮没有复制第三方代码。

## 调度与仓库范围

Planner、Executor、Reviewer assignments 与 verdict 记录在 `events.jsonl` 和 `state-v0025.json`。执行期间的实际 runtime 模型遥测不可用；报告只陈述 dispatch assignment，不推断真实运行模型。

本轮仅新增 `.agent-runs/2026-10-11-final-acceptance/` 验收记录和恢复被测试覆盖的旧 JSON 清单。tracked 产品文件没有改动。除本报告外，预存 `.agent-runs`、构建缓存、Node/Rust 缓存与旧 EXE 均未清理。清理计划为零删除，见 `cleanup-manifest-v001.md`。