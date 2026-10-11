/**
 * 文档一致性检查。
 *
 * 为什么把文档也纳入测试：`AGENTS.md` 要求每次改动配套测试，而文档类改动此前只能靠手工核对，
 * 一旦忘记更新就会出现"文档说的一套、代码做的一套"。这里把几条硬约定变成可执行的断言：
 *
 * 1. 文档自称的版本号，必须在自己的变更记录里有对应条目（防止改了版本忘了写记录）；
 * 2. 需求编号不能缺号（R-xx / NFR-xx 是唯一需求标识，缺号意味着追溯断裂）；
 * 3. `spec.md` 的决策轨迹编号必须连续（决策是历史记录，不能缺项）；
 * 4. **缺口披露不能被删掉**——`spec.md` 第 7 节的存在本身就是一条约定，
 *    它保证"未验证的事不会被说成已完成"，因此值得用测试守住。
 *
 * 用 Vite 的 `?raw` 直接读入文档，因此不需要 Node 类型声明。
 */

import { describe, expect, it } from "vitest";

import requirements from "../docs/requirements.md?raw";
import spec from "../docs/spec.md?raw";
import readme from "../README.md?raw";
import p1Features from "../docs/p1-features.md?raw";
import p1Release from "../docs/p1-release.md?raw";
import readingLibrary from "../docs/reading-library.md?raw";
import readingRelease from "../docs/reading-library-release.md?raw";
import featureCompletion from "../docs/feature-completion.md?raw";
import featureRelease from "../docs/feature-completion-release.md?raw";
import uiDesignAcceptance from "../docs/ui-design-refinement-acceptance.md?raw";
import cargoManifest from "../src-tauri/Cargo.toml?raw";
import packageManifest from "../package.json?raw";
import releaseBuildGuard from "../src-tauri/build.rs?raw";
import releaseBinaryCheck from "../src-tauri/src/main.rs?raw";

/** 列出缺失的锚点，便于失败时一眼看出缺什么 */
function missingAnchors(text: string, anchors: string[]): string[] {
  return anchors.filter((anchor) => !text.includes(anchor));
}

/** 展开形如 `#### D1 ·` 或 `#### D5–D8 ·` 的决策编号，返回实际覆盖到的编号集合 */
function coveredDecisionNumbers(text: string): Set<number> {
  const covered = new Set<number>();
  // 兼容 en dash / em dash / 连字符三种区间写法
  for (const match of text.matchAll(/^#### D(\d+)(?:[–—-]+D(\d+))?/gm)) {
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    for (let index = from; index <= to; index += 1) covered.add(index);
  }
  return covered;
}

describe("docs/requirements.md", () => {
  it("自称的版本号在变更记录里有对应条目", () => {
    const declared = requirements.match(/\| 文档版本 \| \*\*(v[\d.]+)\*\*/);
    expect(declared, "首部表格缺少「文档版本」行").toBeTruthy();

    const version = declared![1];
    expect(requirements, `变更记录里没有 ${version} 的条目`).toContain(`### ${version}（`);
  });

  it("需求编号无缺号（R-01~R-59、NFR-01~NFR-10）", () => {
    const missing: string[] = [];
    for (let index = 1; index <= 59; index += 1) {
      const id = `R-${String(index).padStart(2, "0")}`;
      if (!requirements.includes(id)) missing.push(id);
    }
    for (let index = 1; index <= 10; index += 1) {
      const id = `NFR-${String(index).padStart(2, "0")}`;
      if (!requirements.includes(id)) missing.push(id);
    }
    expect(missing, "需求编号缺号会导致追溯断裂").toEqual([]);
  });

  it("关键章节齐全", () => {
    const missing = missingAnchors(
      requirements,
      Array.from({ length: 14 }, (_value, index) => `## ${index + 1}. `),
    );
    expect(missing, "章节被删除或改号时，请同步更新本检查").toEqual([]);
  });

  it("保留「明确不做」清单，防止范围蔓延", () => {
    expect(requirements).toContain("## 7. 明确不做");
  });
});

describe("docs/spec.md", () => {
  it("自称的版本号在变更记录里有对应条目", () => {
    const declared = spec.match(/\| 当前版本 \| \*\*(spec v[\d.]+)\*\*/);
    expect(declared, "首部表格缺少「当前版本」行").toBeTruthy();

    const version = declared![1];
    expect(spec, `变更记录里没有 ${version} 的条目`).toContain(`### ${version}（`);
  });

  it("八个章节齐全", () => {
    const missing = missingAnchors(
      spec,
      Array.from({ length: 8 }, (_value, index) => `## ${index + 1}. `),
    );
    expect(missing, "章节被删除或改号时，请同步更新本检查").toEqual([]);
  });

  it("决策轨迹编号连续，不缺项", () => {
    const covered = coveredDecisionNumbers(spec);
    expect(covered.size, "没有解析到任何决策条目").toBeGreaterThan(0);

    const max = Math.max(...covered);
    const missing: number[] = [];
    for (let index = 1; index <= max; index += 1) {
      if (!covered.has(index)) missing.push(index);
    }
    expect(missing, "决策是历史记录，不允许缺号").toEqual([]);
  });

  it("决策轨迹保持「触发 / 决定」的日志体结构", () => {
    // 表格体只承载结论，日志体才留得住推导过程——这是刻意的格式约定
    const triggers = spec.match(/\*\*触发\*\*/g) ?? [];
    expect(triggers.length).toBeGreaterThanOrEqual(10);
  });

  it("保留维护约定：改动须同步更新、不得虚报已完成", () => {
    expect(spec).toContain("每次改动必须同步更新本文档");
    expect(spec).toContain("不得把未验证的事写进");
  });

  it("保留缺口披露 —— 未完成的事不能被悄悄删掉", () => {
    // D34 已在真实应用中验证存储与文件主链路；不能继续断言早期的「从未调用」。
    // 只检查当前缺口章节，避免历史日志中的旧句子掩盖当前披露的遗漏。
    const gaps = spec.slice(spec.indexOf("## 7. "), spec.indexOf("## 8. "));
    const required = [
      "## 7. 未完成与已知缺口",
      "目录选择器的确认分支尚未实机验证",
      "修正后的前台整脚本尚未重跑",
      "原生导出保存对话框与实际 WebView2 PDF 打印回调尚未实机验证",
      "完整 WCAG AA 审计",
      "Windows 10",
      "跨机器性能",
    ];
    expect(missingAnchors(gaps, required)).toEqual([]);
    expect(gaps).not.toContain("storage command 从未在运行时被调用过");
  });

  it("与需求文档互相关联", () => {
    expect(spec).toContain("requirements.md");
    expect(requirements).toContain("AGENTS.md");
  });
});

describe("README.md", () => {
  it("记录 P1 使用入口、限制与原生导出授权边界", () => {
    expect(readme).toContain("docs/p1-features.md");
    for (const anchor of ["R-45", "R-46", "R-47"]) expect(requirements).toContain(anchor);
    for (const anchor of ["1 MiB", "8 MiB", "32 MiB", "WebView2", "grant"]) {
      expect(p1Features).toContain(anchor);
    }
    expect(requirements).toContain("原生保存对话框");
    expect(requirements).toContain("单次授权");
    const remaining = requirements.slice(requirements.indexOf("## 12. "), requirements.indexOf("## 13. "));
    expect(remaining).not.toContain("跨文件全文搜索");
    expect(remaining).not.toContain("Mermaid");
    expect(remaining).toContain("macOS/Linux 实测与打包");
    for (const implemented of ["Git 状态（R-56）", "PNG 长图导出", "Windows 文件关联"]) expect(remaining).not.toContain(implemented);
    expect(p1Release).not.toContain("正在运行最终检查");
    expect(p1Release).not.toContain("最终构建后记录");
    expect(p1Release).toMatch(/SHA-256[^\n]*[a-f0-9]{64}/);
    expect(p1Release).toContain("实际 WebView2 PDF 回调本轮尚未实机验证");
  });
  it("指向需求文档与 spec", () => {
    expect(readme).toContain("docs/requirements.md");
    expect(readme).toContain("docs/spec.md");
    expect(readme).toContain("docs/feature-completion.md");
    expect(readme).toContain("docs/feature-completion-release.md");
  });

  it("记录了测试命令与交付前闸口", () => {
    for (const command of [
      "npm run verify",
      "npm run test",
      "npm run test:rust",
      "npm run test:e2e",
    ]) {
      expect(readme, `README 未记录 ${command}`).toContain(command);
    }
  });
});

describe("阅读书签与位置记忆文档", () => {
  it("阅读发布记录列出完整检查、根目录EXE身份及原始证据", () => {
    for (const command of ["npm run verify", "npm run test:e2e", "playwright.release.config.ts", "npm run build:exe", "--verify-embedded-frontend"]) expect(readingRelease).toContain(command);
    expect(readingRelease).toMatch(/SHA-256[^\n]*[a-f0-9]{64}/);
    expect(readingRelease).toContain("release-identity-v001.json");
    expect(readingRelease).toContain("早期失败日志保留");
  });
  it("阅读发布记录公开未实测边界与明确的导航恢复规则", () => {
    for (const limit of ["未启动前台应用", "不替代真实 GUI", "本轮未实机验证", "localStorage 无跨窗口事务", "自动位置只保留已保存 baseline", "Mermaid 布局完成", "重开分屏明确默认预览"]) expect(readingRelease).toContain(limit);
    expect(readingLibrary).toContain("最近操作的正文侧");
    expect(readingLibrary).toContain("重开后尚未操作正文的分屏");
  });
  it("保留需求当前版本、记录主题收敛决策与 UI refinement 验收", () => {
    expect(requirements).toContain("| 文档版本 | **v0.26** |");
    expect(requirements).toContain("### v0.22（2026-10-11）");
    expect(requirements).toContain("### v0.21（2026-10-02）");
    expect(requirements).toContain("### v0.20（2026-10-01）");
    expect(requirements).toContain("### v0.20（2026-10-01）");
    expect(requirements).toContain("| R-48 | 阅读书签 |");
    expect(requirements).toContain("| R-49 | 关闭后阅读位置记忆 |");
    expect(requirements).toContain("| R-56 | Git 状态与差异查看 |");
    expect(requirements).toContain("| R-57 | Markdown 导出 Word |");
    expect(spec).toContain("| 当前版本 | **spec v35");
    expect(spec).toContain("#### D49 ·");
    expect(spec).toContain("#### D50 ·");
    expect(spec).toContain("#### D51 ·");
    expect(spec).toContain("#### D52 ·");
    expect(spec).toContain("#### D53 ·");
    expect(spec).toContain("#### D54 ·");
    expect(spec).toContain("#### D55 ·");
    expect(spec).toContain("#### D56 ·");
    expect(spec).toContain("#### D57 ·");
    expect(spec).toContain("### spec v33（2026-10-11）");
    expect(requirements).toContain("### v0.24（2026-10-11）");
    expect(spec).toContain("### spec v32（2026-10-11）");
    expect(requirements).toContain("### v0.23（2026-10-11）");
    expect(requirements).toContain("| R-58 | 设置分类与明确保存 |");
    expect(spec).toContain("### spec v31（2026-10-11）");
    expect(spec).toContain("### spec v30（2026-10-10）");
    expect(spec).toContain("### spec v29（2026-10-10）");
    expect(spec).toContain("### spec v25（2026-10-01）");
    expect(spec).toContain("#### D48 ·");
    expect(spec).toContain("### spec v24（2026-10-01）");
    expect(uiDesignAcceptance).toContain("Token and selector map");
    expect(uiDesignAcceptance).toContain("8 passed");
    expect(uiDesignAcceptance).toContain("92/92 sampled text states");
  });

  it("描述真实添加入口与复用既有侧栏空间", () => {
    for (const anchor of ["添加书签", "Ctrl+Shift+B", "为此处添加书签", "大纲 / 书签", "不增加工具栏行"]) {
      expect(readingLibrary).toContain(anchor);
      expect(readme).toContain(anchor);
    }
    for (const anchor of ["Enter", "失焦提交", "Esc", "空名不提交", "目标行", "根目录"]) expect(readingLibrary).toContain(anchor);
  });

  it("公开所有本地记录预算与版本化安全校验", () => {
    for (const anchor of ["200 个书签", "200 份文档位置", "80 字符", "160 字符", "1 MiB", "版本化 localStorage", "Windows/UNC"]) {
      expect(readingLibrary).toContain(anchor);
      expect(requirements).toContain(anchor);
    }
    expect(readingLibrary).toContain("mdreader.reading.v1");
    expect(readingLibrary).toContain("拒绝越界路径");
  });

  it("区别阅读位置片段和独立的全文草稿恢复", () => {
    for (const text of [readingLibrary, spec, requirements]) {
      expect(text).toContain("已保存 baseline");
      expect(text).toContain("主动保存");
      expect(text).toContain("草稿片段");
    }
    expect(readingLibrary).toContain("当前草稿中的新片段不会自动存入阅读位置");
    expect(readingLibrary).toContain("全文恢复由独立的 R-50 草稿备份承担");
    expect(featureCompletion).toContain("草稿自动备份与崩溃恢复（R-50）");
    expect(featureCompletion).toContain("不会直接覆盖磁盘");
    expect(readingLibrary).toContain("源码和预览分别保存锚点");
    expect(readingLibrary).toContain("距旧行最近");
    expect(readingLibrary).toContain("回退到原行号");
    expect(readingLibrary).toContain("像素滚动可能有近似偏移");
  });

  it("保留写入失败/未来版本的会话降级与多窗口覆盖边界", () => {
    for (const anchor of ["写入失败", "未来版本", "本窗口本次会话", "仅内存", "一次状态栏通知", "直到重开", "不会再覆盖其他窗口记录"]) {
      expect(readingLibrary).toContain(anchor);
    }
    for (const anchor of ["每次写入前读取最新记录", "storage", "同一位置最后写入为准", "localStorage 无跨窗口事务"]) expect(readingLibrary).toContain(anchor);
    expect(readingLibrary).toContain("关闭后不会持久保留");
    expect(readingLibrary).toContain("不会被该窗口用内存状态反写覆盖");
  });

  it("区别根目录移除保留、改名迁移与真实回收清理", () => {
    for (const anchor of ["从程序移除根目录后记录保留", "重新加载该根目录后书签重显", "文件或目录改名会迁移记录", "真正回收文件/目录成功后清理相关记录", "清理 WebView 数据会清除阅读记录和书签"]) {
      expect(readingLibrary).toContain(anchor);
    }
    expect(readingLibrary).toContain("外部工具改名不会自动推断文件新身份");
  });

  it("当前路线移除已实现阅读功能并继续公开其他待办", () => {
    const roadmap = requirements.slice(requirements.indexOf("## 12. "), requirements.indexOf("## 13. "));
    const outOfScope = requirements.slice(requirements.indexOf("## 7. "), requirements.indexOf("## 8. "));
    const readmeRemaining = readme.slice(readme.indexOf("**仍需推进**"), readme.indexOf("**既有取舍**"));
    const specRemaining = spec.match(/^\| 后续功能 \|[^\n]+/m)?.[0] ?? "";
    for (const current of [roadmap, outOfScope, specRemaining]) {
      expect(current).not.toContain("书签");
      expect(current).not.toContain("位置记忆");
      expect(current).not.toContain("Git 界面");
      expect(current).not.toContain("长图导出");
      expect(current).not.toContain("文件关联");
    }
    expect(readmeRemaining).not.toContain("Git 界面");
    expect(readmeRemaining).not.toContain("长图导出");
    expect(outOfScope).toContain("Git 暂存、提交、推送与分支写操作");
    expect(roadmap).toContain("macOS/Linux 实测与打包");
    expect(featureCompletion).toContain("Git 状态与差异（R-56）");
    for (const anchor of ["WebView2 PDF", "完整 WCAG AA 审计", "Windows 10", "跨机器性能"]) expect(readingLibrary).toContain(anchor);
  });

  it("最新验收引用本批发布记录且此前发布记录保持历史身份", () => {
    expect(readme).toContain("docs/reading-library.md");
    expect(readme).toContain("docs/reading-library-release.md");
    expect(readme).toContain("此前批次的检查记录");
    expect(readme).toContain("docs/feature-completion-release.md");
    expect(spec).toContain("最新执行结果及 EXE 身份见 [feature-completion-release.md]");
    expect(requirements).toContain("当前检查范围见 p0-acceptance.md 与 feature-completion-release.md");
    expect(readingLibrary).toContain("不预填测试总量或 EXE 哈希");
    expect(readingLibrary).not.toMatch(/SHA-256[^\n]*[a-f0-9]{64}/);
  });
});

describe("R-50–R-56 功能说明与发布记录", () => {
  it("公布全部七项功能、入口及数据边界", () => {
    for (const anchor of ["R-50", "R-51", "R-52", "R-53", "R-54", "R-55", "R-56"]) expect(featureCompletion).toContain(anchor);
    for (const anchor of ["20 MiB", "64 MiB", "3200 万像素", "Ctrl+Shift+T", "IndexedDB", "只读"]) expect(featureCompletion).toContain(anchor);
    expect(featureCompletion).toContain("不执行暂存、提交、推送");
    expect(featureCompletion).toContain("不改其他程序的打开方式");
    expect(featureCompletion).toContain("不替代原生保存/覆盖对话框");
  });
  it("发布记录给出全量验证、EXE 哈希和未实测边界", () => {
    for (const command of ["npm run verify", "npm run test:e2e", "npm run build:exe", "--verify-embedded-frontend"]) expect(featureRelease).toContain(command);
    expect(featureRelease).toMatch(/SHA-256[^\n]*[a-f0-9]{64}/);
    for (const limit of ["未启动前台应用", "真实注册表", "PDF 打印", "无头 Edge"]) expect(featureRelease).toContain(limit);
  });
});

describe("发布 EXE 构建配置", () => {
  it("发布命令启用嵌入式前端并生成根目录 EXE", () => {
    expect(cargoManifest).toContain('custom-protocol = ["tauri/custom-protocol"]');
    expect(packageManifest).toContain(
      '"build:exe": "tauri build --features custom-protocol --no-bundle && node scripts/copy-release-exe.mjs"',
    );
    expect(releaseBuildGuard).toContain('std::env::var("PROFILE")');
    expect(releaseBuildGuard).toContain('"CARGO_FEATURE_CUSTOM_PROTOCOL"');
    expect(releaseBuildGuard).toContain("npm run build:exe");
    expect(releaseBinaryCheck).toContain("--verify-embedded-frontend");
    expect(releaseBinaryCheck).toContain('cfg!(feature = "custom-protocol")');
    expect(readme).toContain("npm run build:exe");
  });
});
