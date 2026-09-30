# S1 verification v001

Base: 8d4104eff9dfda3cbe01898cbb7a9d489ebab9fe
Source tree: 14af379906ec6c1e05c6e67cd72f60a3e6350892
Diff: source-v002.patch; SHA256 4ce98b39829ef748ba9de992abb9a5ad13037a511ed65a35091810469dce0a00
Controller implemented under explicit inputs/override-v001.md. No native windows/dialogs/Computer Use were used.

Observed commands:
- npm run typecheck: exit 0 (final source; 01:32).
- npm run test -- src/search/workspaceSearch.test.ts src/components/WorkspaceSearch.test.tsx src/storage/searchBounds.test.ts src/App.search.test.tsx --maxWorkers=4: exit 0, 27 tests / 4 files (01:32, 11.31s).
- npm run test -- --maxWorkers=4: exit 0, 612 tests / 48 files (01:29, 97.16s). The final limit-message addition was also covered by the subsequent focused run above.
- cargo test --manifest-path src-tauri/Cargo.toml: exit 0, 68 library +2 binary +9 filesystem tests, total79. No Rust source changes followed that run.
- npm run test:e2e -- e2e/workspace-search.spec.ts --workers=2: exit0, 3 headless Edge tests (25.4s) after navigation consume/focus fix. Covers drafts, two hits samefile, UTF16/Chinese/emoji offsets, actual CodeMirror undo, unexpanded directory/text files, cross-panel existing-label reuse.

Development iterations (all corrected before this report): initial focus-trap selector returned unexpected jsdom order; changed traversal to DOM order. App mock editor onFocus reset older selection; made navigation a one-shot request applied after committed local selection. Test selectors used nonexistent status/panel attributes; aligned with actual DOM. TypeScript rejected testing-library exact option; removed it. Full parallel run hit default 1s find timeout; increased bounded asynchronous result wait to5s and used4workers to reduce resource pressure. No failure waived.

Root EXE remains prior release until S4; no native search UI runtime claim. Actual filesystem bounds/decoding and full Rust contracts were tested in background. Mermaid/export not implemented in this step.

