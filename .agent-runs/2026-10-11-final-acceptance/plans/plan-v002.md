# 地书最终验收计划 v002

状态：PLAN_READY，待独立 Reviewer 审查。输入：`inputs/goal-v001.md`；基线 HEAD=`1c1a23667f18abb0e6b4dd22b2fec7c347eb2f0f`；研究：`research/prior-art-v001.md`。本计划不授权新增产品功能或修复实现。

修订记录：按 `reviews/plan-review-v001.md` 的 PLAN_GAP 修正 S1 证据语义（cycle 1）。`--verify-embedded-frontend` 在本基线仅检查 custom-protocol 编译标记，不检查内嵌资源、不启动 WebView。S2/S3 与 prior-art 保持原内容；Planner assignment 继续 gpt-6.1-sol/medium，实际 runtime telemetry 未知。

## 目标与约束追踪

| 用户目标/约束 | 步骤 | 验收条件 |
|---|---|---|
| 最后测试，寻找问题 | S1、S2 | 当前实际命令/退出码/失败证据与实现位置，不引用旧计数代替本次运行 |
| 多代理独立验收 | 计划、S1、S2、独立 Review | 角色、输入 revision 与 dispatch ledger 可追溯；Planner 不代执行 |
| 还有哪些功能值得增加 | S2 | 区分已实现、确实缺少、人工验证缺口，并按用户论文场景/成本排序 |
| 不打扰正常工作 | S1、S2 | 所有 browser headless；不启动 GUI/安装器、注册表实写、不操作用户应用、不清缓存 |
| 每次改动可追溯 | S3 | 仅审计产物提交；若发现实现问题先报告，不在本计划内偷偷修改 |
| 真实边界 | S1、S2、S3 | 原生 GUI/Office/安装卸载未实际验证则明确列出，不能用 unit/E2E 替代 |

## S1 完整自动验收与交付物身份（Executor）

依赖：计划 Reviewer PASS。读取 package.json、Playwright 配置和发布脚本；记录 HEAD、git status、工具版本、开始时间。按序运行 `npm run verify`、`npm run test:e2e -- --workers=4 --timeout=60000`、`npm run build`，避免与其他代理重型任务争用。默认 Playwright headless；不得传 headed。测试产生临时文件/测试报告/编译缓存属于已授权验证产物；Rust 回收站测试可能放入其自建临时文件，不得清用户回收站。

全量失败时保留原始失败截图/输出/退出码，在不改源码的条件下可单 worker 独立复跑失败用例，分别报告首次与复跑结果。环境 EPERM、端口既有服务器等问题必须取证；确保测试服务器对应当前源码，不把旧服务当新版本，禁止终止用户进程。不得删除失败测试、改宽断言、用重跑抹掉不稳定问题。逐条识别失败属于产品、测试或环境，不能判断则标注未定。

通过隐藏 spawn 子进程运行根目录 `地书.exe --verify-embedded-frontend`（参照 copy-release-exe.mjs 的 windowsHide/timeout 方法，仅运行该命令，禁止调用脚本复制语义）；同样检查 release EXE（如存在）。本命令仅验证 `cfg!(feature="custom-protocol")` 的构建标记；成功不证明资源实际内嵌、资源完整性、可服务性或 WebView 启动成功。copy-release-exe.mjs 使用相同标记并比对复制 hash，也不增加资源验证证明力。受本轮 no-GUI 约束，内嵌前端资源加载与实际 WebView 启动均列为未验证。若额外只读检查 PE 字符串，最多表明字符串存在，不能称为资源完整性或加载检查。不执行 GUI 型 `scripts/verify-release.ps1`。记录根 EXE、release EXE、根 setup、bundle setup 的 SHA-256/字节数/路径，比较成对一致性；缺失或不一致报告。检查配置 productName、binary filename、图标路径与 `public/dishu.svg`/ICO/PNG 的文件格式/尺寸及测试断言；配置检查不等于图标在任务栏实际显示。安装器仅做身份/存在性验证，不运行安装。

验收：命令均退出0且实际计数记录；若失败，步骤可作为“验收执行已完成但产品未通过”返回并交 Reviewer，不声称 PASS。新版 build 不改已交付 EXE，hash 相等仅证明根与 release 字节相同，不独立证明全部二进制语义；构建标记与文件 hash 不构成内嵌前端资源完整性/加载验证。实际打包资源可加载性与本轮 WebView 启动仍未验证，报告须逐项披露。保存不可覆盖 `evidence/s1-commands-v001.md` 与输出日志，报告每项证据路径、时间、源码 revision、限制。如报告实际需重建 release 才能证明身份，先向 Controller 反馈计划缺口，禁止自行覆盖用户 EXE。

## S2 功能与风险只读审查（Executor）

依赖：S1 审查通过（Controller 可预先只读搜集，但最终结论必须接入 S1 输出）。读取 requirements R-01–R-59/NFR、spec 当前实现表与第7节、README、p0-acceptance、feature-completion、word-export、相关 App/渲染/导出/存储/Rust 实现及对应测试。roadmap.md 不存在，实际路线清单位于 requirements 第7/12节，勿凭文件缺失断言无路线。

重点：未保存保护/恢复、跨窗口标签、源码预览映射、公式 OMML 与非固定行距、文件增删改名/路径边界、设置提交/取消、现名和旧存储标识兼容、原生 grant/原子保存、安装包与图标一致性。源码审查仅形成证据，不代替运行。确证问题需有最小触发、观察/源码行、用户影响、严重级别、是否已有测试；可疑问题单列，不报成确证漏洞。

核对历史“未实现”叙述与最新代码：安装器与草稿恢复尤其容易被历史列表误判。功能建议参考 prior-art，但先搜到源码入口/解析插件/导出路径，再判缺失；已实现搜索/标签/主题/备份等不重复提议。输出不可覆盖 `evidence/s2-audit-v001.md`，包含需求状态表、确证问题、未验证风险、按价值排序建议（依据/成本/适用场景）。确认 citations/templates/围栏高亮/中文查找/自动更新是否真正不存在；脚注若只未显式插件也要进一步查解析链再判断。

验收：每条结论有当前 baseline 文件/行或 S1 输出支撑；明确 headless 仅测试内存 StorageProvider 而非完整 Tauri 外壳。至少披露原生目录确认、保存对话框/WebView2 PDF、注册表关联、Word-WPS 布局、安装/卸载/升级、GUI 持续响应、跨机器/Windows10、多屏、性能/内存、完整 WCAG AA 的验证状态。

## S3 接受、整合与收尾（Planner/Controller + 独立 Reviewer）

依赖：S1、S2 独立执行审查与总验收 Review PASS。Planner 合并成不可覆盖 `final-log-v001.md` 与最终报告，保留关键命令/退出码、初次失败和复跑、artifact hash、缺口、未来能力来源、模型 assignment/runtime 不可观测边界。创建 cleanup-manifest-v001.md；默认空清理集合，用户要求勿清缓存且审计日志必须留存。

独立 consolidation Review PASS 后只对获批冗余流程日志处理（默认零删除），写 cleanup-receipt-v001.md；独立 closure Review PASS。Controller 按 AGENTS 将本轮审计记录单独提交 Git，记录真实 commit；不要提交预存无关 .agent-runs。最终回答提供实际测试结论、确证问题/未验证边界及少量推荐项，若任何自动项失败不得称“全部通过”。模型策略审计由 Controller/Reviewer 按 skill ledger 执行，Planner 不猜 runtime 模型。

## 风险与权限

测试/构建会写缓存但不代表授权清理；Git 写入若需沙箱升级由 Controller 按用户明确 commit 纪律办理。所有源码、docs、tests 保持只读。发现必须修复的缺陷应输出新的计划 revision 并独立审查，才可扩大实现范围。GUI 与真实 Office 当前受不弹窗约束，报告为未验证，不要求用户现在授权打扰工作。现有功能与“通用学术风格”不等于任何学校指定标准，不能因尚无专用模板宣称 R-57 未实现。
