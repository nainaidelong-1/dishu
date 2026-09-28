# UI-04 Independent Review v001

**Verdict:** EXECUTION_DEFECT — UI-04 remains unapproved until the full E2E suite passes.  
**Severity:** LOCAL_EXECUTION_DEFECT.  
**Model action:** KEEP_CURRENT.  
**Next assignment:** One narrow Executor correction on `gpt-6-luna/max`; no plan revision or model upgrade.

## Exact inputs reviewed

- Goal: `inputs/goal-v001.md`.
- Approved plan: `plans/plan-v001.md`, SHA-256 `D08185226CDD9EA92B7B0C0618178D4E10F1E99FCA27D6AA06083C6BB689DFBA`.
- UI-02 diff: `evidence/UI-02/ui02.diff-v001.patch`, SHA-256 `3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9`.
- UI-03 spec: `evidence/UI-03/ui-layout.spec-v001.ts`, SHA-256 `78C9F782EACD0338D43294719E606E240C5ABF1668E9AD5CBA436F062139E460`.
- UI-04 Executor report: `evidence/UI-04/executor-report-v001.md`, SHA-256 `372CA820C7944C1EB8A5C100BF06B99DB65F80E97BE8D5F740778D6D66277F87`.
- Full E2E log: `evidence/UI-04/test-e2e-elevated-v001.log`, SHA-256 `ACED06AF2EC25B0D7D854A610264C23E98B4BAA79B233303729029C56A483E01`.
- Failure context: `evidence/UI-04/failure-context-v001.md`, SHA-256 `0271FE3233DAA771791D863E1E5FA8023997A880CD55010D083132FB863B30CA`.
- Accepted dispatch ledger: `state-v0031.json`, SHA-256 `AF023CB3F6EF44DEC048E3A837B1EA85E64097BD97E59D200DE00979C2DA57A5`.

## Findings

The full E2E suite returned 81 passed / 1 failed of 82. `e2e/p0-completion.spec.ts:71` waits for the old top-level button named `文件树`. UI-02 moved the toggle into the approved persistent `视图` menu; the failure context shows the new control. The failure therefore identifies a stale test locator, not a demonstrated product regression, but full E2E passing is a UI-04 acceptance criterion.

Other check records agree with the evidence: `npm run typecheck` passed; the elevated `npm test` passed 36 files / 479 tests; `npm run test:rust` passed 66 library + 2 binary + 9 filesystem tests with zero doc tests. Normal sandbox unit/E2E startup attempts encountered `spawn EPERM`. `git diff --check` and `npm run build:exe` were not run after the full-suite failure.

## Required correction

Update only the failing E2E test to open `view-menu-trigger` and use the “文件树” and “大纲” `menuitemcheckbox` controls while retaining the panel-collapse visibility assertions. Run that case and the full `npm run test:e2e`. If all pass, continue UI-04 with `git diff --check`, `npm run build:exe`, and record root `mdreader.exe` size, modification time, and SHA-256. Do not mark the step approved before every criterion passes.

## Assignment audit and model decision

The UI-04 Executor and Reviewer dispatches are recorded `gpt-6-luna/max`, `ACCEPTED/MATCH`. Actual runtime telemetry is unavailable; record `RUNTIME_MODEL_UNOBSERVABLE`. This isolated locator maintenance is a `LOCAL_EXECUTION_DEFECT`, so keep the existing model assignment and do not create a plan correction or Planner upgrade.
