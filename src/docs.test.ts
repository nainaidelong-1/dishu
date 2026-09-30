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

  it("需求编号无缺号（R-01~R-44、NFR-01~NFR-10）", () => {
    const missing: string[] = [];
    for (let index = 1; index <= 44; index += 1) {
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
    // 这几条是当前最重要的诚实性约束，删掉它们等于把未完成说成已完成。
    // 缺口会随进度变化，因此这份清单也必须跟着改——但**不能为了让测试变绿而删条目**，
    // 只有在对应的缺口真的被解决、且 spec 第 7 节同步更新之后，才允许替换。
    //
    // 2026-09-15 的替换记录：原先断言「应用窗口从未启动过」与「Tauri 通路从未在运行时被验证过」。
    // 应用窗口已首次启动并渲染（spec 7.2 有证据），因此这两条被替换为下面两条**仍然成立**的缺口：
    // 渲染通路已验证，但 IPC 通路仍未被调用过；原生对话框仍未实测。
    const required = [
      "## 7. 未完成与已知缺口",
      // 渲染通路与 IPC 通道都已验证；未验证的是本项目自己那 12 个命令
      "storage command 从未在运行时被调用过",
      // 对话框弹出与取消分支已实测；只差"选中并确认"那一次
      "选中目录后的成功路径",
    ];
    expect(missingAnchors(spec, required)).toEqual([]);
  });

  it("与需求文档互相关联", () => {
    expect(spec).toContain("requirements.md");
    expect(requirements).toContain("AGENTS.md");
  });
});

describe("README.md", () => {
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
