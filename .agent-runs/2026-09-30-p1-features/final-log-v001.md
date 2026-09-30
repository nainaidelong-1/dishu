# Canonical product and evidence log v001

Run: 2026-09-30-p1-features. Workspace: D:/桌面/md阅读器. Product acceptance PASS; this immutable log is created at consolidation, before consolidation/closure review. Final outcomes are recorded in reviews/consolidation-v001.md, reviews/closure-v001.md and subsequent immutable state snapshots/events; no premature workflow completion is claimed here.

## Goal and authorization

User authorized the recommended order: workspace full-text search, offline Mermaid, current-draft standalone HTML/Windows PDF. Every change needs tests and a Git commit. Keep root mdreader.exe, preserve caches/user drafts, avoid Computer Use and foreground test windows, no publishing/push. inputs/goal-v001.md is the scope; inputs/override-v001.md records the explicit permission for Controller planning/execution and reuse of independent existing agents after new-agent capacity failure.

## Decisions and corrective history

Plan v001 and v002 each had PLAN_GAP; v003 PASS at 8d4104eff9dfda3cbe01898cbb7a9d489ebab9fe:plans/plan-v003.md. Storage-level directory/read bounds and native-owned save/overwrite target authorization were added. S1 first review found a decoded-UTF8 limit incorrectly overriding raw-byte budget for GBK/UTF16; repaired S1 v002 review PASS. S2 first review found nonhex CSS escapes could evade resource preflight; repaired S2 v002 PASS. S3/S4 first reviews PASS. Correction budget used 4 of 8; dispatch/research bounding and passing reviews do not consume corrections.

Search: literal/case matching over all roots, latest open draft first, UTF-16 selection and existing-pane navigation without history replacement; cancellable and bounded. Mermaid: exact MIT @mermaid-js/tiny 12.0.0, lazy local script, strict fixed configuration, source resource/CSS normalization before live DOM rendering, sanitized/scoped SVG, preserved original fence editing/copy. Export: frozen current draft with sanitized HTML, completed chart SVG, offline KaTeX WOFF2 and bounded local images; native picker/explicit Yes owns destination, 120-second window/format-bound single-use grant, source/parent/file identity guards and temp/atomic writes. WebView2 PrintToPdf runs through with_webview with asynchronous completion/timeout tracking and per-window locking.

## Reviewed and committed source

| Step | Commit | Reviewed tree | Final patch / review / verification |
|---|---|---|---|
| S1 | 0045ea887dabbb025b314f4eb6b3fd8f6e4a54f2 | 11ad2d259d709dc7f5834d85a4b0f65dc909c433 | evidence/S1/source-v003.patch; reviews/S1-review-v002.md; evidence/S1/verification-v002.md |
| S2 | 06e51bd100969f6254ff48b575500ed482e5fec7 | 29aef40f2f145cabcaa839a8ce3f083f365db5dc | evidence/S2/source-v002.patch; reviews/S2-review-v002.md; evidence/S2/verification-v002.md |
| S3 | 5609f4b4f4fb17ffc3b76e868bfdbd8a78f26007 | 68057f5d0b9f8cec5363744b8700d4ccdbc96471 | evidence/S3/source-v001.patch; reviews/S3-review-v001.md; evidence/S3/verification-v001.md |
| S4 | 5dd9511b2a5bd1908868e08b26c6d499e826a9b8 | 5777b2115777894d2efd73ca2582fb7849292156 | evidence/S4/source-v001.patch; reviews/S4-review-v001.md; evidence/S4/verification-v001.md |

S4 patch excludes binary; reviewed tree contains it. Product acceptance reviews/acceptance-v001.md is PASS against all four steps and final product commit. Requirements v0.19/R-45–R-47 and spec v24/D47 now remove stale claims and delivered features from remaining route. Plan R48–R50 remain cross-cutting trace constraints, not new product IDs. Read-only documentation consultation is preserved in evidence/S4/docs-consult-v002.md.

## Full checks and release

All final commands exited 0, raw evidence under evidence/S4/: npm run verify (verify-v002.txt: typecheck, 52 files / 641 frontend including 15 docs; 81 lib + 2 bin + 9 real_fs = 92 Rust); npm run test:e2e -- --workers=2 (edge-v001.txt: 177 passed, 6.5m); npx playwright test --config playwright.release.config.ts --workers=2 (release-edge-v001.txt: final dist, 98 passed, 2.7m); pwsh -NoProfile -File scripts/test-native-verification.ps1 (native-script-v001.txt: 17 checks, no app launched/input); npm run build:exe (build-exe-v001.txt: custom-protocol/release 3m01s, copy/hash pass, CARGO_BUILD_JOBS=2); root --verify-embedded-frontend (embedded-v001.txt: exit 0 before GUI initialization). git diff --check passed. Node syntax checks for workflow validator and doc migration notes passed. Final code remained unchanged after complete browser/build checks; final docs/test assertions were included in verify-v002.

Root EXE: 7,336,960 bytes, SHA-256 d0af3b7053b17aea4c8ce7b90366f310e0324ed75c15fb5e51efed3277ef0bbb, equals release copy (exe-identity-v001.json). Headless Edge 154.0.4258.37; installed WebView2 directory includes 154.0.4258.48, not exercised live. Main JS 1,956.86 kB/gzip622.24, CSS127.85/gzip26.16, local lazy Tiny2,898.96, snapshot39.06/gzip12.02. Existing build warnings retained.

validate-run.mjs checks snapshot/event sequencing, budget, reviewed-to-committed trees/artifacts, EXE hash, and final review references. First pre-acceptance check could not spawn Git under sandbox (EPERM), retained as workflow-pre-acceptance-v001.json containing raw error text despite extension. Unchanged script passed authorized background run as workflow-pre-acceptance-v002.json (38 snapshots/events). Final complete-mode receipt follows closure. Early immutable event records lack wall-clock timestamps; retain their reliable sequence/revision rather than invent timestamps; later transitions carry timestamps.

## Model and independence audit

Independent product/acceptance Reviewer /root/p1_plan_review was separately dispatched gpt-6-luna/max; tool assignment acceptance and policy match are recorded. Runtime model/effort telemetry is UNAVAILABLE, never claimed verified. Controller role/model constraints were explicitly overridden due capacity; no Controller model claim. /root/final_docs is a reused historic read-only consultant and intended independent closure reviewer, with inherited model/effort/runtime unobservable; accepted only under explicit override. It did not implement product files. Consolidation is Controller-authored; review by /root/p1_plan_review, closure by different /root/final_docs. Each dispatch outcome and final report remains in state/events/reviews.

## Limits and preservation

No current native GUI, save/overwrite picker or live WebView2 COM printing callback was tested. Chromium PDF and COM compilation do not prove native PDF output. Directory picker confirmation, revised foreground menu full script, full AA/Win10/older WebView/cross-machine cold start/memory/performance remain open. Limits, unsupported Tiny types, system CJK font differences, PDF no-callback lock until normal close/reopen, OS revalidation-to-rename race and absence of cross-process locking are disclosed in docs/p1-features.md and spec section7. Unsaved drafts persist across views/tabs in the current process, not through crash/restart.

No user process was stopped, no GUI test started, no user documents modified, no cache cleaned. All plans, research, states/events, corrected attempts/reviews, raw successful/failed logs and source patch evidence retained. Cleanup manifest is empty: none is redundant for this audit. Cleanup receipt and separate closure review will confirm preservation. No push/PR/publication.

