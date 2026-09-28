# UI-03 Executor Evidence v001

**Step:** UI-03 — browser viewport, action, and drag regression.  
**Baseline:** `cfed5344460e666cf96465c4449499abd7823bb6`  
**UI source:** unchanged during UI-03. Added one Playwright spec.

## Immutable artifacts

- Playwright spec snapshot: `evidence/UI-03/ui-layout.spec-v001.ts` — SHA-256 `78C9F782EACD0338D43294719E606E240C5ABF1668E9AD5CBA436F062139E460`.
- 1024px screenshot: `evidence/UI-03/screenshots/ui-03-1024px-v001.png` — 1024×900, 116,526 bytes, SHA-256 `3890C2A990A6FE741C05E747BBC522F607914B37C02A7755FDF17ADCCFA80463`.
- 800px screenshot: `evidence/UI-03/screenshots/ui-03-800px-v001.png` — 800×900, 116,698 bytes, SHA-256 `9DD6F152CE423F062534B3ABB4FC52E294AD7444E5D050CA55CFA855ACCBF547`.

## Verification

- `npm run test:e2e -- e2e/ui-layout.spec.ts` — 4 passed.
- `npm run test:e2e -- e2e/ui-layout.spec.ts e2e/document-tabs.spec.ts` — 12 passed in 18.7 seconds. This includes tab ordering, drag-to-split, and live drag preview regression coverage.
- Browser measurements: at both 1024px and 800px viewport widths, `.app-header` was 52px high and one row. Header and document `scrollWidth` matched their available viewport/container widths; no horizontal overflow was observed. Required app actions were visible and reachable at 800px.
- Both screenshots were inspected and show the loaded sample workspace with `README.md` in the actual app.
- `git diff --check` — passed.
- Initial run failures were test assertion mistakes (row grouping by top edge and `.txt` visibility under the default Markdown filter); the assertions were corrected without changing UI source, and the targeted runs above passed.
- Playwright required an authorized escalated retry after the sandbox returned Windows `spawn EPERM`.

## Change scope

- Added `e2e/ui-layout.spec.ts`; no UI source changes.
- Runtime model telemetry is unavailable; accepted assignment policy was `gpt-6-luna/max`.
