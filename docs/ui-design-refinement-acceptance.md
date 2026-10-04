# UI design refinement · final acceptance

Date: 2026-10-04
Status: **S01–S04 verification passed with the native limits below.** This record keeps the focused S02 results below and adds the completed baseline, regression, screenshot, and embedded release evidence.

## Scope and identity

This change refines the existing CSS system. It changes no markup, event handler, file content, editor command, theme persistence, or reading width/font/zoom behavior. The implementation is based on approved source revision `f4e47cb12d076e7c7252a6e04dfed20f97ccb790`.

The fixed browser-memory fixture SHA-256 is `c7813204c3c9074a6765ea5e1ebec706da16d06930c98301bc23fc14a0a8b1e2`. Focused screenshots use a 1440×1000 CSS-pixel viewport at device scale factor 1. Headless Edge reported version `154.0.4258.53`; the S01 baseline images used `154.0.4258.48`.

## Token and selector map

| File and selector group | Change and rationale |
|---|---|
| `src/reading-studio.css` · `:root[data-theme="light"]` | Use `--nav-bg: #1d2a41`, `--nav-bg-end: #253550`, light navigation text/accent tokens, and a white `--bg-document`. This gives the light preset an ink navigation rail beside a white reading surface. |
| `src/reading-studio.css` · `:root[data-theme="dark"]` | Define graphite steps for `--bg-app`, `--bg-solid`, `--bg-panel`, `--bg-panel-header`, `--bg-toolbar`, `--bg-document`, and `--bg-subtle`; navigation uses a related, slightly raised graphite range. |
| `src/reading-studio.css` · `:root[data-theme="warm"]` | Keep paper surfaces and deepen `--fg-secondary`, `--fg-tertiary`, `--accent`, `--accent-hover`, `--accent-soft`, and `--accent-ring` so the warm labels and active-theme control clear the sampled text threshold. |
| `src/reading-studio.css` · `.tree-item.is-current`, `.outline-item[aria-current]` and their hover/active states | Increase selected-row contrast and use a 3px inset accent bar. Add hover and press surface changes. Set the file/outline focus outline inward inside the clipped tree/outline panes. |
| `src/reading-studio.css` · `.document-tab-wrap:has(.document-tab.is-active)` | Give the active tab a restrained accent-tinted surface and 2px bottom marker, keeping the connected tab layout. |
| `src/reading-studio.css` · `.quick-results button.is-active`, `.quick-file-location`, `.quick-search-row input:focus-visible` | Make the selected result distinct with a 2px inward accent outline and inset marker; keep selected filename/path readable; add a 2px keyboard-visible input outline. The input continues to own DOM focus while arrow keys update result `aria-current`. |
| `src/reading-studio.css` · hover motion selectors | Remove horizontal translation from file and outline rows. Pointer feedback remains in color/surface and does not shift row geometry. |
| `src/reading-library.css` · `.bookmark-jump:hover`, `:active`, and focus rules | Add bookmark hover/press backgrounds and an inward focus outline within `.bookmarks-scroll`; no row sizing or bookmark action changed. |

The style layer stays in the existing CSS import/cascade. White retains its neutral surface tokens; warm retains its paper surfaces. No dependency or product feature was added.

## Focused results

`e2e/ui-refinement-s02.spec.ts` runs one text-target test and one focus/geometry test for each of `light`, `dark`, `white`, and `warm`. Each text test samples 23 representative visible targets, including normal and selected file/outline rows, preview text, quick-open results, settings, and bookmark labels. Each focus/geometry test records 10 targets: eight existing controls/rows, the Quick Open input, and the selected Quick Open result.

| Theme | Text targets | Minimum text contrast | Target/state at minimum | Below 4.5:1 |
|---|---:|---:|---|---:|
| Light | 23 | 5.13:1 | selected settings theme text | 0 |
| Dark | 23 | 6.32:1 | selected settings theme text | 0 |
| White | 23 | 4.67:1 | sidebar workspace heading | 0 |
| Warm | 23 | 4.89:1 | sidebar workspace heading | 0 |

The S01 baseline had eight light-theme text readings below 4.5:1 (minimum 4.43:1) and two warm readings below 4.5:1 (4.44:1 and 4.48:1). The dark and white samples had none. The S02 run measured 92/92 sampled text states at or above 4.5:1, including selected Quick Open paths.

| Theme | Recorded focus/selection targets | Minimum outline contrast against either adjacent surface | Targets with clipping geometry |
|---|---:|---:|---:|
| Light | 10 | 5.13:1 | 0 |
| Dark | 10 | 6.15:1 | 0 |
| White | 10 | 4.22:1 | 0 |
| Warm | 10 | 3.73:1 | 0 |

The focus harness records the rendered outline color, width/style/offset, shadow, target and ring rectangles, active element, `:focus-visible`, `aria-current`, and the composited owner/outside surface colors and contrast. The nine keyboard-focused elements show a solid 2 CSS px outline, are `document.activeElement` and match `:focus-visible`; every sampled ring is at least 3:1 against both adjacent surfaces. All 10 target geometries per theme stay within the measured overflow bounds. The prior `nav.tree-pane` and `div.bookmarks-scroll` outward-overhang candidates are addressed with inward `-2px` outlines on file, outline, and bookmark rows.

Quick Open keeps the established focus model: the text input is active and `:focus-visible`; ArrowDown marks a result with `aria-current="true"`, while the result row itself is not `document.activeElement` or `:focus-visible`. Its new 2px outline and inset stripe are the selected-row state, not a claim that DOM focus moved to that button.

For tree-row interaction, the check observes a 246×32px row before/after hover and press. Hover and press change the background without changing those dimensions; row transform stays `none`. Under reduced motion, transition duration is `0s`, transform stays `none`, and the static feedback remains visible.

## Headless run and image evidence

Successful command (PowerShell environment set immediately before the command):

```powershell
$env:S02_BASE_REVISION = 'f4e47cb12d076e7c7252a6e04dfed20f97ccb790'
npm run test:e2e -- e2e/ui-refinement-s02.spec.ts --project=edge --workers=2 --reporter=list
```

Exit code **0**, **8 passed**, **15.3 seconds**, at most 2 workers. The standard sandbox attempt failed before test discovery with `spawn EPERM`; the successful command used the parent-authorized process escalation and stayed headless. Full stdout is retained at `output/playwright/s02/run-v004.log` (SHA-256 `3f3c67984f1f3d208dc4d5359b7b11e7907a0dfbed2fb8c7ef6a7a43e0601256`).

The four matched loaded-workspace screenshots are 1440×1000. Their SHA-256 values and machine-readable metadata are:

| Theme | Screenshot | SHA-256 |
|---|---|---|
| Light | [workspace-light.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-light.png) | `fd4f805f17f97758383f98c02554767e74939c04c838037fc19b461cf33b4cf3` |
| Dark | [workspace-dark.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-dark.png) | `29c82c4817959509861f67e89ff6f92eabfa7199363b14ee394bed59170ec915` |
| White | [workspace-white.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-white.png) | `5321b38c486213e6a94bbbb7a2a1a6b09bb3b8d989579bcdd9a3947d7686f299` |
| Warm | [workspace-warm.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-warm.png) | `a3f9c1f81e099fd9690f4694ffca6cb3d738c9bfeadaced69d109eb4a7c8e7dd` |

Metadata is under `output/playwright/s02/manifest/`. It records the base source revision, fixture hash, Edge version, viewport, image hash, and SHA-256 hashes of the two CSS files and the focused spec. M2 JSON lines in the runner log retain every individual computed text and focus observation.

The original 28 before screenshots remain present. Their filenames and SHA-256 hashes match [screenshot-index-v002.md](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshot-index-v002.md): 28 indexed, 28 present, 0 mismatches. S01 artifacts were read-only during S02.

## S02 focused-check limits

The focused S02 run covered its named targets and captured states. It was not, by itself, the full 28-case after matrix or full application regression suite; those S03 results are recorded below. The M2 sample does not certify complete WCAG AA, screen-reader behavior, other device scales, all viewport combinations, or native dialogs/runtime behavior.

## S01–S03 baseline, implementation, and regression evidence

### Source attribution and capture identity

- S01 baseline source revision: `f4e47cb12d076e7c7252a6e04dfed20f97ccb790`.
- S02 product implementation: `b5255f6f12087ff304f8b8116571a257a48bd753`. The token and selector map above describes the CSS changes in this commit.
- S03 test-evidence commit: `6b31cd79444984742f5bf9a457bbc55d59ab5007`; it updates four existing E2E expectations and adds the immutable S03 index/check reports. It does not change product CSS or runtime behavior.
- Fixed browser-memory fixture SHA-256: `c7813204c3c9074a6765ea5e1ebec706da16d06930c98301bc23fc14a0a8b1e2`.
- Baseline used headless Edge `154.0.4258.48`; S02/S03 after evidence used headless Edge `154.0.4258.53`. This one-patch browser difference is a pixel-comparison caveat.

### Before and after screenshots

S01 captured 28 named states at the approved baseline. S03 captured the same 28 cases, fixtures, and viewports after S02. The complete before index is [screenshot-index-v002.md](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshot-index-v002.md); the full after index lists each case, theme, viewport, state, source revision, fixture hash, and PNG SHA-256 in [screenshot-index-after-v001.md](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshot-index-after-v001.md). The 28 original before PNGs remain byte-identical: 28 unchanged, 0 missing, 0 changed, as recorded in [baseline-preservation-v001.md](../.agent-runs/2026-10-03-ui-design-refinement/evidence/baseline-preservation-v001.md).

The four loaded-workspace after images are direct links for quick inspection:

| Theme | Screenshot | SHA-256 |
|---|---|---|
| Light | [workspace-light.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-light.png) | `fd4f805f17f97758383f98c02554767e74939c04c838037fc19b461cf33b4cf3` |
| Dark | [workspace-dark.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-dark.png) | `29c82c4817959509861f67e89ff6f92eabfa7199363b14ee394bed59170ec915` |
| White | [workspace-white.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-white.png) | `5321b38c486213e6a94bbbb7a2a1a6b09bb3b8d989579bcdd9a3947d7686f299` |
| Warm | [workspace-warm.png](../.agent-runs/2026-10-03-ui-design-refinement/evidence/screenshots/after/workspace-warm.png) | `a3f9c1f81e099fd9690f4694ffca6cb3d738c9bfeadaced69d109eb4a7c8e7dd` |

All 28 before/after comparisons were visually reviewed in seven matched matrix sheets; the four-theme focus evidence and the 480×850 split comparison were also reviewed at native scale. The light ink rail, dark graphite steps, and distinct white/warm surfaces read as intended, with no new clipping or layout issue found. At 480×850, leftmost brand/header text is partially cropped in both before and after captures; this is recorded as an inherited narrow-viewport limitation. The after manifests report zero console errors and no root/body horizontal scroll beyond the viewport.

### Full regression and M2 results

The S03 check record contains exact sequential commands, exits, counts, durations, and retained logs: [s03-checks-v001.md](../.agent-runs/2026-10-03-ui-design-refinement/evidence/s03-checks-v001.md). Results were:

| Check | Result |
|---|---|
| `npm run typecheck` | Passed, exit 0. |
| `npm run test -- --maxWorkers=4` | 66 files and 832 tests passed. |
| `cargo test --manifest-path src-tauri/Cargo.toml --jobs 2 -- --test-threads=2` | 106 passed, 0 failed; build/test concurrency was capped at 2. |
| Corrected `npm run test:e2e -- --workers=2` | 208 passed. Four stale E2E assertions/one archive locator were aligned with the approved S02 UI and current accessible name; no product source change was needed. |
| `npm run build` | Passed; Vite retained its reported dynamic-import and large-chunk warnings. |
| `pwsh -NoProfile -File scripts/test-native-verification.ps1` | 17 helper/syntax checks passed; `ApplicationLaunched=false`, `DesktopInputSent=false`. |
| Headless Edge M1 after matrix | 28/28 cases passed at the matched states/viewports. |
| Headless Edge focus M2 supplement | Four theme probes passed. |

For the after M2 sample, all 92 text target/state readings meet 4.5:1; per-theme minima are light 5.13:1, dark 6.32:1, white 4.67:1, and warm 4.89:1. The focus run records 10 targets per theme. Nine are actual focused, `:focus-visible` controls; the quick-open result is selected with `aria-current="true"`, but the input remains the active element. That row's 2px outline and 3px inset marker are selected-state styling, not DOM focus. The minimum measured focus-ring contrast is light 5.13:1, dark 6.15:1, white 4.22:1, and warm 3.73:1; all measured rings exceed 3:1 and the tested file/outline/bookmark rings stay inside clipping bounds. Per-target color and geometry measurements are in the S03 focus manifests linked from the check record.

## Runtime and native verification boundary

S01–S03 browser runs use the browser-memory fixture and installed Edge in headless mode. They do not open or modify user files. The 17-check native verification script exercises syntax and helper cleanup logic with mocked UI Automation objects; it sends no desktop input and launches no application. S04's embedded-resource verification is a command-line self-check of the release executable, not a real window, dialog, or WebView interaction. Real native dialogs, registry interaction, default-app launch behavior, WebView2 PDF printing, screen-reader behavior, and a complete WCAG AA audit remain unverified here.

## S04 embedded release build

The documentation consistency test passed after the README and this record were updated:

| Command | Result |
|---|---|
| `npm run test -- src/docs.test.ts --maxWorkers=2 --reporter=dot` | Exit 0; 1 file and 27 tests passed; Vitest duration 2.01 s (3.137 s recorded command duration). |

The first sandbox attempt stopped during Vite config loading with `spawn EPERM`; the same headless docs test was retried with process spawning enabled. Its output is retained at [s04-doc-test-v001.log](../.agent-runs/2026-10-03-ui-design-refinement/evidence/s04-doc-test-v001.log).

The approved build ran from Git HEAD `6b31cd79444984742f5bf9a457bbc55d59ab5007`, with the product CSS/runtime still attributed to S02 commit `b5255f6f12087ff304f8b8116571a257a48bd753`. Rust build and test concurrency were capped at two:

```powershell
$env:CARGO_BUILD_JOBS = '2'
$env:RUST_TEST_THREADS = '2'
npm run build:exe
```

The command exited 0 in 151.626 s. Tauri completed the release build in 2m16s; the frontend sub-build completed. The build emitted one Rust linker-message warning and the frontend chunk/dynamic-import warnings already recorded in the S03 build output. The post-build helper ran `src-tauri/target/release/mdreader.exe --verify-embedded-frontend` with a hidden window and five-second timeout; it returned exit 0, then the helper copied the binary to the repository root and verified matching SHA-256 values.

| Executable | Bytes | SHA-256 |
|---|---:|---|
| [`mdreader.exe`](../mdreader.exe) | 7,484,928 | `3a0e47495b553f1d51ea60d9ca76979d113926385018e6a83d481f520c82771d` |
| [`src-tauri/target/release/mdreader.exe`](../src-tauri/target/release/mdreader.exe) | 7,484,928 | `3a0e47495b553f1d51ea60d9ca76979d113926385018e6a83d481f520c82771d` |

The exact build output and exit/duration record are retained at [s04-build-v001.log](../.agent-runs/2026-10-03-ui-design-refinement/evidence/s04-build-v001.log). The final Git commit records the updated README, this acceptance record, and the refreshed root executable. The CLI self-check only confirms embedded frontend resources; no real app window, native dialog, registry action, or WebView interaction was launched or verified.
