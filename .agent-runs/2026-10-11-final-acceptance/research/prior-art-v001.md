# 最终验收功能建议 prior-art v001

基线：`1c1a23667f18abb0e6b4dd22b2fec7c347eb2f0f`。访问时间：2026-10-11 04:32–04:35 UTC。只读 web 搜索与公开文档检查；未克隆、安装、运行或复制第三方代码。

## 相关性判断

相关。地书已具备标签、分屏、主题、全文搜索、草稿恢复与多格式导出，不宜再次把这些已实现能力当作待新增功能。用户最近重点是论文阅读和原生 Word 排版，学术编辑器的导出配置与文献引用流程能帮助挑选下一轮能力。prior-art 用于建议，不代替本项目实现与运行证据。

## 已阅读来源

1. [Zettlr 文档：Export](https://github.com/Zettlr/zettlr-docs/blob/master/docs/en/export/index.md)，ref=`master`，web 正文读取成功，44 行源文档；具体 commit SHA 页面未提供，故不声称固定 revision。支持单文件/项目导出、命名 profile、配置模板、多个投稿目标配置。可迁移：给地书现有 DOCX 导出增加学校/期刊排版配置与预览；无需照搬 Pandoc。适配成本中等，DOCX 样式、页眉页脚和资源安全需要独立实现。限制：Zettlr 采用 Pandoc，地书采用 docx.js；复杂学校模板不保证可以通过简单参数完全表达。
2. [Zettlr 文档：Citations](https://github.com/Zettlr/zettlr-docs/blob/master/docs/en/editor/citations.md)，ref=`master`。web 搜索返回文件正文（直接 open 超时，已如实记录）；支持引用库、引用键补全、参考文献与 CSL 风格，以及每文档 bibliography 配置。可迁移：离线 BibTeX/CSL-JSON 导入、引用键补全、文末参考文献生成。适配成本高，需要引用解析、CSL 引擎/许可审查、预览与 DOCX 一致性。限制：引用元数据质量依赖库内容；原生 Zotero 实时集成另有权限和跨进程复杂度。不得声称地书已缺少该功能，仅建议 S2 通过源码确认。
3. [Zettlr LICENSE](https://github.com/Zettlr/Zettlr/blob/develop/LICENSE)，ref=`develop`，正文成功读取；GPL-3.0。仅借鉴流程和界面思想；复制实现代码会有 GPL 义务，应先独立评估。`zettlr-docs` 仓库文档许可本次未能确认（其 raw LICENSE 访问失败），不可把应用 GPL 自动扩展至该仓库，不复制文档文本。

## 候选与排序依据（待 S2 确认）

- 高价值：可配置 DOCX 论文模板/排版 profiles；用户已明确论文输出要求，现有通用四风格无法代表每个学校/期刊标准。至少需可编辑字体、页边距、标题层级、页码与表格风格，未来考虑自定义 reference DOCX。
- 高价值：离线参考文献与引用管理；论文写作链路价值高，成本高于排版 profiles，先定义 BibTeX/CSL-JSON 与常用 CSL 样式范围。
- 中价值：源码围栏内嵌语言高亮与查找面板中文化；本地 spec 第 7.3 明确披露，独立于 preview 已有代码高亮。
- 发布质量优先于新增：原生保存/目录选择/文件关联/Word-WPS 视觉验证、性能与 Windows 10/多屏矩阵。这些是验证缺口，不应伪装成功能缺失。
- 低优先/需单独立项：自动更新、签名、多平台、Git 写操作、双链/插件。对简单本地论文阅读工具的价值需与体积、安全及维护成本权衡。

已观察到 spec 第 7.3 仍声称“尚无安装器”，而当前根目录历史交付已生成 NSIS；“没有未保存全文恢复”与 R-50 IndexedDB 草稿恢复说明存在口径冲突（阅读记录本身不保存全文属实）。S2 必须结合真实文件和源码核实再报告，勿仅依据历史文字判断未实现。
