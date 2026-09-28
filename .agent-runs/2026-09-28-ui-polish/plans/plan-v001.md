# UI polish implementation plan v001

**Status:** PLAN_READY  
**Objective:** Make mdreader's top-level navigation easier to scan by placing controls with the workspace, document, or app surface they affect. Keep current behavior and expose a compact persistent view menu so hidden sidebars remain recoverable.

## Scope and evidence

Current evidence in the repository: [src/App.tsx](D:/桌面/md阅读器/src/App.tsx) renders workspace opening, Quick Open, split/layout commands, tree and outline toggles, focus mode, settings, and the Markdown filter in or adjacent to one global header. [src/App.css](D:/桌面/md阅读器/src/App.css) permits `.app-header` to wrap. The selected design recommendation is grounded in [research/prior-art-v001.md](D:/桌面/md阅读器/.agent-runs/2026-09-28-ui-polish/research/prior-art-v001.md): Code - OSS scopes actions and uses overflow; MarkText separates tree/document surfaces; Zettlr uses semantic theme tokens.

**Included:** Reposition existing controls and style their new surfaces; add or reuse a compact accessible `视图` menu for the tree, outline, and focus toggles; place the Markdown-only filter with the tree; place split/layout actions with document tabs/panels. Preserve existing state, action handlers, disabled states, shortcuts, and current visual theme.

**Excluded:** New product capabilities, settings/schema or persistence changes, new dependencies, redesigning Markdown typography, changing tab drag/split semantics, and copying external code/assets.

## Ordered steps and requirement trace

| Step ID | Depends on | Work and expected artifacts | Acceptance criteria and evidence |
|---|---|---|---|
| **UI-01** | — | Inspect current top-bar and pane tests; record the controls/handlers and shortcuts being relocated. | Every current header action has an identified destination and expected state behavior; baseline is `cfed534`, initial tree was clean apart from the run coordinator files. Evidence: source/test inventory in run notes. |
| **UI-02** | UI-01 | Implement grouped app-level and contextual controls in `src/App.tsx`/`src/App.css`; add/update unit/component tests in the nearest existing test files. | Global header contains app-level actions plus a persistent view-menu entry; tree filtering is with the tree; split/layout actions are with document tabs/panels. Existing behavior and accessible labels/states are preserved. No new dependency. |
| **UI-03** | UI-02 | Add/update E2E coverage for the moved controls and layout at desktop and compact widths. | At 1024px viewport width with a workspace open, app header stays a single row (measured height ≤56 CSS px); at 800px, required app-level actions remain visible/reachable without horizontal overflow. Each moved command still invokes its previous effect; view toggle menu opens and closes by Escape/outside click and exposes state through accessible attributes. Capture browser-mode screenshots at both widths in the run evidence directory. |
| **UI-04** | UI-02, UI-03 | Run project validation, rebuild root executable, inspect resulting diff and binary. | `npm run typecheck`, full `npm test`, `npm run test:rust`, and `npm run test:e2e` pass; `npm run build:exe` succeeds and refreshes root `mdreader.exe`; `git diff --check` passes; record executable SHA-256. If a required check fails, fix or report exact blocker and do not claim completion. |
| **UI-05** | UI-04 | Commit implementation, tests, and root executable as one focused Git commit; consolidate evidence/logs and report final artifact references. | Commit exists after validation; `git status --short` is clean except run coordinator state intentionally managed by the orchestrator; final report lists changed files, validations, executable checksum, and commit hash. |

### Requirement-to-step trace

- Research and evidence-backed visual decision → research report; UI-01 and UI-02.
- Improve scanability without product-scope expansion → UI-02.
- Preserve action behavior and test it → UI-01 through UI-04.
- Produce the distributable executable at repository root → UI-04.
- Commit each completed code change and deliver auditable evidence → UI-05.

## Design recommendation

Use control placement by scope:

- App-level header: app mark, Quick Open, workspace open/add, Settings, and a persistent `视图` entry for tree/outline/focus. Keeping this entry visible is necessary because the sidebar can be hidden entirely.
- File-tree surface: `只看 .md` filter, adjacent to tree sorting/filtering controls.
- Document-tab/panel surface: create split and orientation controls beside the relevant document tabs; keep the existing secondary-panel close control with that panel.
- Use existing CSS variables for spacing, colors, hover, focus, light/dark states. Avoid adding decorative icons/assets as part of this pass.

The exact component boundary should be chosen after UI-01 confirms the current handlers and test seams. Avoid recreating state or duplicating action logic just to relocate a button.

## Risks, assumptions, and permissions

- **Risk:** The app body hides the sidebar when both tree and outline are off. The persistent view entry in the app header must remain able to restore them.
- **Risk:** Moving split controls into a tab row must not introduce duplicate controls in both panels or break the existing drag/drop tab hit areas; leave adequate spacing and test the panel buttons alongside the tab-drag E2E suite.
- **Risk:** Browser-mode E2E validates frontend layout and behavior but not every native Tauri window-manager interaction; the change is limited to frontend controls.
- **Assumption:** Existing handlers and settings state are the source of truth; this pass changes presentation only.
- **Permissions:** Read-only GitHub research and local repo changes, tests, executable build, and local Git commit are explicitly authorized by the captured goal. No publishing or external messaging is in scope. No unresolved user decision is required.

## Validation and commit boundaries

Tests must be updated before verification. Run, in order after edits:

1. Focused component/unit tests for relocated actions.
2. `npm run typecheck` and full `npm test`.
3. `npm run test:rust` (even though Rust sources are not expected to change, required by repository instructions).
4. `npm run test:e2e`, including the existing `e2e/document-tabs.spec.ts` suite and new desktop/compact-width assertions.
5. `git diff --check`, `npm run build:exe`, confirm root `mdreader.exe` timestamp/size and SHA-256.
6. Commit code, tests, and executable together after all prior checks pass; collect the commit hash and final evidence paths.

## Final consolidation

After implementation/review/test/build deliverables finish, the coordinator must consolidate any agent reports and validation/build logs into the run's evidence and final state/event record, remove duplicate or stale claims, and provide one final summary keyed to UI-01…UI-05. Do not alter this immutable plan; publish revised decisions as the next plan version if scope changes.
