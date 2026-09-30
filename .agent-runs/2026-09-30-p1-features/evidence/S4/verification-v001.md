# S4 verification v001

Base: 5609f4b4f4fb17ffc3b76e868bfdbd8a78f26007. Frozen staged tree: 5777b2115777894d2efd73ca2582fb7849292156. Text patch source-v001.patch SHA-256: 2314c6131c542c4e548770d08cf6eca9a5eae3953ae38c5c1f5fe8acf869dcd6. Patch intentionally excludes mdreader.exe; staged tree contains it and exe-identity-v001.json records its exact identity.

All commands exited 0:

- npm run verify, final docs/test assertions included: verify-v002.txt, 52 files / 641 frontend tests including 15 docs; 81 lib + 2 bin + 9 real_fs = 92 Rust tests; typecheck passed. First run verify-v001.txt also passed; final run follows doc consultation corrections and completed release record.
- npm run test:e2e -- --workers=2: edge-v001.txt, 177 passed (6.5m), headless Edge.
- npx playwright test --config playwright.release.config.ts --workers=2: release-edge-v001.txt, 98 passed (2.7m), final built dist.
- pwsh -NoProfile -File scripts/test-native-verification.ps1: native-script-v001.txt, 17 passed; ApplicationLaunched=false, DesktopInputSent=false.
- npm run build:exe: build-exe-v001.txt, custom-protocol, release build 3m01s, copy/check pass. CARGO_BUILD_JOBS=2; no running mdreader was found before build, no user process stopped.
- Root EXE --verify-embedded-frontend through spawnSync windowsHide=true: embedded-v001.txt, exit 0, no GUI.
- git diff --check: exit 0 before freezing.

Root and release EXE both 7,336,960 bytes, SHA-256 d0af3b7053b17aea4c8ce7b90366f310e0324ed75c15fb5e51efed3277ef0bbb. Frontend main JS 1,956.86 kB (gzip 622.24), CSS 127.85 kB (gzip 26.16); Tiny lazy asset 2,898.96 kB; snapshot 39.06 kB (gzip 12.02). Existing large-chunk and WebView import build warnings retained. Edge 154.0.4258.37; installed WebView2 directory includes 154.0.4258.48, not live exercised.

Docs advance requirements v0.19 / spec v24 / D47 and R-45–R-47. Correct current false storage/quick-open/anchors/history/path/performance claims; preserve historical decisions and still-true gaps. Browser exports actual latest-draft standalone HTML with Chinese/math/fonts/local PNG/Mermaid, no outbound requests, print-only CSS and headless Chromium PDF. Rust uses real temporary directories, tests grant and image/path/identity/atomic/PDF tracker boundaries. No live save/overwrite picker or WebView2 callback, no native GUI startup/foreground script, no AA/Win10/cross-machine performance certification. No cache cleanup. Full details docs/p1-release.md and docs/p1-features.md.

