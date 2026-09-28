# UI-04 Independent Review v003

**Verdict:** PASS. UI-04 acceptance criteria are met by the final validation evidence.  
**Severity:** ROUTINE — no outstanding UI-04 acceptance gap.  
**Model action:** KEEP_CURRENT.  
**Next Planner assignment:** None; no plan correction is required.

## Inputs and integrity

| Artifact | Recomputed SHA-256 | Result |
|---|---|---|
| `inputs/goal-v001.md` | `E0F4450F6B899580D4B26ECD84950A0859C0C0C23C7B5D48D63671A8F89B70CE` | Verified |
| `plans/plan-v001.md` | `D08185226CDD9EA92B7B0C0618178D4E10F1E99FCA27D6AA06083C6BB689DFBA` | Matches cited plan hash |
| `evidence/UI-04/implementation-diff-v001.patch` | `6BD1DED3C4BA2ECB51ECCF0D93C686C44F6F1A1C0723A831AD4EAD817102CD67` | Matches cited implementation snapshot |
| `evidence/UI-04/executor-report-v003.md` | `BFB62A4F828A4D7E6C7DFB696C7B4F04F5A4939EBDD9DF3720CF74E043428AB8` | Matches cited final report |
| `state-v00043.json` | `D64141E61CE745A41A91E5D0ED9B4BEC592B1C4769E8F212E3DFD1B6B7495653` | Matches cited dispatch ledger |
| `evidence/UI-04/p0-locator-correction-v003.patch` | `730D8EB19DB2353F35A9903D906E20A785B368D805A482A0F895C913B3020E51` | Verified |
| `reviews/UI-04-review-v001.md` | `FF3212235D34DC61F7954375CDF878F8F5F79EA7D748BE6C3DF16C360B502C0F` | Verified |
| `reviews/UI-04-review-v002.md` | `EDE6897641EAD43C095857F0E9C07B225AAA2359D88837F990FE237ED4A09034` | Verified |

All 19 SHA-256 values enumerated in `executor-report-v003.md` were recomputed and matched. No input or evidence hash mismatch was found.

## Validation evidence

| Acceptance item | Evidence and independently verified hash | Finding |
|---|---|---|
| Typecheck | `typecheck-v001.log` — `263261A60FCDF6049EFFDF530C999B0B8758108523105DAB26FD460660A75E86` | `npm run typecheck` exit 0 |
| Full unit suite | `npm-test-elevated-v001.log` — `80715B43B274CF17671FA000419D14183AEB1EE61A5BACD91FE20450421E6E56` | 36 files, 479 tests passed |
| Rust suite | `test-rust-v001.log` — `57923C901A6512AC6FE493812AAD065E02C035F868971C91AD59E6AD9A48F762` | 66 library + 2 binary + 9 filesystem tests passed; 0 doc tests |
| Final full E2E, no temporary diagnostics | `test-e2e-final-elevated-v003.log` — `EDBD42F2E2B15D1C9765029D09EB74EF0461BC7F13A30500F53FB511958FAFF0` | 82/82 passed |
| Full E2E with DOM diagnostics | `test-e2e-domstate-json-elevated-v003.log` — `2799EBF6C9D077D35F88F430F146AE97419AA60B74E4681B7C145025B3D35C2F` | 82/82 passed |
| `git diff --check` | `diff-check-v003.log` — `4874FF6CFBF84B0CA59DFE75E79E78CD19667232441F3D538F32C2C7D2788DE4` | Exit 0; only CRLF-to-LF advisory warnings for `src/App.css` and `src/App.tsx` |
| Executable build | `build-exe-elevated-v003.log` — `FCF32C2623E1BDA8DABD56FFB5651FA4FE1A6CE4601DF2CBF1BFD3E24F6DF420` | `npm run build:exe` succeeded and copied the release executable to the root |

The normal-sandbox E2E and build attempts returned `spawn EPERM` (`test-e2e-final-normal-v003.log` SHA-256 `14A3AF06F76C6A75E59214913189624585614474C6B5A4A8DA8BBF19FD88B6C0`; `build-exe-v003.log` SHA-256 `90C9BAC2BA1E7D354CA6B17005852010B7F0C13158573F93B421F757FB8DBBEA`). The authorized elevated retries completed successfully.

## KaTeX capture assessment

The diagnostic failure record `katex-full-failure-v003.json` (SHA-256 `6095447A5D636D00039AAE4F48DA5B770DE992F96BD7161EB922B9C975155173`) records a real 81/82 run: `unexpected: 1`, `flaky: 0`. CSS, app CSS, renderer script, and KaTeX font requests returned HTTP 200; the `.katex` rule matched and declared the KaTeX family, yet the four captured computed-style fields were empty. That capture did not collect connection state, so it does not establish whether the target was detached. It is not evidence to label the result flaky or to identify a product CSS cause.

The later diagnostic full-suite run passed 82/82. Its DOM record (`katex-dom-state-full-v003.json`, SHA-256 `9CF9452E260B5CF64806EA00A79BB52403EEC060DD3079EFC75C91D6C2FABC00`) shows the target connected, one KaTeX node in the document and preview, no active-token nodes, and the expected computed KaTeX font family. The final full-suite run without diagnostic code also passed 82/82. These two later full-suite passes satisfy the plan's requirement that the final full E2E suite pass. The earlier capture's cause remains undetermined; this review does not describe it as resolved or flaky.

## Diff and executable inspection

The UI-04 implementation snapshot contains the approved control relocation, its component/E2E coverage, the corrected P0 locator, and the refreshed binary. The P0 patch opens the persistent `视图` menu, toggles the `文件树` and `大纲` menu checkboxes, and retains assertions that the navigation and sidebar hide independently. This matches the new control surface and is an adequate correction to the stale top-level button locator.

The snapshot and `src`/`e2e` working tree were searched for temporary KaTeX diagnostics (`katex` diagnostic/DOM-state markers, connection probes, and CSS diagnostic markers); no matches remain. The implementation patch itself contains no diagnostic additions.

I independently inspected root `mdreader.exe`: 6,554,624 bytes, modified `2026-09-29 01:15:23.3279 +08:00`, SHA-256 `30193B2C734E5ED0C1869EF248CBE357797BF1EE7EAB56D8C65C44434A857555`. These values match the post-build metadata record (`exe-metadata-postbuild-v003.log`, SHA-256 `4EE14C37C6520C39EF93587C9A1C61A08857C41DDE51C0D885970E32980F4FFA`) and the build log. The pre-build record (`exe-metadata-prebuild-v003.log`, SHA-256 `9CADB900DB99AA7CD0EB123F4AA851CC4EA49F9A71AA7F78D3340077C870D795`) reports a different prior size and hash, confirming the root artifact was refreshed.

## Assignment audit

The requested assignment is `gpt-6-luna/max`, which matches the required assignment policy. `state-v00043.json` records prior UI-04 assignments as `ACCEPTED/MATCH` and overall `ASSIGNMENT_COMPLIANT`; the cycle-2 Reviewer row remains `PENDING` for the Controller's post-handoff update. Runtime model and effort telemetry are unavailable. Record `RUNTIME_MODEL_UNOBSERVABLE`.

No correction is needed. Keep the current model route; no Planner revision or upgrade is indicated.
