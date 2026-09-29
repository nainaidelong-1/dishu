# Plan Review v001 — visible workspace UI refresh

## Verdict

- Verdict: `PLAN_GAP`
- Severity: `SERIOUS_PLANNING_OR_ROUTE_ERROR`
- Model action: `KEEP_CURRENT`
- Implementation gate: do not begin source implementation until the plan gaps below are corrected and the plan passes review.

## Inputs reviewed

- Goal: `.agent-runs/2026-09-29-visible-ui-refresh/inputs/goal-v001.md` (`v001`).
- Prior-art report: `.agent-runs/2026-09-29-visible-ui-refresh/research/prior-art-v001.md` (`v001`, SHA-256 `E59372F5257627B66B4F39BDD226F9EECEF206D39A9A0A4DF9407F8851D8BD94`).
- Plan: `.agent-runs/2026-09-29-visible-ui-refresh/plans/plan-v001.md` (`v001`, SHA-256 `02A39C0D0C9079693FDC5D07DCC25BFD18AF171202236838F106AF9B8828CE33`).
- State ledger: `state-v0016.json`, revision 16, and `events.jsonl` through sequence 18. The current Reviewer dispatch acceptance is recorded as requested and assigned `gpt-6-luna/max`, policy match `MATCH`; runtime telemetry is unavailable.
- Repository checks used for plan feasibility: `AGENTS.md`, `package.json`, `playwright.config.ts`, `scripts/copy-release-exe.mjs`, and the existing E2E specs. These were read only.

The plan and prior-art report identify themselves as Controller-authored fallback artifacts after five accepted Planner calls across three agents yielded no artifacts. This review does not attribute either artifact to a Planner.

## Requirement coverage

- **R1 — visible whole-app change:** Covered by S1 paired baseline evidence and S2’s requirement to redesign at least four named workspace regions. The criteria ask for direct comparison at normal screenshot scale.
- **R2 — preserve reading, editing, tabs, and split workflows:** Covered by S2’s interaction criteria and S3’s existing regression suites.
- **R3 — prove visual change and check regressions:** Covered by the paired screenshot plan and S3 verification commands.
- **R4 — update tests, commit changes, pass checks:** Tests and product commits are planned, but S4 does not assign a commit to the final run records; see Finding F2.
- **R5 — no Computer Use:** Covered. `playwright.config.ts` configures the local Edge channel (`msedge`) for browser tests. The plan calls for Playwright, not the Computer Use plugin.

## Findings

### F1 — S4 cleanup exceeds the stated authorization

**Requirement/criterion:** Goal v001, “Authorization and constraints”; Plan S4 scope and acceptance.

The goal authorizes UI implementation, related tests, validation, screenshots, and a Git commit. It does not authorize deleting files. S4 proposes a cleanup manifest, then permits independent reviewers to approve cleanup of redundant scratch logs and verify a cleanup receipt. That gives reviewers authority to trigger deletion that the goal did not grant.

**Impact:** Scratch or run evidence could be removed without the user authorizing the specific files.

**Needed correction:** Remove cleanup execution from S4, or limit S4 to preparing and reviewing a manifest. If cleanup remains useful, require the user to authorize the exact reviewed manifest before any deletion; then record the cleanup receipt and its commit. Reviewer approval alone does not supply that authorization.

### F2 — S4 does not commit its retained records under AGENTS.md

**Requirement/criterion:** Repository `AGENTS.md`; Plan S3 and S4 scope.

S3 explicitly commits implementation, tests, and the executable. S4 creates a canonical log, manifest, receipt, review records, and updates workflow evidence/state, but does not specify a corresponding Git commit for those retained changes. The repository instruction requires a corresponding commit for each completed change.

**Impact:** The workflow can reach closure while leaving newly created records uncommitted.

**Needed correction:** Add an explicit commit step for the retained final log, review records, manifest/receipt when authorized, and relevant state/event updates. Identify the commit ID in the final log. Do not commit a deletion operation unless the user has authorized that cleanup.

### F3 — S4 omits the pending final acceptance review

**Requirement/criterion:** `state-v0016.json`, `final_reviews.acceptance.status = PENDING`; Plan S4 acceptance.

The plan requires independent consolidation and closure reviews, but does not schedule a final acceptance review of the product evidence. The state ledger separately tracks acceptance, consolidation, and closure reviews.

**Impact:** Consolidation and closure could be marked complete while the required acceptance review remains pending.

**Needed correction:** Add an independent acceptance review of the R1–R5 evidence and verification results before consolidation, and record its review reference and status in the state ledger.

### F4 — Make the EXE process check precede the command that copies it

**Requirement/criterion:** Plan S3 process-safety procedure.

`package.json` maps `npm run build:exe` to a Tauri build followed by `scripts/copy-release-exe.mjs`. That script copies the release executable to the repository-root `mdreader.exe`. The plan says to inspect for a running process before copying, but should make clear that the check occurs **before invoking `npm run build:exe`**, since the copy is part of that command.

**Impact:** An implementer following the listed command sequence could invoke the copy before making the required process check.

**Needed correction:** Put the process check before `npm run build:exe`. If the root EXE is open, leave the root target untouched, preserve the completed release build, and request that the user close the app normally before copying. Never terminate the user's process.

## Plan elements that pass review

- S1 and S2 have explicit ordering and dependency; S2 depends on S1, S3 on S2, and S4 on S1–S3.
- S1 specifies a 1440×900 light-theme Edge baseline and evidence note; S2 specifies a same-content, same-viewport comparison, after screenshot, and a four-region visibility criterion.
- S2 names the main workspace surfaces and preserves the selected theme, focus indicators, responsive split panes, and reduced-motion behavior.
- S3 names `npm run verify`, `npm run test:e2e -- --workers=1`, `npm run build`, and `npm run build:exe`, plus logs, hashes, and commit IDs.
- The prior-art report links both sources and license files, states that no code was copied or dependencies introduced, and records its access date. Its revision refs are mutable `master`/`main` branches because the GitHub commit API was unavailable; that limitation is disclosed. The cited principles are appropriately scoped as design references rather than dependencies.
- The goal authorizes local UI work and commits, but not release publication or deployment. The plan does not propose publishing or deploying.

## Model decision

`KEEP_CURRENT`.

The five Planner assignments were accepted with requested and assigned `gpt-6-luna/max`, matching the resolved policy. Their outcomes were interruptions without artifacts; actual runtime model and effort telemetry are unavailable. This is not evidence of a policy violation or a runtime-model mismatch. The current Reviewer assignment is likewise recorded as accepted and policy-matched, with runtime telemetry unavailable.

If another Planner dispatch is required to revise the plan, use:

- Role: `Planner`
- Requested model: `gpt-6-luna`
- Requested reasoning effort: `max`
- Required accepted assignment: `gpt-6-luna/max` (`MATCH`)
- Runtime model/effort telemetry: `UNAVAILABLE`

Do not infer runtime settings from assignment acceptance. Do not upgrade based on these interrupted attempts; they do not establish a model failure.

## Review disposition

Return the plan to correction for F1–F4. Keep source implementation gated until a corrected plan receives `PASS`.
