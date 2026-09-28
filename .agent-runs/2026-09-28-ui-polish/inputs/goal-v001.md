# User goal v001

用户要求：进一步优化 mdreader 的 UI 设计，并调研、学习一些优秀设计。

本轮目标：基于对公开 GitHub 项目中成熟编辑器/文档工具界面的源码与设计实现的只读调研，选定一个适合当前 Markdown 阅读器的高价值 UI 改进，完成实现、相关测试、完整验证、根目录 mdreader.exe 重建和 Git commit。

要求：
- 先调查优秀设计，引用仓库链接、具体 revision/ref 和相关源文件；总结可迁移模式、适配成本、局限与许可信息。
- 围绕当前产品和现有界面实现具体、有限、可验证的优化，不凭空大改产品方向。
- 每次实现改动补充或更新测试；交付前确保仓库规定的验证通过。
- 根目录 mdreader.exe 是当前交付路径，源代码变动后应同步构建。
- 本轮基线 Git commit：cfed534（feat: animate live document tab drags）；开始时工作区干净。
- 每次完成代码变更后创建 Git commit。
- 不发布、不部署、不向外部发送消息；GitHub 只读调研。不得克隆、安装、运行或复制外部仓库代码，也不引入依赖。
- 尽量不使用 Computer Use 插件；使用源码、浏览器自动化测试和构建验证。

授权操作：只读研究公开 GitHub 仓库；在当前仓库实现已批准计划中的 UI 改进；新增/更新测试；运行 typecheck、unit/e2e、Rust tests 及构建；更新根目录 exe；创建本地 Git commit。
