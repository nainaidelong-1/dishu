# UI-04 correction execution report v002

**Outcome:** CORRECTION VERIFIED IN ISOLATION; FULL E2E BLOCKED BY A DIFFERENT FAILURE. Per instruction, stopped after the full suite failed; `git diff --check` and `npm run build:exe` were not run. No product source or unrelated test files were changed. No commit was created.

## Narrow change

Updated only `e2e/p0-completion.spec.ts`, test `outline follows scrolling and panels can be collapsed independently` (around line 63). It now opens `view-menu-trigger`, toggles `文件树` and `大纲` with `menuitemcheckbox` locators, and retains the independent assertions that the tree navigation hides while the outline remains visible, then the sidebar hides after the outline is toggled.

## Commands and results

| Command | Exit | Result | Log |
|---|---:|---|---|
| `npm run test:e2e -- e2e/p0-completion.spec.ts -g 'outline follows scrolling and panels can be collapsed independently'` (normal sandbox) | 1 | `Error: spawn EPERM` | `test-e2e-targeted-v002.log` |
| Same isolated command (approved elevated retry) | 0 | 1 passed in 7.4s (test body 3.9s) | `test-e2e-targeted-elevated-v002.log` |
| `npm run test:e2e` (normal sandbox) | 1 | `Error: spawn EPERM` | `test-e2e-v002.log` |
| `npm run test:e2e` (approved elevated retry) | 1 | Full suite: 81 passed, 1 failed, 82 total. The suite completed and reported the failure. | `test-e2e-elevated-v002.log` |

### Full-suite failure (new and unrelated to the locator correction)

- Environment: Playwright `[edge]` project; 82 tests, 10 workers; command required elevated retry because normal sandbox returned `spawn EPERM`.
- Spec: `e2e/math.spec.ts:74:1`, `KaTeX 的样式与字体确实生效（不是散架的 HTML）`.
- Exact mismatch: `Error: KaTeX 自带字体族应生效（说明它的 CSS 已加载）`; `expect(received).toContain(expected)`; expected substring `"KaTeX"`, received string `""`.
- Assertion location: `e2e/math.spec.ts:81`, computed `getComputedStyle(element).fontFamily`.
- Full suite log: `test-e2e-elevated-v002.log`.
- Preserved Playwright failure context: `failure-context-math-v002.md` (copied from `test-results/math-KaTeX-的样式与字体确实生效（不是散架的-HTML）-edge/error-context.md`). Project config has `trace: "off"`, so Playwright did not emit a trace.zip.

## SHA-256

- Isolated normal-sandbox log `test-e2e-targeted-v002.log`: `C38D1D7641DD904EA7C562E55DE292A23484495697060ABD4AEC574B24F33127`
- Isolated elevated log `test-e2e-targeted-elevated-v002.log`: `84018DB1F9BAAAC8EFFA903B18241FF5938B1267B8D9A1F18701E3FC1AA495AB`
- Normal full-suite startup log `test-e2e-v002.log`: `14A3AF06F76C6A75E59214913189624585614474C6B5A4A8DA8BBF19FD88B6C0`
- Elevated full-suite log `test-e2e-elevated-v002.log`: `587C55FEA58C92B5433D56D63A02A3A1048CF669933A841D0C59F0CF6403BC05`
- Playwright error context `failure-context-math-v002.md`: `D672BF74155D3D946B2EA0986FECF2B8AB41B5929A1CD029AC339762002F1F73`
- Test-only patch `p0-locator-correction-v002.patch`: recorded alongside this report.

All evidence is under `.agent-runs/2026-09-28-ui-polish/evidence/UI-04/`.
