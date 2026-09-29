# Final Log v001 — draft for the record bundle

**Run:** `2026-09-29-visible-ui-refresh`  
**Plan:** `plans/plan-v004.md` (approved after independent plan review)  
**Status:** Product acceptance and independent S5 closure review passed. Record-bundle commits C1/C2 and post-closure record commit C3 are finalized. This final log update records C3 and the terminal run state.

## Goal and decisions

The goal was to make the application redesign immediately visible while preserving Markdown reading, editing, multi-tab, split-pane, and preview-editing workflows. The approved plan applied a coordinated hierarchy across five regions: application header, navigation/sidebar, document tabs, editing toolbar, and reading canvas. It retained theme support, focus visibility, responsive panes, and reduced-motion behavior. No new dependency was introduced. Screenshots and checks used Playwright with local Edge; Computer Use was not used.

The approved plan is `plans/plan-v004.md`, SHA-256 `989E16862C62E4F5E78FE1DE90CB10F36C5C4B44B38C9B17F75E631946633FD0`. Its prior-art summary is in `research/prior-art-v001.md` (SHA-256 `E59372F5257627B66B4F39BDD226F9EECEF206D39A9A0A4DF9407F8851D8BD94`). The plan-review report is `reviews/plan-review-v004.md` (SHA-256 `2DD2D4FE9C989AFB48CC432AFE702DF4F0DAB7838222C26DCF88A65C507CAFE3`).

## Dispatch and review record

The state snapshots and append-only `events.jsonl` preserve the complete dispatch history, corrections, retries, and review transitions. Through the S4 acceptance review, all recorded dispatches matched the plan's `gpt-6-luna/max` assignment. Runtime model telemetry was unavailable, so accepted dispatch records establish requested/assigned settings but cannot independently confirm runtime execution. Several initial planning attempts returned no artifacts and were interrupted; plan revisions v001–v004 and their reviews are retained.

Independent reviews completed before S5 consolidation:

- Plan v004: PASS; S1 authorized.
- S1 baseline: PASS.
- S2 visible redesign: PASS.
- S3 verification and executable update: PASS, ROUTINE. Nonfatal warnings and initial default-sandbox `spawn EPERM` attempts are documented in its report and raw logs.
- S4 acceptance: PASS for R1–R5.
- S5 consolidation: PASS, ROUTINE. The reviewer verified the candidate record inventory, S1–S3 evidence and hashes, executable metadata, commit chain, empty cleanup records, and event sequences 1–69. Report: `reviews/consolidation-review-v001.md`, SHA-256 `73B69058DC8F0F109214C6348D7E3B1A14C16DDB4964DE279D31A025C810CA19`.

## Before/after evidence

- S1 baseline: `evidence/S1/before-v001.png`, 1440 × 900, SHA-256 `E9E17D0E0F0928D2DF66981C8D859F3D561064039F73C83C333D32C6EA635738`, captured before source changes at base commit `9db158fbde6cd4b78a53fbd58214f684c5b6ce7e`.
- S2 result: `evidence/S2/after-v001.png`, 1440 × 900, SHA-256 `48EBACA6D58EA0040AA29E1267AB3FF254F52AACAD4623B4204B9AD7D967B3E3`.
- `evidence/S2/visual-comparison-v001.md` documents visible changes in all five major regions at the same viewport and sample README flow. S1/S2 capture notes and scripts are retained.

## Tests, builds, and executable

S2 focused checks passed: 40 Vitest tests and 46 focused Playwright tests; the UI-layout screenshot-path rerun passed 6 tests. S3 full checks passed:

- `npm run verify`: TypeScript check passed; 492 Vitest tests across 36 files; 77 Rust tests; zero failures.
- `npm run test:e2e -- --workers=1`: 89 passed, zero failed.
- `npm run build`: exit 0, 644 modules. Vite emitted nonfatal dynamic-import and chunk-size warnings.
- `npm run build:exe`: exit 0 after confirming no root `mdreader` process was running. No process was terminated.

The initial default-sandbox attempts for verify, E2E, and build ended at process launch with `spawn EPERM`; exact retries completed successfully. Both initial attempts and successful retry logs are retained. The EXE build also produced documented nonfatal linker/bundle notices.

Root `mdreader.exe` was refreshed from 6,558,208 bytes (SHA-256 `54053567E6D1C14075CA6B793AD7395ED13089B6C1EB58C3A04A1F14A5E72067`) to 6,559,232 bytes (SHA-256 `8232BD19049DA403FC71DCFB5DE7C028D275F59107FDE73C815C4BCDBEF1C828`). The process check was immediately before the copy-containing build command.

## Product commits

1. S1 baseline evidence: `75ec8fe51c280ab22ac403ad524421418cbdcaf0` (`docs: capture S1 UI baseline`).
2. S2 redesign, related E2E specs, and before/after comparison evidence: `0b199935141bf4ad5290e48749b3a6ee10ca2769` (`Refresh workspace surface hierarchy`).
3. S3 verification evidence and refreshed root executable: `1a8b9b43384f2d4024cd1c8bfe71477b942b464c` (`build: refresh executable and record S3 verification`).

## S5 record commit chain

- Record-bundle commit: `06bd3e29b98bea78cf6e87b3567d555015b23dc3`.
- Record-bundle-ID log commit C2: `288acc96f3e42cb7f98c4947f71f9146b0cca548`; it replaces only the pending-ID marker with the verified C1 ID.
- Independent consolidation review v001 passed, then a post-commit hash audit found truncated displayed paths in inventory v001/v002 and a stale self-hash entry in v002. The originals remain as historical records. `evidence/S5/record-bundle-inventory-v003.md` is the corrected static-file inventory for the original record bundle; all 36 listed paths, sizes, and hashes passed independent review. The correction note is `evidence/S5/inventory-audit-correction-v001.md`; its independent PASS addendum is `reviews/consolidation-review-v002-addendum-v001.md` (SHA-256 `9DC03E02D055AE20C127D076E98374992138B67EB4002B19FCA0A765855D567E`). The final C1 `06bd3e29b98bea78cf6e87b3567d555015b23dc3` contains the amended record bundle, and C2 `288acc96f3e42cb7f98c4947f71f9146b0cca548` records its ID in this log.
- Closure review v001 returned GAP (P2): this log used an unresolved hash variable instead of the addendum SHA above. `evidence/S5/closure-log-correction-v001.md` records the finding and exact correction (SHA-256 `C05CE8A1B3D723E5EB588175733CD4D181E4761DC7B9D283AF6458288ABC2FCE`). Closure review v002 passed after correction. The v003 static inventory remains the original 36-file snapshot; later correction and closure records are separately named and hash-checked.
- Closure review v001: GAP (P2), report `reviews/closure-review-v001.md`, SHA-256 `603F526BC8034F6F9E7BBB59ED85F7020E9D6A9D7E8237A92A4748C24241811C`.
- Closure review v002: PASS (ROUTINE), report `reviews/closure-review-v002.md`, SHA-256 `2C82CC6839F04004E4D82119EF263432D36A6DE4829A7B61F4FCAFF9BB4D40B1`. It verified the corrected log and note, unchanged C1/C2 trees, all 36 inventory entries, cleanup records, executable hash, and event/state continuity through sequence 82.
- Post-closure record commit C3: `7cc54f3bcf0f89208c813fb865164f7c0aa91054`; it preserves the correction, both closure reports, final log, and append-only closure evidence. This follow-up log update records C3; the corresponding terminal state is committed with this update.
- The default sandbox denied writes to `.git/index.lock`; the authorized Git write path is used for the required commits.
## Retention

No run file is authorized for deletion, movement, compression, or event-log compaction. `cleanup-manifest-v001.md` has `targets=[]`; `cleanup-receipt-v001.md` has `removed=[]`. All run records and S1–S3 evidence are retained.



