# UI-04 Independent Review v002

**Verdict:** EXECUTION_DEFECT — UI-04 remains unapproved; the full E2E suite is 81/82.  
**Severity:** LOCAL_EXECUTION_DEFECT.  
**Model action:** KEEP_CURRENT.  
**Next assignment:** One narrow UI-04 diagnosis/correction on `gpt-6-luna/max`; no plan revision or model upgrade.

## Exact inputs reviewed

- Goal: `inputs/goal-v001.md`.
- Approved plan: `plans/plan-v001.md`.
- UI-04 correction report: `evidence/UI-04/executor-report-v002.md`, SHA-256 `28DD25E32B4BA99DE484A363285F0D63C5337E0E183E2EC07E426FDC18B85C0D`.
- Locator correction patch: `evidence/UI-04/p0-locator-correction-v002.patch`, SHA-256 `730D8EB19DB2353F35A9903D906E20A785B368D805A482A0F895C913B3020E51`.
- Isolated E2E result: `evidence/UI-04/test-e2e-targeted-elevated-v002.log`, SHA-256 `84018DB1F9BAAAC8EFFA903B18241FF5938B1267B8D9A1F18701E3FC1AA495AB`.
- Full E2E result: `evidence/UI-04/test-e2e-elevated-v002.log`, SHA-256 `587C55FEA58C92B5433D56D63A02A3A1048CF669933A841D0C59F0CF6403BC05`.
- Failure context: `evidence/UI-04/failure-context-math-v002.md`, SHA-256 `D672BF74155D3D946B2EA0986FECF2B8AB41B5929A1CD029AC339762002F1F73`.
- Test source: `e2e/math.spec.ts` around the KaTeX computed-font assertion.
- Dispatch ledger: `state-v0038.json`.

## Findings

The stale tree/outline locator was corrected and its isolated test passed 1/1. The full E2E suite remains 81/82: `e2e/math.spec.ts` expects the computed `.katex` `fontFamily` to contain `KaTeX`, but the browser returned an empty string.

The app unconditionally imports `katex/dist/katex.min.css`; the dependency CSS declares the KaTeX font family. The UI-02 CSS edits do not touch KaTeX or global font-family rules. The preserved failure context does not record stylesheet responses, failed requests, or matched CSS rules, so the evidence cannot distinguish a product style-loading defect from a test/browser state issue. The failure must not be waved away as parallel flakiness; a failed font-file download alone also does not explain an empty computed `fontFamily` if the CSS declaration was matched.

The prior typecheck, full unit suite (36 files / 479 tests), and Rust suite (66 library + 2 binary + 9 filesystem tests, zero doc tests) passed. `git diff --check` and executable build remain unrun.

## Required narrow diagnosis

Run the failed math case in isolation while recording KaTeX CSS request/response and failed requests; inspect the matched `.katex` font rule and computed `fontFamily`. If the stylesheet or rule is missing, fix the loading/matching cause. If the CSS declaration is active but the computed value is still empty, use the browser evidence to correct the assertion. Then rerun the isolated case and the full E2E suite. Do not infer resolution from a single pass. Only after full E2E passes, finish UI-04 with `git diff --check`, `npm run build:exe`, and record root `mdreader.exe` metadata/hash.

## Assignment audit and model decision

The UI-04 Executor and Reviewer v002 assignments are recorded `gpt-6-luna/max`, `ACCEPTED/MATCH`. Actual runtime telemetry is unavailable; record `RUNTIME_MODEL_UNOBSERVABLE`. This is a local execution/validation issue; keep the current model assignment and approved plan.
