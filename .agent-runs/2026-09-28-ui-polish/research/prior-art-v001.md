# UI prior art report v001

**Access date:** 2026-09-28  
**Research scope:** Read-only inspection of three public GitHub repositories; no external code, assets, dependencies, or packages were copied or run. GitHub branch refs below are the best available revision identifiers in the browser snapshot. The pages did not expose a resolved commit SHA, and the GitHub REST API request from this environment failed its TLS handshake; the branch URLs therefore identify moving refs rather than immutable commits.

## 1. Visual Studio Code (Code - OSS)

- **Repository:** [microsoft/vscode](https://github.com/microsoft/vscode)
- **Ref / accessed:** `main`, 2026-09-28; resolved commit SHA was not available from the accessible page.
- **Relevant files:**
  - [src/vs/base/browser/ui/toolbar/toolbar.ts](https://github.com/microsoft/vscode/blob/main/src/vs/base/browser/ui/toolbar/toolbar.ts) — toolbar's responsive behavior uses `ResizeObserver`, preserves a minimum number of primary actions, and moves lower-priority actions into an overflow menu.
  - [api/ux-guidelines/overview.md](https://github.com/microsoft/vscode/blob/main/api/ux-guidelines/overview.md) — distinguishes editor, sidebar, panel, and status-bar surfaces; actions and information are scoped to the surface or active file they affect.
  - [LICENSE.txt](https://github.com/microsoft/vscode/blob/main/LICENSE.txt) — Code - OSS source is MIT licensed. Microsoft's branded distribution also contains separately licensed assets/features; this report relies on the OSS repository only.
- **Design pattern:** Scope controls to their workspace region; keep a small primary action set visible and route secondary actions through a clearly named overflow surface as available width shrinks.
- **Fit for mdreader:** High. In [src/App.tsx](D:/桌面/md阅读器/src/App.tsx), the application header currently mixes quick open/workspace actions, document split/layout, sidebar visibility, focus mode, settings, and a Markdown-only filter. [src/App.css](D:/桌面/md阅读器/src/App.css) permits this header to wrap, so controls can break into an accidental second row. The VS Code surface model suggests keeping global actions at the app level, putting document-layout commands beside document tabs/panels, and putting file-tree filtering next to the tree. A compact, labeled view menu can retain persistent access to tree/outline/focus toggles when the sidebar itself is hidden.
- **Adaptation cost:** Medium. The app does not need VS Code's action-bar framework or algorithm. Reposition existing controls, add one small accessible menu for view toggles, and update tests for the new locations. If a narrow-width fallback is needed, use a simple local breakpoint or small overflow menu rather than porting the full responsive toolbar implementation.
- **Material limitations:** VS Code's workbench is extensible and far more complex than this standalone reader; its menu/action architecture would be unnecessary overhead. Preserve mdreader's existing labels and behavior rather than importing iconography or framework code.
- **Licensing assessment:** Inspiration-only use has no source-code license dependency. If any code is later copied, MIT requires retaining its copyright and license notice; avoid proprietary Microsoft branding/assets and any code outside Code - OSS.

## 2. Zettlr

- **Repository:** [Zettlr/Zettlr](https://github.com/Zettlr/Zettlr)
- **Ref / accessed:** `develop`, 2026-09-28; resolved commit SHA was not available from the accessible page.
- **Relevant files:**
  - [source/common/modules/markdown-editor/theme/editor.ts](https://github.com/Zettlr/Zettlr/blob/develop/source/common/modules/markdown-editor/theme/editor.ts) — defines typed semantic editor variables for light/dark colors, selection, editor/code fonts, line height, heading scale, links, citations, and code surfaces, then consumes those variables in the CodeMirror theme.
  - [package.json](https://github.com/Zettlr/Zettlr/blob/develop/package.json) — declares `GPL-3.0`.
  - [Repository licensing and branding note](https://github.com/Zettlr/Zettlr#license) — states that the product is GPL-3.0 and that the brand is excluded.
- **Design pattern:** Define semantic tokens for editor roles and use a deliberate typographic scale, instead of styling each component with unrelated raw values. Keep light/dark pairs aligned.
- **Fit for mdreader:** Medium. mdreader already has a semantic CSS-variable system and paired light/dark values in `src/App.css`; Zettlr is useful as a quality check while relocating controls: use existing tokens, consistent focus/hover states, and the same contrast logic rather than introducing a new palette or arbitrary dimensions.
- **Adaptation cost:** Low. Apply existing tokens to the affected toolbar/menu surfaces; no need to adopt Zettlr's editor implementation.
- **Material limitations:** Zettlr has a different editor and user workflow, and this specific source file primarily themes the code editor rather than an app-wide command bar. It informs consistency and typography, not the chosen information architecture.
- **Licensing assessment:** GPL-3.0 applies to Zettlr source; its brand is separately excluded. No source or brand material should be copied into mdreader. The plan uses only the general idea of semantic styling tokens.

## 3. MarkText

- **Repository:** [marktext/marktext](https://github.com/marktext/marktext)
- **Ref / accessed:** `develop`, 2026-09-28; resolved commit SHA was not available from the accessible page.
- **Relevant files:**
  - [packages/desktop/src/renderer/src/components/sideBar/tree.vue](https://github.com/marktext/marktext/blob/develop/packages/desktop/src/renderer/src/components/sideBar/tree.vue) — its sidebar separates opened tabs and the project tree into titled/collapsible sections; it persists section expansion state. The component places file creation and folder actions in the tree context.
  - [packages/website/content/docs/dev/ARCHITECTURE.md](https://github.com/marktext/marktext/blob/develop/packages/website/content/docs/dev/ARCHITECTURE.md) — describes a clean/minimal Markdown-editor interface, distinguishes preview and source editing surfaces, and describes tab/document state ownership.
  - [LICENSE](https://github.com/marktext/marktext/blob/develop/LICENSE) and [repository README](https://github.com/marktext/marktext) — repository states MIT licensing and positions MarkText as a simple Markdown editor with focus/typewriter modes.
- **Design pattern:** Give the file tree, open-document list, and document-editing surface distinct named regions; put actions close to the region they change. Use focus modes as intentional reading/writing states instead of mixing them indiscriminately with file-management controls.
- **Fit for mdreader:** High as an adjacent Markdown product. mdreader already has tree/outline and per-panel tab regions, but its global header collects commands from all of them. MarkText's component boundaries support moving tree filtering to the file-tree surface and document layout actions to the document-tab surface while preserving a single global entry point for toggling hidden sidebars.
- **Adaptation cost:** Low to medium; this is primarily a React markup/layout change in `App.tsx` and a CSS refinement, plus UI tests for command reachability after moving controls.
- **Material limitations:** MarkText is a Vue/Electron WYSIWYG editor and its overall layout, menu system, and editing model differ from mdreader. It should inform control placement only, not establish a new product direction or justify adopting its framework.
- **Licensing assessment:** MIT. No code, CSS, icons, screenshots, or other assets are copied; only control-placement ideas are considered. If source code is ever copied, retain the MIT notice.

## Recommendation

Make one focused improvement: **organize mdreader's commands by the part of the app they control**. Keep global app identity, Quick Open, workspace open/add, and Settings in the top bar; keep a compact, persistent “视图” entry there for showing/hiding the tree, outline, and focus mode; move the Markdown-only filter into the file-tree controls; move create/toggle/close split commands next to the document-tab/panel controls. This reduces top-bar competition without making sidebar visibility impossible to restore. Use existing mdreader semantic color, spacing, and focus tokens rather than importing another product's styling. Preserve every action's behavior, shortcut, and accessible state.

This recommendation synthesizes the Code - OSS scope/overflow pattern, Zettlr's semantic token discipline, and MarkText's separation of tree and document surfaces. It does not depend on copying any upstream implementation.
