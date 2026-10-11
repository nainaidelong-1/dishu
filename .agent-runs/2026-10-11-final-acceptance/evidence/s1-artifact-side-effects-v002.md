# S1 测试产物副作用核查 v002

本文件取代 v001 中有关旧截图和清单恢复的结论，并更正 `s1-commands-v001.md` 中相同的错误表述。v001 保留作为历史记录，不应再用来判断恢复结果。

## 结论

- 全量 headless E2E 通过 219/219，但测试写入固定的跨运行路径，覆盖了前一验收留存的 4 张 after 截图和 4 份 JSON manifest。
- 4 份 manifest 已从保留日志精确重建并恢复；每份字节数和 SHA-256 都与旧清单吻合。
- 4 张原 after PNG 未找到精确副本，无法从日志、截图元数据或 SHA-256 恢复。after 路径现在存放的是 before 图，不是原 after 图；此前报告声称“已逐张恢复”是错误的。
- 本轮 E2E 新截图副本保存在本次验收目录。没有启动 GUI，也没有修改产品源码。

## 受影响文件及恢复核验

`e2e/ui-refinement-s02.spec.ts` 的 `captureWorkspace()` 将产物固定写入旧验收路径：PNG 写入 `.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-{theme}.png`，JSON 写入 `output/playwright/s02/manifest/workspace-{theme}.json`。全量 E2E 用新产物覆盖了这些文件。

| 主题 | 原 after PNG SHA-256（inventory） | 当前 after 路径 SHA-256（与 before 相同） | 原 manifest SHA-256（inventory） | 恢复后 manifest SHA-256 |
|---|---|---|---|---|
| dark | `29c82c4817959509861f67e89ff6f92eabfa7199363b14ee394bed59170ec915` | `d840ea40804572afe2d6dda7c94f5664c819b245b9e9de6e418875ef3d07a86f` | `19d6e558e3c888def6b705e2559cef4c9c1e149662a8586f9cd919e9a47b4562` | `19d6e558e3c888def6b705e2559cef4c9c1e149662a8586f9cd919e9a47b4562` |
| light | `fd4f805f17f97758383f98c02554767e74939c04c838037fc19b461cf33b4cf3` | `ce00dd1e4f11cec9ea3bc21d77e915c52b17bd0d97a59331a2997487d3b8c868` | `6335ea4fb280d69560c79afd57e59fd4d1b329ca763bb507f3272b25e724eecd` | `6335ea4fb280d69560c79afd57e59fd4d1b329ca763bb507f3272b25e724eecd` |
| warm | `a3f9c1f81e099fd9690f4694ffca6cb3d738c9bfeadaced69d109eb4a7c8e7dd` | `bef6a03b140dd9b0e1acd73b0a3f0ab77098f67b30b04b02797a9e347ae11376` | `fe7ee385e0f91ea9b0b40ae72a86b15dec24c113f785c9fc0a7980eba13d983a` | `fe7ee385e0f91ea9b0b40ae72a86b15dec24c113f785c9fc0a7980eba13d983a` |
| white | `5321b38c486213e6a94bbbb7a2a1a6b09bb3b8d989579bcdd9a3947d7686f299` | `d33b6bbd17f28dc3f6cb27b07c1ec685aedb7d1a1e5515c09607df054347648a` | `4b795ec5e652cc8d460ad8a440ee3a1ca3724e232342553e9aad4f4a732b164e` | `4b795ec5e652cc8d460ad8a440ee3a1ca3724e232342553e9aad4f4a732b164e` |

Manifest reconstruction used the retained `.agent-runs/2026-10-03-ui-design-refinement/evidence/s02-playwright-v001.log`: extract each `S02_M2_TEXT` screenshot object, set `sourceBaseRevision` to `UNRECORDED`, then serialize using `JSON.stringify(object, null, 2)`. The recovery script is `evidence/recover-retained-manifests-v001.mjs`; it validates all four expected historical sizes and hashes before writing, then verifies each restored file afterward. Its output is retained in the S1 execution transcript and the hashes above.

PNG recovery checks compared the current after files with both the old after-image hashes and their matching before files. All four after files equal the before files and differ from the retained historical after hashes. The independent Reviewer also searched `.agent-runs`, `output`, and `test-results` for exact copies and found none. A full repository scan outside generated dependency/build directories likewise did not identify a byte-identical old after PNG. These original screenshots are therefore an unresolved, irreversible loss of historical audit evidence; no substitute capture is presented as the original.

## Corrective finding

The harness has a cross-run output-path collision. Future executions should write screenshots and manifests to a unique run-scoped directory or an explicitly supplied output root, then keep any intended baseline update as a separate reviewed operation. The E2E suite should also assert that its output root is isolated from retained historical runs. This finding concerns test artifact handling; it is not evidence of application data loss or a product runtime defect.

## References

- Historical inventory: `.agent-runs/2026-10-03-ui-design-refinement/retained-inventory-v001.md` (PNG entries 72–75; manifest entries 505–508).
- Prior test log containing the screenshot metadata: `.agent-runs/2026-10-03-ui-design-refinement/evidence/s02-playwright-v001.log`.
- Harness write paths: `e2e/ui-refinement-s02.spec.ts` (`evidenceDir`, `artifactDir`, and `captureWorkspace()`).
- Current-run screenshots: `evidence/screenshots/s1-e2e-workspace-{dark,light,warm,white}-v001.png`; current-run manifest copies: `evidence/s1-e2e-manifest-{dark,light,warm,white}-v001.json`.
