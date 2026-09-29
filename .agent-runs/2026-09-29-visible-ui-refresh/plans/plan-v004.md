# Plan v004 — visible workspace UI refresh

**Status:** PLAN_READY. This revision preserves corrections F1–F5 and addresses F6 from `../reviews/plan-review-v003.md`. Keep source implementation gated until an independent plan review passes.

## Objective and requirements

Make the app's visual redesign obvious when opened by giving the workspace a clearer hierarchy and more deliberate surfaces, while keeping the current Markdown reader and editor workflows intact. Use restrained Google Material and Apple-like clarity as references, with motion only to communicate state. Do not use Computer Use.

| Requirement | Covered by |
|---|---|
| R1 — visibly stronger whole-app change | S1 baseline evidence; S2 workbench redesign; S3 before/after review; S4 acceptance review |
| R2 — preserve reading, editing, tabs, split | S2 interaction-preservation criteria; S3 existing regression suites; S4 acceptance review |
| R3 — prove visual change | S1/S2 paired Edge screenshots; S3 full checks; S4 evidence review |
| R4 — update tests, commit changes, pass checks | S2 related tests; S3 checks and product commit(s); S5 record-bundle, ID-log, and post-closure record commits including retained S1–S3 evidence |
| R5 — no Computer Use | S1/S2 use Playwright with local Edge only |

## Prior art

See [prior-art-v001.md](../research/prior-art-v001.md). Retain its existing source references and disclosed revision-ref limitation. Apply its recommendation to use a coordinated token and state-feedback system in existing CSS; do not copy code or add dependencies.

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
- **Scope:** Run `npm run verify`, `npm run test:e2e -- --workers=1`, and `npm run build`. Before invoking `npm run build:exe`, inspect whether a root `mdreader.exe` process is running; `build:exe` includes the release build and `scripts/copy-release-exe.mjs`, which copies to the repository-root `mdreader.exe`. If it is running, do not terminate it and do not invoke the copy-containing command while it is open. Complete the other checks, preserve the completed source/test commit and any available release build, then tell the user to close the app normally before retrying the executable copy. If no process is running, run `npm run build:exe` and confirm the root executable was refreshed.
- **Artifacts:** exact command logs, test/build summaries, root executable if safely refreshed, SHA-256, and commit ID(s).
- **Acceptance:** `npm run verify`, `npm run test:e2e -- --workers=1`, and `npm run build` exit 0; E2E has no failing tests. Run `npm run build:exe` only after the process check confirms the root executable is not running; if it is running, report the copy as pending normal user closure and do not kill it. Commit the source and tests, and the resulting executable when refreshed, according to the project's commit discipline.

### S4 — independent product acceptance review

- **Dependencies:** S1–S3 evidence and verification results are available.
- **Scope:** An independent Acceptance Reviewer evaluates R1–R5 against the screenshots, visual comparison, source diff, related test results, full verification logs, executable status, and product commit IDs. Record each requirement's evidence and a `PASS` or `GAP`; this review is separate from plan review, consolidation review, and closure review. Do not begin consolidation until this acceptance review passes. If any criterion is a gap, return it for correction and repeat the applicable verification and acceptance review.
- **Artifacts:** `reviews/acceptance-review-v001.md` and the corresponding state-ledger status/reference.
- **Acceptance:** All R1–R5 are supported by traceable evidence; test and verification results pass. If the EXE copy awaits the user closing the app, record that precisely and do not represent the executable refresh as passed.

### S5 — consolidate retained records and close the workflow

- **Dependencies:** S1–S4 complete, with S4 acceptance review passed.
- **Scope:** Planner/Controller prepares `final-log-v001.md` as a draft with the explicit placeholder `RECORD_BUNDLE_COMMIT_ID_PENDING`, recording decisions, dispatches, independent reviews available at this point, evidence, command results, and product commit IDs. Prepare a cleanup manifest with `targets=[]` and a receipt with `removed=[]`; retain every target and evidence file. Do not delete, move, compress, or compact any run file, including `events.jsonl`.
- Before the first commit, an independent Consolidation Reviewer checks the candidate record bundle, its file list and hashes, the empty manifest/receipt, and inclusion of every retained S1–S3 evidence file. Include the passed consolidation-review record and applicable state/event updates in the first commit.
- The first commit is the named **record-bundle commit**. Planner/Controller commits the final-log draft with its placeholder, empty cleanup manifest/receipt, all retained S1–S3 evidence (before/after screenshots, capture and visual-comparison notes, verification/test/build logs or summaries, and associated hashes), then-current review records, and relevant state/event records. After creating it, Planner/Controller obtains its actual object ID from Git and verifies the committed tree contains the declared bundle.
- The second commit is the named **record-bundle-ID log commit**. Planner/Controller replaces only `RECORD_BUNDLE_COMMIT_ID_PENDING` in `final-log-v001.md` with the verified first commit ID, then commits that log change alone. This two-commit sequence avoids putting a commit's ID inside its own contents.
- After the second commit, an independent Closure Reviewer performs the final independent review. The reviewer verifies both commit IDs and trees, confirms the log records the first commit ID and the second commit contains only the placeholder substitution, and checks every retained S1–S3 evidence file and hash, the empty manifest/receipt, and the intact, uncompacted `events.jsonl`. Record both commit IDs and the review result in the closure-review report.
- The closure review and any post-second-commit updates to the final log, state, events, or evidence are later-added retained records: Planner/Controller commits them in a named **post-closure-record commit** (or corresponding follow-up commits) after review. Any further review, state, event, or evidence added later also receives a corresponding commit. Leave no retained record changes uncommitted.
- **Artifacts:** final log with the record-bundle commit ID and closure-review result; cleanup manifest (`targets=[]`); cleanup receipt (`removed=[]`); all retained S1–S3 evidence; consolidation and closure reviews with the two verified commit IDs; committed state/event records; record-bundle, record-bundle-ID log, and post-closure-record commit IDs where available.
- **Acceptance:** The first commit contains the full declared record bundle with the placeholder; the second commit contains only the final-log ID substitution; the final independent review verifies both commits and all retained evidence; the final log records the first commit ID and closure result; manifest and receipt confirm that nothing was removed; `events.jsonl` remains intact and uncompressed; all later-added records are committed.

## Risks and boundaries

- A CSS-only pass could still look subtle. S2 therefore has a visual acceptance gate requiring changes across at least four prominent regions and direct same-size screenshot comparison.
- Stronger elevation/spacing can reduce room for the document. Keep layout responsive and test current split and narrow-window flows.
- Theme is a user preference. Preserve the selected theme and implement a matching hierarchy in both schemes.
- Do not use remote fonts/icons, add packages, modify Markdown parsing, or change document persistence/undo semantics.
- All browser capture and interaction checks use the existing local Playwright + Edge setup; no Computer Use plugin.
- No file cleanup or event-log compaction is authorized by this plan. The cleanup manifest and receipt are explicit empty records.
