# S03 checks report v001

Run date: 2026-10-04. Product source was the approved S02 commit `b5255f6f12087ff304f8b8116571a257a48bd753` (baseline `f4e47cb12d076e7c7252a6e04dfed20f97ccb790`). S03 changed only existing E2E expectations in four spec files; it did not change product CSS. All listed runs were completed before this report-only finalization. Logs are retained under `output/playwright/s03/`.

## Sequential checks

| Order | Command / invocation | Result | Log |
|---:|---|---|---|
| 1 | `npm run typecheck` | exit 0; 3.908 s | `01-typecheck.log` |
| 2 | `npm run test -- --maxWorkers=4` | First sandbox attempt exit 1 (`spawn EPERM`, 1.221 s); retry exit 0, 66 files / 832 tests passed, 48.687 s | `02-vitest.log`; `02-vitest-escalated.log` |
| 3 | `cargo test --manifest-path src-tauri/Cargo.toml` (`CARGO_BUILD_JOBS=2`, `RUST_TEST_THREADS=2`) | exit 0; 106 passed, 0 failed; 35.187 s | `03-cargo.log` |
| 4a | `npm run test:e2e -- --workers=2` | First sandbox attempt exit 1 (`spawn EPERM`, 1.077 s); escalated full run exit 1, 199 passed / 9 failed, 262.759 s (4.4 min) | `04-e2e.log`; `04-e2e-escalated.log` |
| 4b | `npm run test:e2e -- e2e/document-archive.spec.ts e2e/expressive-ui.spec.ts e2e/ui-layout.spec.ts e2e/workbench-ui.spec.ts --workers=1` | exit 1; 42 passed / 1 failed, 1.4 min; then isolated dark UI-layout case exit 0, 1 passed, 5.5 s | `04b-e2e-focused-recheck.log`; `04c-e2e-dark-selected-focused-recheck.log` |
| 4c | `npm run test:e2e -- --workers=2` (after correcting four existing spec files) | exit 0; 208 passed, 3.9 min | `04d-e2e-corrected-full.log` |
| 5 | `npm run build` | Initial sandbox attempt failed with `spawn EPERM`; retry exit 0; Vite reports built in 1.30 s (total process duration not recorded). Existing dynamic-import and large-chunk warnings remain in the log. | `05-build.log`; `05-build-escalated.log`; `05-build-escalated.exit` |
| 6 | Read-only PowerShell/native-helper verification (the retained result log does not include the exact shell invocation) | 17 checks passed; `ApplicationLaunched=false`; `DesktopInputSent=false`; mocked UI Automation helpers only | `06-native-verification.log` |
| 7 | `npm run test:e2e -- --config .agent-runs/2026-10-03-ui-design-refinement/evidence/harness/s03-m1-playwright-v001.config.ts --project=edge --workers=2` | exit 0; 28/28 after screenshots passed, 38.8 s | `07-m1-capture.log`; case manifests in `output/playwright/s03/manifest-v001/` |
| 8 | `npm run test:e2e -- --config .agent-runs/2026-10-03-ui-design-refinement/evidence/harness/s03-focus-m2-v001.config.ts --project=edge --workers=2` | exit 0; 4/4 theme cases passed, 11.2 s | `08-focus-m2-after.log`; `output/playwright/s03/focus-m2-v001/manifest/` |

Initial E2E failures came from existing assertions that no longer matched the approved UI: the current “Save as Source” accessible name, active-tab tint/inset marker, stepped graphite colors, and zero horizontal row travel, plus one stale archive locator/timeout. The four targeted spec corrections aligned those expectations with the current UI contract; isolated reruns passed, then the full corrected suite passed 208/208. No product CSS was changed for the rerun.

## Four-theme M2 summary

The after workspace manifests contain 23 applicable text samples per theme (92 total). The separate focus run contains 10 targets per theme: 9 applicable, visibly focused targets per theme (36 total), with 15 measured ring/surface contrast observations per theme (60 total). Text minima are compared with 4.5:1; focus-indicator minima with 3:1.

| Theme | Text samples | Minimum text contrast | Applicable focus targets | Focus contrast observations | Minimum focus contrast |
|---|---:|---:|---:|---:|---:|
| dark | 23 | 6.32:1 | 9/10 | 15 | 6.15:1 |
| light | 23 | 5.13:1 | 9/10 | 15 | 5.13:1 |
| warm | 23 | 4.89:1 | 9/10 | 15 | 3.73:1 |
| white | 23 | 4.67:1 | 9/10 | 15 | 4.22:1 |
| **Total / overall minimum** | **92** | **4.67:1** | **36/40** | **60** | **3.73:1** |

All applicable after text samples meet 4.5:1 and all measured focus rings meet 3:1. The selected quick-open row fill is separately measured as a selection cue, not a focus ring.

## Screenshots, preservation, revisions, and limits

- After matrix: 28/28 screenshots; hashes, source revision, fixture hash, state, and viewport are listed in [screenshot-index-after-v001.md](screenshot-index-after-v001.md).
- Baseline preservation check: 28 unchanged, 0 missing, 0 changed; see [baseline-preservation-v001.md](baseline-preservation-v001.md).
- Captured/tested UI source revision: `b5255f6f12087ff304f8b8116571a257a48bd753`; original baseline source: `f4e47cb12d076e7c7252a6e04dfed20f97ccb790`. The finalization commit contains the four E2E spec corrections and these two reports; its hash is recorded in the delivery summary.
- Native result is mocked helper/syntax coverage only; it did not launch the application or send desktop input. S03 does not rebuild or validate the release EXE/package, which is a later step. The independent final Reviewer review remains pending.
- Baseline and after captures differ by Edge patch version (`154.0.4258.48` vs `154.0.4258.53`); see the screenshot index caveat.
