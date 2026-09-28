# Event Reference Corrections v001

This evidence record documents two truncated historical SHA-256 references. The append-only `events.jsonl` entries remain unchanged; corrections are recorded here and are to be appended by the Controller as separate events.

| Event sequence | Field | Original reference in `events.jsonl` | Corrected reference |
|---:|---|---|---|
| 23 | `input_revisions[3]` | `evidence/UI-02/ui02.diff-v001.patch#sha256:3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C` | `evidence/UI-02/ui02.diff-v001.patch#sha256:3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9` |
| 27 | `input_revisions[2]` | `evidence/UI-02/ui02.diff-v001.patch#sha256:3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C` | `evidence/UI-02/ui02.diff-v001.patch#sha256:3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9` |

The original value has 63 hexadecimal characters. The complete SHA-256 has 64 hexadecimal characters. It was recomputed from `evidence/UI-02/ui02.diff-v001.patch`; the file's SHA-256 is `3F66A4F659F71EC26B39F921DD38AC28A18CDC81F23C98063D4FA853589D46C9`.
