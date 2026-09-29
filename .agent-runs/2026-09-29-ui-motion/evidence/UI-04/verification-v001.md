# UI-04 Full Verification and Release Evidence v001

**Recorded:** 2026-09-29 13:28 UTC  
**Plan:** `plans/plan-v004.md`  
**Result:** PASS

## Repository verification

All final checks ran after the UI implementation was frozen. The full Playwright suite ran by itself with four workers after the default ten-worker run produced resource-contention timeouts during an earlier parallel attempt.

| Command | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm test` | 36 files, 482 tests passed |
| `npm run test:rust` | 77 tests passed: 66 library, 2 binary, 9 real-filesystem integration |
| `npm run test:e2e -- --workers=4` | 87 tests passed |
| `git diff --check` | Passed; Git printed existing CRLF-to-LF normalization notices |

The final focused UI suite also passed with 23 tests. Its dark-theme primary-button assertion computes WCAG relative luminance and requires at least 4.5:1. The measured contrast is 6.55:1 in dark mode; the independent reviewer measured 5.47:1 in light mode.

## Release executable

- Process precondition before build: no `mdreader` process was running.
- `npm run build:exe`: passed; Vite generated 644 modules and Tauri produced `src-tauri/target/release/mdreader.exe`.
- The build's copy step reported SHA-256 `b2ea2f24daf4c0d8b64d5a5d72c8f9523670c6b1c5ab4f6e4db562b8c4460a61`.
- The explicit `node scripts/copy-release-exe.mjs` rerun passed after the sandbox denied its initial child-process spawn with `EPERM`. It verified the embedded frontend before copying.
- An independent PowerShell `Get-FileHash -Algorithm SHA256` check reported the same hash for both release and root executables: `B2EA2F24DAF4C0D8B64D5A5D72C8F9523670C6B1C5AB4F6E4DB562B8C4460A61`.
- Root `mdreader.exe` size: 6,555,648 bytes (6.25 MiB).

## Startup and single-instance check

`scripts/verify-release.ps1` passed through Windows UI Automation:

```json
{
  "Executable": "D:\\桌面\\md阅读器\\mdreader.exe",
  "Sha256": "B2EA2F24DAF4C0D8B64D5A5D72C8F9523670C6B1C5AB4F6E4DB562B8C4460A61",
  "SizeMiB": 6.25,
  "LaunchToAccessibleControlMs": 2571,
  "ProcessId": 73000,
  "MainProcessWorkingSetMiB": 28.29,
  "ResponsiveAfter10Seconds": true,
  "InstancesAfterRepeatedLaunch": 1
}
```

The validated application process (PID 73000) remains open and responsive after the check.

## Commits and acceptance

- Product commit: `ecc9c66b0537c3eee07c5f7aa15b28189e6ff687` (`feat(ui): polish workspace surfaces and motion`). It contains the six UI/test files and root `mdreader.exe`.
- Independent final UI review: `reviews/ui-review-v004.md`, PASS, SHA-256 `B3306BD235E4D6487D111E3556629A1957E7F01E58CF845DC15AA627453908D9`; review commit `6ed06c68eb2451270ab9bb548a06db12aff921ab`.
- Earlier review feedback is retained in `ui-review-v002.md` and `ui-review-v003.md`; both findings were corrected and verified by v004.

## Screenshot evidence note

The final full E2E suite writes the same v004 screenshot paths as the focused capture. Its run replaced the earlier dark v004 image after the executor report had recorded that capture's hash. The post-suite copies are preserved as `UI-03/screenshots/*-v005.png`; their hashes are recorded in `UI-03/executor-report-v005.md` and should be used as the final on-disk screenshot evidence. The v004 executor and review reports remain unchanged as historical records.

## Non-blocking build output

The successful build emitted existing warnings about the macOS bundle identifier suffix, a dynamic import also referenced statically, and a JavaScript chunk above 500 kB. They did not prevent production assets, the executable, embedded-frontend verification, or startup acceptance from succeeding.
