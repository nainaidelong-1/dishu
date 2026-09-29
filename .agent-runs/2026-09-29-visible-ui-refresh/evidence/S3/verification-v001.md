# S3 verification — v001

Date: 2026-09-30 (Asia/Shanghai)
Base HEAD before S3: `0b199935141bf4ad5290e48749b3a6ee10ca2769`
Plan: `.agent-runs/2026-09-29-visible-ui-refresh/plans/plan-v004.md`

## Full checks

The first attempt for each full check used the default Windows sandbox and stopped before completing because a child process launch returned `spawn EPERM`. Those attempts are retained in the `*-default.log` / `npm-verify.log` files. Each exact command was then rerun through the reviewed process-launch path; these retries completed successfully. `spawn EPERM` was treated as a launch restriction, not as a test failure.

| Exact command | Successful run (Asia/Shanghai) | Exit | Result |
| --- | --- | ---: | --- |
| `npm run verify` | 2026-09-30 00:58:58–00:59:41 | 0 | TypeScript check passed; Vitest: 36 files, 492 tests passed; Rust: 66 library + 2 main + 9 real-FS tests passed; 0 failures. |
| `npm run test:e2e -- --workers=1` | 2026-09-30 01:00:03–01:03:13 | 0 | 89 passed, 0 failed, one worker. |
| `npm run build` | 2026-09-30 01:03:41–01:03:47 | 0 | TypeScript and Vite production build passed (644 modules). Vite emitted nonfatal dynamic-import and large-chunk warnings. |

## Root executable refresh

Immediately before `npm run build:exe`, `Get-Process -Name mdreader -ErrorAction SilentlyContinue` returned no process at 2026-09-30 01:04:27. The executable command exited 0 at 01:07:04. No process was terminated.

| Root `mdreader.exe` | Before | After |
| --- | --- | --- |
| Timestamp (UTC) | 2026-09-29 14:49:11.8193007Z | 2026-09-29 17:07:03.1633134Z |
| Size | 6,558,208 bytes | 6,559,232 bytes |
| SHA-256 | `54053567E6D1C14075CA6B793AD7395ED13089B6C1EB58C3A04A1F14A5E72067` | `8232BD19049DA403FC71DCFB5DE7C028D275F59107FDE73C815C4BCDBEF1C828` |
| Refreshed | — | yes |

The release build reported one Rust linker warning, and Tauri reported that the bundle identifier ends with `.app`; neither prevented the runnable executable from being built and copied.

## Logs

All raw command logs are retained beside this record:

- `npm-verify.log` — initial sandbox attempt (`spawn EPERM`); `npm-verify-retry.log` — successful retry.
- `npm-e2e-default.log` — initial sandbox attempt (`spawn EPERM`); `npm-e2e-retry.log` — successful retry with all 89 test results.
- `npm-build-default.log` — initial sandbox attempt (`spawn EPERM`); `npm-build-retry.log` — successful retry.
- `npm-build-exe.log` — process check, executable build/copy, exit code, and before/after metadata.

No product source or test files were changed during S3. The root executable and this S3 evidence bundle are committed together.
