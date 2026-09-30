# S2 verification v002

Base0045ea8; frozen tree29aef40f2f145cabcaa839a8ce3f083f365db5dc. source-v002.patch SHA25690a2339949c74936568725798443fec80c3940bf808219138ccf8543b445fa15.

Repair decodes CSS single-character escapes after hex and line-continuation decoding before any Mermaid render. New unit covers u\\rl, escaped letters, comments, continuation and protocol-relative paint URLs; production browser case rejects such source before loader and records no remote requests.

Frozen-source commands all exited0: npm run typecheck; npm run test -- --maxWorkers=4 (622tests/49files,92.80s); npm run build; npx playwright test --config playwright.release.config.ts e2e/mermaid.spec.ts --workers=2 (4passed,24.0s). Adjacent raw logs typecheck-v002.txt frontend-v002.txt build-v002.txt release-edge-v002.txt. Native source unchanged; root EXE deferred S4; no native windows/dialogs/COM callbacks or foreground use.

