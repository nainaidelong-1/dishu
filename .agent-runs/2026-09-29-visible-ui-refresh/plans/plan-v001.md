# Plan v001 — visible workspace UI refresh

**Status:** PLAN_READY (Controller-authored fallback; the dispatched Planner attempts did not return artifacts). This plan requires an independent plan review before implementation.

## Objective and requirements

Make the app's visual redesign obvious when opened by giving the workspace a clearer hierarchy and more deliberate surfaces, while keeping the current Markdown reader and editor workflows intact. Use restrained Google Material and Apple-like clarity as references, with motion only to communicate state. Do not use Computer Use.

| Requirement | Covered by |
|---|---|
| R1 — visibly stronger whole-app change | S1 baseline evidence; S2 workbench redesign; S3 before/after review |
| R2 — retain reading, editing, tabs, split | S2 interaction-preservation criteria; S3 existing regression suites |
| R3 — prove the change | S1/S2 paired Edge screenshots; S3 full checks |
| R4 — tests and commits required by AGENTS.md | S2 related tests; S3 all checks and commits |
| R5 — no Computer Use | S1/S2 use Playwright with local Edge only |

## Prior art

See [prior-art-v001.md](../research/prior-art-v001.md). The recommendation is to apply a coordinated token and state-feedback system in existing CSS, not to add an upstream component dependency.

## Ordered steps

### S1 — establish a comparable visual baseline

- **Dependencies:** none.
- **Scope:** Run the existing Vite/Playwright app in local Edge, seed or open one representative Markdown document using existing test helpers, and capture a 1440×900 light-theme screenshot before source changes.
- **Artifacts:** `evidence/S1/before-v001.png`; a short capture note recording the browser viewport, theme, fixture/content, and base commit.
- **Acceptance:** The screenshot visibly includes the application header, file navigation, at least one document tab, editing controls, and a populated preview; it is legible and usable as a fair comparison with S2.
- **Evidence:** PNG plus SHA-256 and screenshot dimensions; no code changed in S1.

### S2 — redesign the visible workspace and capture the result

- **Dependencies:** S1 approved.
- **Scope:** Primarily `src/App.css`, with the smallest necessary markup/test changes. Give the outer workbench, navigation/sidebar, browser-style document tabs, editing toolbar, and reading canvas a coherent surface/type/spacing hierarchy. Use a calm neutral canvas, a crisp document surface, clearer active-tab/accent states, grouped controls, and consistent hover/focus/selected feedback. Make the reading area visually distinct from its surrounding chrome. Preserve user-selected light/dark theme, existing accessibility focus indicators, responsive split panes, and `prefers-reduced-motion`.
- **Artifacts:** changed source and related tests; `evidence/S2/after-v001.png`; source diff/head reference.
- **Acceptance:** In the same viewport/content as S1, at least four target regions (header, sidebar, tabs, toolbar, reading canvas) have clearly inspectable changes in surface, grouping, spacing, or state hierarchy. The independent reviewer can identify the redesign at normal screenshot scale. No text/control is clipped at the baseline viewport. No new UI dependency is added.
- **Behavior criteria:** existing tab switching/closing/dragging, split panes, preview editing, and formatting controls still work. Reduced-motion preference suppresses nonessential transitions.
- **Evidence:** paired screenshots and a written visual comparison; targeted Vitest and Playwright assertions for the retained interactions and reduced-motion/state styles.

### S3 — full verification, executable update, and product commit

- **Dependencies:** S2 approved.
- **Scope:** Run `npm run verify`, `npm run test:e2e -- --workers=1`, `npm run build`, then `npm run build:exe`. Before copying the release executable to the repository-root `mdreader.exe`, inspect whether a running `mdreader.exe` process holds that target. Never terminate a user's process; if it is open, preserve the source build and ask the user to close the app normally before the final copy. The last observed process listing was empty, but check again at execution time.
- **Artifacts:** exact command logs, test/build summaries, root executable if successfully refreshed, SHA-256, and commit ID(s).
- **Acceptance:** all commands exit 0; E2E has no failing tests; root EXE launches if it was safely replaced. Commit the source, tests, and resulting executable according to the project's commit discipline. If a binary copy is blocked by an open process, report the precise blocker and keep the completed source/test commit reviewable.

### S4 — integrate records and close the workflow

- **Dependencies:** S1–S3 and acceptance review pass.
- **Scope:** Planner integrates approved outputs, writes a canonical `final-log-v001.md`, and proposes a cleanup manifest limited to redundant scratch logs. Independent reviewers inspect the manifest, approve before any cleanup, and then separately verify the cleanup receipt and retained evidence. Preserve source, tests, executable, screenshots, state snapshots, and review records.
- **Acceptance:** canonical log covers decisions, dispatches, reviews, evidence and test results; manifest removes no required artifact; closure review passes; terminal state records event-log compaction.

## Risks and boundaries

- A CSS-only pass could still look subtle. S2 therefore has a visual acceptance gate requiring changes across at least four prominent regions and direct same-size screenshot comparison.
- Stronger elevation/spacing can reduce room for the document. Keep layout responsive and test current split and narrow-window flows.
- Theme is a user preference. Preserve the selected theme and implement a matching hierarchy in both schemes.
- Do not use remote fonts/icons, add packages, modify Markdown parsing, or change document persistence/undo semantics.
- All browser capture and interaction checks use the existing local Playwright + Edge setup; no Computer Use plugin.
