# Independent Plan Review v001

**Verdict:** `FAIL` — `PLAN_GAP`  
**Reviewed at:** 2026-09-29 12:06:05 UTC  
**Reviewer role:** independent plan reviewer  
**Scope:** review only; no product/plan edits and no tests run.

## Exact inputs and integrity

| Artifact | SHA-256 |
|---|---|
| `plans/plan-v001.md` | `6a2f829da6cbe51bdd9b51165b67d127f6949df130acf7aa94a82bee70cc34ae` |
| `inputs/goal-v001.md` | `3664305122f225d8afe0121acec1e708ae66aebb2484668e37561cb221277559` |
| `research/official-guidance-v001.md` | `c93d6b7239d22297c45a7aba2fb2ad412940be82ab84026d37ad993a13d7ddbe` |
| `research/prior-art-v001.md` | `c56b2f27be3f3559f7ce5c30186f7410ef66068b95c2887ea3231261330fca7a` |

Plan base commit and checkout HEAD both resolve to `d6ae153a84f2879df1b5d7e5f03baa26f4a11cea`.

## Finding

### Medium — UI-04 lacks a process precondition for refreshing the root executable

`npm run build:exe` runs Tauri build and then `scripts/copy-release-exe.mjs`. That script verifies the release executable, copies it directly over root `mdreader.exe`, and compares the hashes. On Windows, an already-running root executable may prevent that overwrite. The plan guards only the subsequent `scripts/verify-release.ps1` startup check; that script itself explicitly exits when any `mdreader` process is open. Thus UI-04 can fail its required root-executable refresh before reaching the documented optional startup check, and its “still run ... executable hash checks” fallback does not establish that the refreshed root binary matches the new release.

**Required plan revision:** Update UI-04 to make the process-state precondition explicit before `npm run build:exe`: inspect for `mdreader` processes and require the user to close them normally before the build/copy; do not force-terminate a process. If one is present, stop the executable refresh and startup-verification portion until it is closed, then rerun the build/copy and record the copy-script output and matching release/root SHA-256. Treat those criteria as incomplete until that succeeds. Run `scripts/verify-release.ps1` only after the precondition is clear, as already planned. This keeps the refresh and startup evidence distinct and prevents a stale root executable from being reported as refreshed.

## Coverage and feasibility assessment

The plan otherwise has clear scope and steps. UI-01 makes the intended visible change span shell, navigation, tabs, and document surfaces, with explicit 1024×900 and 800×900 evidence while keeping the reading canvas neutral. UI-02 calls out hover, press, focus, selected/disabled states, menu/panel feedback, drag-compatible tab styling, and reduced-motion behavior. UI-03 names relevant unit and E2E test files and enumerates tree/workspace, view/settings, source/preview/split, tab selection/close/reorder/transfer, save, keyboard, theme, and responsive cases. UI-04/05 cover the required checks, executable delivery, and commit; UI-06 follows the run's consolidation and closure sequence.

R1–R5 map to concrete steps. The proposed CSS/local-font approach remains offline and adds no dependency or remote asset. Existing ARIA states, focus-visible cues, tab outer-button hit target/drag behavior, editor lifecycle, and file/split workflows are explicitly protected. The plan's CSS-only motion choice avoids embedded-WebView API support uncertainty and extends the existing global `prefers-reduced-motion` override.

Prior-art references include exact commit SHAs and pinned source links for VS Code, Zettlr, and MarkText. The research note distinguishes pages inspected on moving branches from pinned revisions that could not be independently fetched, and does not claim byte-identical source. The official guidance note likewise discloses that the Material motion page was client-rendered and records what was independently readable. These evidence limitations are stated rather than hidden; the design adaptations fit the plan's scope.

The local package scripts confirm the named `typecheck`, `test`, `test:rust`, `test:e2e`, and `build:exe` commands. Existing source confirms paired light/dark tokens, a reduced-motion rule, current tab semantics and drag handler, and the named regression suites. The release-copy behavior and the verifier's process guard are directly evidenced by the source hashes below. Tests were not run, as this is a review-only assignment.

## Local evidence and hashes

| Repository evidence | SHA-256 / revision |
|---|---|
| `package.json` | `bf3c2bca3e88ebf68ec85557cb3cfc4f42fcad82adb9493a5a2ab70c1b114cd0` |
| `scripts/copy-release-exe.mjs` | `5a7b0e937283fb7c08c97493ffd1eb0fe47f8e445678b71d2a0e49cbb7201d12` |
| `scripts/verify-release.ps1` | `8d649edc03831b56b443421a2c8d915de70fb8b8ca8993e180ba7bab065adf47` |
| Checkout `HEAD` | `d6ae153a84f2879df1b5d7e5f03baa26f4a11cea` |

## Workflow audit and next action

- Dispatch ledger: `.agent-runs/2026-09-29-ui-motion/state-v0010.json` records this reviewer as assigned `gpt-6-luna` / `max`, with `REQUESTED_CONFIGURATION_RECORDED_RUNTIME_UNOBSERVABLE`; assigned/runtime-reported model fields are absent. I do not treat that assignment record as runtime-model telemetry.
- Finding classification: `ROUTINE` plan correction; no serious planning or route error.
- Model action: `KEEP_CURRENT`.
- Exact next corrective Planner configuration, if dispatched: `gpt-6-luna` with reasoning effort `max`.
