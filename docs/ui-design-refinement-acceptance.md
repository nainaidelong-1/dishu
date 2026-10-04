# UI design refinement · S02 focused acceptance

Date: 2026-10-04
Status: **S02 focused checks passed**; full after-image matrix and broad regression run belong to S03.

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

## Limits

This is a focused S02 check, not the full S03 28-case after matrix or full application regression suite. The comparison uses a later installed Edge patch (`154.0.4258.53`) than the S01 baseline (`154.0.4258.48`). The M2 sample covers only the listed targets and captured states; it does not certify complete WCAG AA, screen-reader behavior, other device scales, all viewport combinations, or native dialogs/runtime behavior. S03 must review all matched after cases and run the remaining approved verification.
