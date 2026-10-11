# S1 测试产物副作用核查 v001

基线 HEAD：`1c1a23667f18abb0e6b4dd22b2fec7c347eb2f0f`。全量 headless Edge E2E 运行 `e2e/ui-refinement-s02.spec.ts` 时，`captureWorkspace()` 将 4 张截图写入旧目录 `.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/`，并将 4 份清单写入旧目录 `output/playwright/s02/manifest/`。

## 截图恢复

旧 `screenshot-index-v002.md` 与 `retained-inventory-v001.md` 同时记录了四张历史图 SHA256。`screenshots/before/workspace-{theme}.png` 与这些旧 after SHA256 对每个主题都一致；本轮新图另存于 `screenshots/s1-e2e-workspace-{theme}-v001.png`。旧 after 图已从哈希匹配的副本恢复并复核：

| 主题 | 历史 SHA256 / 恢复后 SHA256 | 本轮新图 SHA256 |
|---|---|---|
| dark | `d840ea40804572afe2d6dda7c94f5664c819b245b9e9de6e418875ef3d07a86f` | `a9fa8dcb97977005271e92b9024adafef401e7b2e7748adb7649c1451cc70588` |
| light | `ce00dd1e4f11cec9ea3bc21d77e915c52b17bd0d97a59331a2997487d3b8c868` | `c98777d29969c34770ef8b5d2c9ab529fa2d20f678b6d39fb6530489e0c9ff26` |
| warm | `bef6a03b140dd9b0e1acd73b0a3f0ab77098f67b30b04b02797a9e347ae11376` | `a7fb7c2c41ba390297a249d5c8882a2fbbdfb48b934523a812cc00288d7fad49` |
| white | `d33b6bbd17f28dc3f6cb27b07c1ec685aedb7d1a1e5515c09607df054347648a` | `53bb2c47396bd2599adb81a54f6900acd816a19988a69faf2c20d0d96b561d67` |

本次执行证据记录了最初恢复脚本两次因校验输入写错/已存在文件处理而未能完成恢复，第三次先以新图哈希确认副本，再恢复四张 after 文件，最后逐张核对通过；没有删除截图。

## 历史清单覆盖

`retained-inventory-v001.md` 保存了旧清单的名称、长度和 SHA256。四份旧 JSON 在本轮前长度均为 931 或 934 字节，SHA256 分别为 dark `19d6e558e3c888def6b705e2559cef7c9c1e149662a8586f9cd919e9a47b4562`、light `6335ea4fb280d69560c79afd57e59fd4d1b329ca763bb507f3272b25e724eecd`、warm `fe7ee385e0f91ea9b0b40ae72a86b15dec24c113f785c9fc0a7980eba13d983a`、white `4b795ec5e652cc8d460ad7fd12d03ea3ca3724e232342553e9aad4f4a732b164e`。现在四份清单被 E2E 重写，当前 SHA256 是 dark `3229c4e7b046a4df12107261789530759beb7402b9e80a3a8af4dbaec60cbcd2`、light `1ea198cf709b6c2109092b9acff21b5689a0c75a5e850eba4837fd017f0e4041`、warm `6c6c2728a30dc760456f4834a697851d340d1352ef721761a83bb7e1d2814ce1`、white `e59678c425ed52a6cc26d129892a876bee315b406733db27d60379099fea9b29`。

检索已保留目录中的相同清单副本未找到；从历史运行日志尝试重建 JSON 后，计算出的 SHA256 与保留清单中的旧值不符，因此不把重建内容冒充原件。历史清单原字节不能仅凭留存哈希恢复。本报告不伪造/近似重建旧 JSON。确证的自动化测试副作用：`e2e/ui-refinement-s02.spec.ts` 直接写入跨 run 的既有截图和 manifest 路径；本轮运行因此覆盖了四份历史 manifest。源码只读，尚未修改测试隔离逻辑。
