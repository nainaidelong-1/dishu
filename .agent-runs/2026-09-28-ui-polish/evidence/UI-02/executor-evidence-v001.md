# UI-02 Executor Evidence v001

**Step:** UI-02 — group app, tree, and document-panel controls.  
**Baseline:** `cfed5344460e666cf96465c4449499abd7823bb6`  
**Working-tree source revision:** captured in `ui02.diff-v001.patch` (SHA-256 `3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9`).

## Changed files

- `src/App.tsx`
- `src/App.css`
- `src/App.test.tsx`

## Implementation summary

- Added a persistent, accessible `视图` menu with checked state, arrow-key navigation, Escape/outside-click closing, and the existing F8 focus-mode shortcut.
- Moved the Markdown-only checkbox into the file-tree toolbar.
- Moved split creation and orientation/close controls into document-panel action groups outside the tablists and drag surfaces; removed the duplicate global split-close control.
- Added component coverage for menu keyboard/state behavior, sidebar recovery after both views are hidden, action placement, and dirty secondary-panel close/discard/cancel behavior.
- No dependency or unrelated file changes.

## Verification

- `npm test -- src/App.test.tsx` — **14 passed**. A normal sandboxed run hit Windows `spawn EPERM` before Vitest loaded; the authorized retry with escalation completed successfully. One initial test-only failure (missing test setup for an open workspace) was corrected before the passing run.
- `git diff --check` — **passed**.
- UI-02 did not run E2E, full validation, executable build, or commit; those remain in later approved plan steps.

## Review handoff

Review the exact source diff against UI-02 criteria and this evidence. Runtime model telemetry is unavailable; the accepted assignment policy was `gpt-6-luna/max`.
