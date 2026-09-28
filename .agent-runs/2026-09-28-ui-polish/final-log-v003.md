# Final Consolidation Log v001

**Run status:** `CONSOLIDATING` after acceptance PASS; this log does not declare the run closed.  
**Goal:** `inputs/goal-v001.md` — SHA-256 `E0F4450F6B899580D4B26ECD84950A0859C0C0C23C7B5D48D63671A8F89B70CE`.  
**Approved plan:** `plans/plan-v001.md` — SHA-256 `D08185226CDD9EA92B7B0C0618178D4E10F1E99FCA27D6AA06083C6BB689DFBA`.

## Outcome and decisions

Research recorded transferable patterns from Code - OSS, MarkText, and Zettlr in `research/prior-art-v001.md` (SHA-256 `5AE8E5496AD45F29086B60730C3459E1A18C2880564D687AF7C257EAD261D7A3`). The implementation applies scope-based control placement: app actions and a persistent `视图` menu in the header, Markdown filtering beside the file tree, and split/layout actions with document tabs. No upstream code or assets were copied.

Product commit: `d1187efe96003cb7eb402f655ca770221acacbe8` (parent `cfed5344460e666cf96465c4449499abd7823bb6`), containing the six approved product files: `src/App.tsx`, `src/App.css`, `src/App.test.tsx`, `e2e/ui-layout.spec.ts`, `e2e/p0-completion.spec.ts`, and `mdreader.exe`. The root executable is 6,554,624 bytes; SHA-256 `30193B2C734E5ED0C1869EF248CBE357797BF1EE7EAB56D8C65C44434A857555`.

The plan review passed, and the final step reviews for UI-01 through UI-05 passed. UI-04 reviews v001/v002 recorded localized execution issues and two correction cycles; review v003 passed. Final acceptance passed R1–R3 and authorized consolidation. Review records: plan `A77ACEE52C9CE6FFAC4117F18B74B1C2361B9C4FBD380AA422430766142475F0`; UI-01 `23EF1A787618EF52612126DF558B19C73F023E370CFBDC71734F85B486C01488`; UI-02 `52C6A6C27FB47EDE556A86521B8B655A76602FCFA540CC6F0979F180E7766A4A`; UI-03 `8DE0B1C924FD97028EB4C4C5ACF6740C3F5190F8703C5B33530E1BE8DFA7E7EC`; UI-04 v001 `FF3212235D34DC61F7954375CDF878F8F5F79EA7D748BE6C3DF16C360B502C0F`, v002 `EDE6897641EAD43C095857F0E9C07B225AAA2359D88837F990FE237ED4A09034`, v003 `D5ED8AE4CDB89305928AD9FB9F845DF5785295D3EC5E7DFB3A7F8B33529BFF6A`; UI-05 `4B59785CFCE54F73F34B3764CEDAD91FC33C60C0E8353C8AFC11363E04435F1F`; acceptance `041229DC27E6AD5100A2761C157EA1C900460370E3E7D15C3D52849EDC917CCC`.

Model action: `KEEP_CURRENT`; completed delegated assignments are recorded as requested `gpt-6-luna/max`, `ACCEPTED/MATCH`. Runtime model/effort telemetry is unavailable; record `RUNTIME_MODEL_UNOBSERVABLE`. No model upgrade or plan correction was made.

## Verification evidence

The independently reviewed UI-04 report is `evidence/UI-04/executor-report-v003.md`, SHA-256 `BFB62A4F828A4D7E6C7DFB696C7B4F04F5A4939EBDD9DF3720CF74E043428AB8`. Validation log filenames in the table are under `evidence/UI-04/`.

| Check | Result | Immutable evidence (SHA-256) |
|---|---|---|
| `npm run typecheck` | Exit 0 | `typecheck-v001.log` — `263261A60FCDF6049EFFDF530C999B0B8758108523105DAB26FD460660A75E86` |
| `npm test` | 36 files; 479 tests passed | `npm-test-elevated-v001.log` — `80715B43B274CF17671FA000419D14183AEB1EE61A5BACD91FE20450421E6E56` |
| Rust tests | 66 library + 2 binary + 9 filesystem passed | `test-rust-v001.log` — `57923C901A6512AC6FE493812AAD065E02C035F868971C91AD59E6AD9A48F762` |
| Final clean E2E | 82/82 passed | `test-e2e-final-elevated-v003.log` — `EDBD42F2E2B15D1C9765029D09EB74EF0461BC7F13A30500F53FB511958FAFF0` |
| Diagnostic E2E | 82/82 passed | `test-e2e-domstate-json-elevated-v003.log` — `2799EBF6C9D077D35F88F430F146AE97419AA60B74E4681B7C145025B3D35C2F` |
| `git diff --check` | Exit 0 | `diff-check-v003.log` — `4874FF6CFBF84B0CA59DFE75E79E78CD19667232441F3D538F32C2C7D2788DE4` |
| `npm run build:exe` | Succeeded; root executable refreshed | `build-exe-elevated-v003.log` — `FCF32C2623E1BDA8DABD56FFB5651FA4FE1A6CE4601DF2CBF1BFD3E24F6DF420` |

The normal-sandbox final E2E and executable build attempts returned `spawn EPERM`; authorized elevated retries succeeded. Their records are `test-e2e-final-normal-v003.log` (SHA-256 `14A3AF06F76C6A75E59214913189624585614474C6B5A4A8DA8BBF19FD88B6C0`) and `build-exe-v003.log` (SHA-256 `90C9BAC2BA1E7D354CA6B17005852010B7F0C13158573F93B421F757FB8DBBEA`).

UI-03 screenshots `evidence/UI-03/screenshots/ui-03-1024px-v001.png` (SHA-256 `3890C2A990A6FE741C05E747BBC522F607914B37C02A7755FDF17ADCCFA80463`) and `evidence/UI-03/screenshots/ui-03-800px-v001.png` (SHA-256 `9DD6F152CE423F062534B3ABB4FC52E294AD7444E5D050CA55CFA855ACCBF547`) were inspected. The app header meets the accepted reachability/no-overflow criteria. At 800px the formatting toolbar wraps into narrow rows.

## Preserved caveats and audit notes

- An earlier full KaTeX E2E capture failed 81/82 with `flaky: 0`; its cause is undetermined. Preserve it as a real unexplained failure: `katex-full-failure-v003.json`, SHA-256 `6095447A5D636D00039AAE4F48DA5B770DE992F96BD7161EB922B9C975155173`. Later diagnostic and final clean full-suite runs passed 82/82; do not label the earlier failure resolved or flaky.
- The cited VS Code UX overview link was unreachable in review and appears to have moved under `microsoft/vscode-docs`. Other cited source files support the design recommendation; no external code/assets were copied.
- UI-05 helper capture v001 contains Markdown escaping/control-byte defects and remains preserved for audit (SHA-256 `BF7D80B0B6C30CBA193A1CF53D05FBFFEC43537264E2FB591F37E314B92157D1`). Use corrected v002 as the canonical copy (SHA-256 `3C22EAB26C0E7E15B5D6FC7252AC1B5A331D39DC6B454E2C4D86A268F06C7848`).
- Accepted evidence, reviews, screenshots, state snapshots, and append-only events remain intact. See `cleanup-manifest-v001.md`; no files were removed.

## Event-ledger correction status (feedback cycle 4)

This section replaces the cycle-3 event-correction wording in this version. `final-log-v001.md`, `final-log-v002.md`, and all original event records remain preserved and unchanged. `events.jsonl` remains append-only and has not been compacted.

The historical records at events 23 (`input_revisions[3]`) and 27 (`input_revisions[2]`) still contain the original truncated 63-character digest ending `D46C`. The complete SHA-256 of `evidence/UI-02/ui02.diff-v001.patch` is `3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9`.

Event 70 is already appended as an attempted correction for events 23/27, but its own `input_revisions[2]` contains the mistyped digest `3F66A4F659F71EC26B39F921DD38AC28A0F53F32C2C7D2788DE4`. Event 72 records the correct complete patch reference and remains authoritative for resolving that event-70 field. Event 76 is malformed: its patch path/hash and state-v00075 path/hash are split across separate array entries, and it falsely claims event 72 was wrong. Event 83 explicitly clarifies that event 72 is correct and that event 76 is invalid; the malformed event is retained unchanged.

Events 77 and 78 are malformed dispatch attempts: event 77 stores space-joined lists as single references, and event 78 splits the state-v00077 path and digest. Event 83 supersedes their intended correction and records the complete state reference `state-v00077.json#sha256:A91870C7DE762EDADD0C98CFC5F36B8084688FBA6D02A799E01496753358CA71`. Events 79/80 contain parseable item-by-item dispatch data but are superseded as earlier dispatch records. Event 84 starts the current correction cycle.

The separate correction in event 68 for event 67 remains valid and resolves to `state-v00066.json#sha256:046C0E956563E532297543C7535CB160CF46E55B30DF91F56EFEBB7108ED76DD`.

Independent `reviews/consolidation-review-v002.md` returned **FAIL**, SHA-256 `BAFC04E399F5BC79A10D0371B52C3CFAAA04116F116624188AF08E33865D5848`. The versioned correction record is `evidence/event-reference-corrections-v002.md`, SHA-256 `8F883143332D9CEA13A5D303C17D94F0C467D9D6C8207F1ADCAB6C48B9D3C754`. The run remains `CONSOLIDATING`; the event log has not been compacted.
