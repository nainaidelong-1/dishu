# Final Run Log v001 — UI Motion Redesign

**Run:** `2026-09-29-ui-motion`  
**Goal:** Deliver a visibly more polished and lively mdreader interface informed by Google Material and Apple Human Interface guidance, while preserving existing workflows.  
**Current status:** `CONSOLIDATING` — product work and acceptance are complete; UI-06 documentation review and commits are pending.  
**Canonical event range:** `1–34`, retained in full in `events.jsonl`.

## Outcome

The redesign gives the workspace, sidebar, document panels, and reading canvas clearer surface roles. The active document tab uses an inset visual pill while its outer tab remains the drag and click target. Shell and status surfaces use restrained translucency; buttons, navigation rows, menus, and panels have brief hover, pressed, focus, and arrival feedback. Reduced-motion preferences suppress travel and scaling. The Markdown reading surface stays neutral, offline operation is preserved, and no dependency or remote asset was added.

The approved implementation is in product commit `ecc9c66b0537c3eee07c5f7aa15b28189e6ff687` (`feat(ui): polish workspace surfaces and motion`). It contains:

- `src/App.css`
- `src/App.tsx`
- `src/App.test.tsx`
- `src/components/EditorToolbar.test.tsx`
- `e2e/document-tabs.spec.ts`
- `e2e/ui-layout.spec.ts`
- `mdreader.exe`

The changes include semantic light/dark surface tokens, translucent shell chrome, a distinct document-panel frame, tab pill styling, short interaction transitions, reduced-motion handling, and regression assertions for layout, contrast, and motion. Dark primary-button text contrast is 6.55:1; light mode is 5.47:1.

## Research and review decisions

The approved plan is `plans/plan-v004.md`, independently approved in `reviews/plan-review-v004.md`. Research is recorded in `research/official-guidance-v001.md` and `research/prior-art-v001.md`; the implementation adapts documented patterns rather than copying a branded interface.

The UI review sequence is retained in full. Review v001 approved the visible hierarchy. Review v002 found that opaque header surfaces hid the intended blur; review v003 found insufficient dark primary-button contrast. Those findings were corrected. Reviews v004 and v005 passed; v005 checked final screenshots, light/dark contrast, and the release verification record. The final acceptance record is `reviews/ui-review-v005.md`.

## Verification and release

All required checks passed after the implementation was frozen:

| Check | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm test` | 36 files; 482 tests passed |
| `npm run test:rust` | 77 tests passed: 66 library, 2 binary, 9 integration |
| `npm run test:e2e -- --workers=4` | 87 tests passed |
| `git diff --check` | Passed |
| `npm run build:exe` and explicit copy verification | Passed |
| `scripts/verify-release.ps1` | Passed: UI control in 2571 ms, responsive after 10 seconds, one process after repeated launch |

The root executable at `mdreader.exe` and the release executable matched SHA-256 `B2EA2F24DAF4C0D8B64D5A5D72C8F9523670C6B1C5AB4F6E4DB562B8C4460A61`; size is 6,555,648 bytes. The validated application process, PID 73000, remained open and responsive after verification. It must not be force-terminated.

Final screenshot evidence is under `evidence/UI-03/screenshots/`:

| Screenshot | Dimensions | SHA-256 |
|---|---:|---|
| `desktop-1024x900-v005.png` | 1024 × 900 | `537DDFAE658DF38B412C6ACBD4BFE9882300CABE8B1F8AC72E1D548FFE584801` |
| `compact-800x900-v005.png` | 800 × 900 | `144ED296A79CB9EF282219AE57C19A10F6C474E96317B3BA9FBD59B0EA7B8139` |
| `desktop-dark-1024x900-v005.png` | 1024 × 900 | `E784383E17CE4AEDC93CAF97A6CCC2DE4F32AE5245B338624D7993C143CF996D` |

The final screenshot snapshot and its relationship to the earlier v004 capture are explained in `evidence/UI-03/executor-report-v005.md`. Full verification details are in `evidence/UI-04/verification-v001.md`.

## Record integrity and remaining closeout

There are 34 contiguous events and 34 matching immutable state snapshots. Each event sequence and `snapshot_revision` matches the corresponding state's `revision` and `latest_event_sequence` for 1–34. The latest snapshot is `state-v0034.json`. The complete event history is uncompressed and must remain intact.

UI-01 through UI-05 are complete. UI-06 remains in progress: obtain independent consolidation review, record a cleanup receipt for the empty manifest, obtain independent closure review, commit the retained run artifacts in a docs-only bundle, then add the bundle commit SHA and exact file list to a new immutable final-log revision together with the matching next state snapshot and full event log. The documentation commits must remain separate from the product commit and local only. Do not compact the event log or delete cache/log files.


## UI-06 retained-record bundle commit (v002 addition)

- Bundle commit: `366f00bc10117571a04ba5f7e205e9e865f7ac00` (`docs: archive UI motion redesign run records`); local only, not published.
- `final-log-v001.md` SHA-256: `A47AD7506D99C2FB8BDD725B87F99934912649790AF7D218CB63319C1CA21578`. Its contents are preserved unchanged above.
- Exact changed-file list from `git diff-tree --no-commit-id --name-only -r 366f00bc10117571a04ba5f7e205e9e865f7ac00` (68 paths):

- `.agent-runs/2026-09-29-ui-motion/cleanup-manifest-v001.md`
- `.agent-runs/2026-09-29-ui-motion/events.jsonl`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/executor-report-v001.md`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/executor-report-v002.md`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/executor-report-v003.md`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/executor-report-v004.md`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/executor-report-v005.md`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/compact-800x900-v001.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/compact-800x900-v002.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/compact-800x900-v003.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/compact-800x900-v004.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/compact-800x900-v005.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-1024x900-v001.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-1024x900-v002.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-1024x900-v003.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-1024x900-v004.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-1024x900-v005.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-dark-1024x900-v001.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-dark-1024x900-v002.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-dark-1024x900-v003.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-dark-1024x900-v004.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-03/screenshots/desktop-dark-1024x900-v005.png`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-04/verification-v001.md`
- `.agent-runs/2026-09-29-ui-motion/evidence/UI-06/cleanup-receipt-v001.md`
- `.agent-runs/2026-09-29-ui-motion/final-log-v001.md`
- `.agent-runs/2026-09-29-ui-motion/inputs/goal-v001.md`
- `.agent-runs/2026-09-29-ui-motion/plans/plan-v001.md`
- `.agent-runs/2026-09-29-ui-motion/plans/plan-v002.md`
- `.agent-runs/2026-09-29-ui-motion/plans/plan-v003.md`
- `.agent-runs/2026-09-29-ui-motion/plans/plan-v004.md`
- `.agent-runs/2026-09-29-ui-motion/research/official-guidance-v001.md`
- `.agent-runs/2026-09-29-ui-motion/research/prior-art-v001.md`
- `.agent-runs/2026-09-29-ui-motion/reviews/closure-review-v001.md`
- `.agent-runs/2026-09-29-ui-motion/reviews/consolidation-review-v001.md`
- `.agent-runs/2026-09-29-ui-motion/state-v0001.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0002.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0003.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0004.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0005.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0006.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0007.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0008.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0009.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0010.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0011.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0012.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0013.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0014.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0015.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0016.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0017.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0018.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0019.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0020.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0021.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0022.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0023.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0024.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0025.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0026.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0027.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0028.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0029.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0030.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0031.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0032.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0033.json`
- `.agent-runs/2026-09-29-ui-motion/state-v0034.json`

The bundle commit result also retains the run review reports already tracked by preceding review-only commits. This docs bundle is separate from product commit `ecc9c66b0537c3eee07c5f7aa15b28189e6ff687`.

The independent consolidation and closure reviews passed. The approved cleanup manifest listed zero paths; the receipt records zero files removed. The full event ledger remains uncompressed. UI-06 completion is recorded in event sequence 35 and matching immutable snapshot `state-v0035.json`. The finalization commit own SHA is intentionally omitted to avoid self-reference.
