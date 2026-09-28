# Event Reference Corrections v002

This version supersedes the prospective wording in `event-reference-corrections-v001.md` while preserving v001 as historical evidence. `events.jsonl` remains append-only: no historical event has been rewritten, and the ledger has not been compacted.

## Historical UI-02 patch reference

Events 23 (`input_revisions[3]`) and 27 (`input_revisions[2]`) each contain the same truncated 63-character digest ending `D46C`. The preserved patch `evidence/UI-02/ui02.diff-v001.patch` verifies to the complete SHA-256 `3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9`.

Event 70 appended a correction for the historical references, but its own `input_revisions[2]` contains a mistyped digest: `3F66A4F659F71EC26B39F921DD38AC28A0F53F32C2C7D2788DE4`. Event 72 subsequently recorded the correct complete patch reference and is authoritative for resolving `event70.input_revisions[2]`. Event 72's correction is valid and is not superseded by event 76.

## Invalid correction and dispatch attempts

- Event 76 is malformed. Its artifact and input arrays split the patch path from its digest into separate entries, and likewise split the `state-v00075.json` path from its digest. It also falsely claims that event 72's correction was mistaken. Preserve event 76 as an invalid historical attempt; event 83 explicitly clarifies that event 72 is correct and remains authoritative.
- Events 77 and 78 are malformed dispatch/correction attempts. Event 77 space-joins multiple intended references into single array entries. Event 78 splits the `state-v00077.json` path and digest into separate entries. Event 83 records the valid full state reference as `state-v00077.json#sha256:A91870C7DE762EDADD0C98CFC5F36B8084688FBA6D02A799E01496753358CA71` and clarifies that events 77–78 remain preserved as invalid attempts.
- Events 79 and 80 contain parseable, item-by-item dispatch data, but are superseded as earlier dispatch records. Event 84 starts the current correction cycle.

## Review and audit status

Independent `reviews/consolidation-review-v002.md` returned **FAIL** (SHA-256 `BAFC04E399F5BC79A10D0371B52C3CFAAA04116F116624188AF08E33865D5848`) for stale future-tense wording and the malformed references described above. Controller event 83 records the append-only clarification; event 84 starts the follow-up correction cycle. The run remains `CONSOLIDATING`. The event ledger and all prior correction records remain intact and uncompacted.
