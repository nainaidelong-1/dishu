# 清理清单 v001

- 运行：`2026-10-11-final-acceptance`
- 计划删除、移动或清理文件数：**0**
- 执行清理操作：**无**

本轮用户要求的是最终测试与功能盘点，没有授权清理缓存或项目文件。保留本轮完整审计输入、日志、截图、manifest、评审、状态快照和事件历史；保留历史 `.agent-runs`、`output`、测试产物、Node/Rust 构建缓存以及当前/旧 EXE 与安装包。测试覆盖的 4 份历史 JSON manifest 已按历史 hash 原样恢复；历史 after PNG 的不可恢复情况单独记录于 `evidence/s1-artifact-side-effects-v002.md`。

最终提交只选择本次 `.agent-runs/2026-10-11-final-acceptance/` 下的验收记录，不纳入其他预存未跟踪目录。Git commit 属于版本记录，不是清理或删除。
