# Independent UI-01–UI-03 Follow-up Review v004

**Verdict:** `PASS`  
**Reviewed at:** 2026-09-29 13:15:34 UTC  
**Scope:** Read-only review of v004 contrast/theme source, E2E assertions, executor report, and all three v004 screenshots. No product files changed; no tests or builds were run.

## Finding closure

Both findings from v002 and v003 are resolved.

- **Translucent shell and blur:** `--bg-shell-glass` is `rgba(..., 0.78)` in both themes. The app header uses that token with `saturate(160%) blur(12px)`. The E2E checks assert header alpha is strictly between 0 and 1 and the computed filter contains `blur` in light and dark modes; status-bar alpha is checked as well. The v004 light, compact, and dark screenshots retain the shell/panel hierarchy and calm reading canvas. The subtle translucency suits the flat background shown in the captures.
- **Dark primary-action contrast:** Dark mode now uses `--fg-on-accent: #10243d` against the `#68aaff` accent. Independently applying the WCAG relative-luminance formula gives **6.55:1**. The new dark-theme E2E assertion reads the button's computed foreground/background and requires at least 4.5:1. Light mode remains white on `#1769c2`, independently calculated at **5.47:1**.
- **Visual review:** The dark screenshot's “添加文件夹” label is now clearly legible. The panel and reading text remain distinct in both themes. The 800px capture keeps the compact toolbar/actions readable and does not show page-level horizontal overflow. No new visual regression was found.

The v004 screenshot hashes were independently recomputed and match the executor report:

| Screenshot | Dimensions | SHA-256 |
|---|---:|---|
| `evidence/UI-03/screenshots/desktop-1024x900-v004.png` | 1024 × 900 | `537DDFAE658DF38B412C6ACBD4BFE9882300CABE8B1F8AC72E1D548FFE584801` |
| `evidence/UI-03/screenshots/compact-800x900-v004.png` | 800 × 900 | `144ED296A79CB9EF282219AE57C19A10F6C474E96317B3BA9FBD59B0EA7B8139` |
| `evidence/UI-03/screenshots/desktop-dark-1024x900-v004.png` | 1024 × 900 | `58B5B372E045373D62A86273185A10C9575E60FD316B5D6BDFE6DC8B8295D36E` |

The executor report records typecheck and 23 focused E2E tests passing; they were not rerun during this review. No UI-01–UI-03 visual or contrast finding remains open.
