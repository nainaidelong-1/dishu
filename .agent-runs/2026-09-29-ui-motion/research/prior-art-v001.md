# GitHub Prior Art — mdreader UI Motion

- **Checked:** 2026-09-29
- **Scope:** desktop editor surfaces, tabs, theming, and responsive interaction
- **Method:** read-only GitHub source/docs and release pages; no cloning, installing, running, or copying code, CSS, icons, or assets.
- **Companion research:** [official-guidance-v001.md](official-guidance-v001.md)

## 1. Visual Studio Code (Code - OSS)

- **Repository:** [microsoft/vscode](https://github.com/microsoft/vscode)
- **Inspected ref:** `main`; source page viewed on 2026-09-29.
- **Pinned revision:** `1f32dfe6453f2f2c0342a8d68634e50e67d1af04` (2026-08-04), [commit](https://github.com/microsoft/vscode/commit/1f32dfe6453f2f2c0342a8d68634e50e67d1af04).
- **Relevant sources:** [`tabs.css`](https://github.com/microsoft/vscode/blob/1f32dfe6453f2f2c0342a8d68634e50e67d1af04/src/vs/workbench/contrib/styleOverrides/browser/media/tabs.css), [`multieditortabscontrol.css`](https://github.com/microsoft/vscode/blob/1f32dfe6453f2f2c0342a8d68634e50e67d1af04/src/vs/workbench/browser/parts/editor/media/multieditortabscontrol.css), and [user-interface docs](https://github.com/microsoft/vscode-docs/blob/main/docs/editing/getting-started/userinterface.md).
- **Pattern:** Keep the tab's full-height hit target separate from an inset `.tab-fill` selected pill. Reserve pseudo-elements for drag insertion cues so selection styling and drag feedback do not compete. The docs describe tabs as reorderable by drag and drop.
- **Fit and adaptation:** High for mdreader's existing draggable `document-tab` button and wrapper. Add a purely visual inner span for the pill; preserve the outer button's pointer target, `role="tab"`, `aria-selected`, and drag handler. Keep drop cues on the existing wrapper. **Cost: low to medium** (small JSX hook plus CSS and regression assertions).
- **License:** Code - OSS is MIT-licensed ([README](https://github.com/microsoft/vscode/blob/main/README.md), [license](https://github.com/microsoft/vscode/blob/main/LICENSE.txt)). Use the layout principle only; no implementation code or Microsoft branding is needed.

## 2. Zettlr

- **Repository:** [Zettlr/Zettlr](https://github.com/Zettlr/Zettlr)
- **Inspected ref:** `develop`; source page viewed on 2026-09-29.
- **Pinned release revision:** `490e8b60255bfb24e4ecefd7a21a2e75920eeed1` (`v4.8.0`), [commit](https://github.com/Zettlr/Zettlr/commit/490e8b60255bfb24e4ecefd7a21a2e75920eeed1).
- **Relevant source:** [`source/common/modules/markdown-editor/theme/editor.ts`](https://github.com/Zettlr/Zettlr/blob/develop/source/common/modules/markdown-editor/theme/editor.ts); pinned-path link: [same source at the release SHA](https://github.com/Zettlr/Zettlr/blob/490e8b60255bfb24e4ecefd7a21a2e75920eeed1/source/common/modules/markdown-editor/theme/editor.ts).
- **Pattern:** The editor theme describes semantic color and typography roles as variables, supplies light/dark defaults, then applies those roles consistently to editor elements.
- **Fit and adaptation:** High for mdreader's existing `light-dark()` CSS token system. Extend semantic tokens for application chrome, sidebar, document cards, and active controls; keep source/preview reading colors calm and paired across themes. **Cost: low** (CSS-only theme work).
- **License:** The source identifies GNU GPL v3. Do not copy its code or theme definitions; the general practice of semantic, paired theme tokens is sufficient.

## 3. MarkText

- **Repository:** [marktext/marktext](https://github.com/marktext/marktext)
- **Inspected ref:** `develop`; source page viewed on 2026-09-29.
- **Pinned release revision:** `b7a5dbb6e9d30f71966eb7e001957c811b429ed9` (`v0.20.0-rc.6`), [commit](https://github.com/marktext/marktext/commit/b7a5dbb6e9d30f71966eb7e001957c811b429ed9).
- **Relevant sources:** [`tree.vue`](https://github.com/marktext/marktext/blob/develop/packages/desktop/src/renderer/src/components/sideBar/tree.vue); pinned-path link: [same source at the release SHA](https://github.com/marktext/marktext/blob/b7a5dbb6e9d30f71966eb7e001957c811b429ed9/packages/desktop/src/renderer/src/components/sideBar/tree.vue); [architecture overview](https://github.com/marktext/marktext/blob/develop/packages/website/content/docs/dev/ARCHITECTURE.md).
- **Pattern:** The sidebar gives opened files and the project tree separate titled sections, scopes actions to those sections, and uses a short list transition for entry/removal.
- **Fit and adaptation:** High as Markdown-editor prior art for making workspace navigation read as a distinct surface. Apply the section hierarchy and restrained list feedback to mdreader's existing sidebar; avoid adding movement to document text or to pointer-driven tab dragging. **Cost: low to medium** (mostly existing React/CSS structure).
- **License:** MIT ([repository license](https://github.com/marktext/marktext/blob/develop/LICENSE)). MarkText uses Vue and Element Plus; those components are not needed. No source or assets are copied.

## Revision and access note

The commit permalinks above identify exact repository revisions. For Zettlr and MarkText, GitHub's source renderer exposed the `develop` pages, while direct pinned-file requests returned a browser cache miss; the pinned links and full SHAs are retained so the referenced revision is explicit, and the inspected moving-branch view is identified separately rather than asserted to be byte-identical to the release snapshot. Git `ls-remote` also failed under Windows Schannel (`SEC_E_NO_CREDENTIALS`); this did not block reading the public source pages. No source was downloaded or copied.

## Recommendation for this redesign

Combine the tab hit-area/pill separation from Code - OSS, semantic light/dark surface roles from Zettlr, and the clear workspace section hierarchy from MarkText. Apply these as design principles in mdreader's React/CSS implementation. The previous redesign mostly relocated commands and looked nearly unchanged in the 1024px baseline; this pass should visibly change the app shell, sidebar, document-panel surfaces, selected tabs, and control states while keeping the Markdown canvas neutral.
