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

  it("需求编号无缺号（R-01~R-47、NFR-01~NFR-10）", () => {
    const missing: string[] = [];
    for (let index = 1; index <= 47; index += 1) {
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
    expect(remaining).toContain("长图导出");
    expect(p1Release).not.toContain("正在运行最终检查");
    expect(p1Release).not.toContain("最终构建后记录");
    expect(p1Release).toMatch(/SHA-256[^\n]*[a-f0-9]{64}/);
    expect(p1Release).toContain("实际 WebView2 PDF 回调本轮尚未实机验证");
  });
  it("指向需求文档与 spec", () => {
    expect(readme).toContain("docs/requirements.md");
    expect(readme).toContain("docs/spec.md");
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
