# UI-01 Source/Test Inventory v001

**Baseline:** `cfed5344460e666cf96465c4449499abd7823bb6` (`git rev-parse HEAD` matches plan baseline). **Plan:** `plans/plan-v001.md`, approved. Read-only inspection; no implementation/test edits and no tests/build run. At inventory time, `git status --short` showed only untracked `.agent-runs/` coordinator material.

## Header action map

| Current action / source | Handler and state behavior | UI-02 destination | Current test seam / gap |
|---|---|---|---|
| Quick Open, `src/App.tsx:218,538-543,1339-1340,1605-1606` | Button sets `quickOpen`; Ctrl/Cmd+P does the same; selection closes dialog then `openDocument`. | App-level header; keep Ctrl/Cmd+P. | `e2e/p0-completion.spec.ts:9-14` tests shortcut/dialog/select. No direct button-trigger test in `App.test.tsx`. |
| Create split, `App.tsx:1341-1350` | `splitDocumentLayout`; disabled if already split or primary has no tabs. | Document tab/panel controls. | `App.test.tsx:186-203`; `e2e/document-tabs.spec.ts:99-145` includes split and drag-to-panel behavior. |
| Toggle outer split direction, `App.tsx:1319-1321,1351-1355` | `toggleOuterDirection` flips `documentLayout.direction` via `commitDocumentLayout`; appears only while split; saved layout is restored. | Document tab/panel controls. | `App.test.tsx:202-203`; `e2e/document-tabs.spec.ts:128-145`. Do not confuse with editor source/preview orientation in `p0-completion.spec.ts:15-19`. |
| Close split, `App.tsx:1081-1090,1351-1359` | `closeSplitPane` confirms discard for secondary tabs, closes them, collapses secondary panel, then activates primary selection. Header button is conditional on split. There is already an equivalent secondary tab-strip button at `App.tsx:1255-1257` (`aria-label="关闭第二面板"`) calling the same handler. | Panel-local close action. Resolve the duplicate when relocating; preserve a reachable secondary-panel close action and add coverage for closing/canceling dirty secondary documents. | No direct test found for either close-split control/dirty secondary confirmation. Existing tests cover dirty single-tab close (`App.test.tsx:206-238`; `document-tabs.spec.ts:163-174`). |
| File-tree visibility, `App.tsx:212,1361`; body state `1424-1426` | `settings.showTree` toggles through `updateSettings`; setting is persisted. | Persistent app-level `视图` entry/menu. | `e2e/p0-completion.spec.ts:63-76` hides tree independently. No focused App unit test. Keep the menu reachable if both panes are hidden. |
| Outline visibility, `App.tsx:1362`; body/outline render `1424-1426` and following pane JSX | `settings.showOutline` toggles persisted setting. | Same persistent `视图` menu. | `e2e/p0-completion.spec.ts:63-76` verifies tree can hide while outline remains and then sidebar hides. No focused App unit test. |
| Focus mode, `App.tsx:219,540,1363`; app body class `1424-1426` | Local `focusMode` boolean; button toggles, F8 toggles; focused class hides sidebar and its separator. Unlike showTree/showOutline, this is local UI state, not a settings preference. | Same persistent app-level `视图` menu. | `e2e/p0-completion.spec.ts:9-31` covers F8 enter/exit. Add menu-button state/recovery assertion; retain F8. |
| Settings, `App.tsx:217,1365-1383` | Button toggles local `settingsOpen`; `aria-expanded`, `aria-haspopup="dialog"`; popover updates persisted settings and closes via `onClose`. | App-level header. | `SettingsPopover.test.tsx:22-91` tests inner controls/close callback; `p0-completion.spec.ts:20-31` tests opening from header and settings persistence. |
| Open/add workspace folder, `App.tsx:1385-1393` | Calls `workspace.openWorkspace`; disabled while `workspace.busy`; label varies with workspace count. | App-level header. | `App.test.tsx:23-49,76-85`; `e2e/main-chain.spec.ts:25-38`. Keep label/disabled behavior. |
| Markdown-only filter, `App.tsx:1395-1407`; controlled by `workspace.onlyMarkdown` / setter | Native labeled checkbox shown only with an open workspace; affects tree filtering and Quick Open candidate filtering (`App.tsx:544-550`). | File-tree surface, adjacent to tree sorting/filtering (`App.tsx:1430-1434`). State remains App/useWorkspace-owned. | `App.test.tsx:34-53`; `main-chain.spec.ts:25-38`; `document-tabs.spec.ts:148-160` uses filter off to open `.txt`. `FileTree.test.tsx` covers rows/editing only; preserve checkbox label/testid and assert tree behavior through App seam. |

Brand mark/title, browser-mode badge, and spacer at `App.tsx:1327-1339` are inert (no handlers); keep with app header.

## Layout, tab, and accessibility constraints

- Header CSS currently wraps: `src/App.css:225-235,2266`; document tabs are horizontally scrollable (`:919-928`). The plan's 1024px single-row/≤56px and 800px reachability criteria need new E2E geometry/reachability assertions; current `markdown-preview.spec.ts:113-116` checks only header visibility/backdrop styling.
- Each document tab is a `role=tab` with `aria-selected`; custom pointer drag starts on the tab button (`App.tsx:1215-1243`). Existing drag/reorder, cross-panel move, edge split, and persisted order tests are in `document-tabs.spec.ts:44-145`. Keep action buttons outside tab buttons/wrappers' pointer-start surface and retain sufficient tab-strip hit area/scrolling.
- Current header tree/outline/focus buttons expose `aria-pressed` (`App.tsx:1361-1363`). Keep selected state observable in the new view control, preserve F8 and hidden-sidebar recovery, and test menu open/close via Escape/outside click as required by UI-03. The filter is a native checkbox label; Settings trigger already exposes expanded/dialog state.
- **UI-02 implementation concern:** Split-close is currently duplicated in the global header and secondary tab strip. Consolidate/relocate without leaving duplicate controls; add a test for dirty-secondary confirmation because no such close-split seam was found.

## Verification

Read-only source/test inspection at baseline `cfed5344460e666cf96465c4449499abd7823bb6`. No tests/build run for UI-01.

