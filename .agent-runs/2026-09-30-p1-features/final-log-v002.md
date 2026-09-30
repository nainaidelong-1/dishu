# Canonical log v002 — archive retention addendum

This supersedes final-log-v001.md as the current workflow log; v001 remains preserved as the full product/evidence record. Product scope, four approved commits/trees, test counts, EXE identity, user authorization and native testing limits remain exactly those in v001. No application source or root EXE changed.

After closure v001 and archive commit 5dbb4af8bdf950e0a8f8fe4d156e632dd0507176, Controller independently compared frozen patch disk SHA with Git blob. S1–S3 and canonical logs matched; S4 patch did not: original/disk 2314c6131c542c4e548770d08cf6eca9a5eae3953ae38c5c1f5fe8acf869dcd6, normalized Git blob 34533090f587a69e515c0e776cfc3afb73b721889d6d6410e6fcf7b21832c182. Repository LF conversion changed the audit bytes, so state v0046 completion was reopened for retention repair. Correction cycle5/8 records this execution defect; no earlier immutable snapshot/report is rewritten.

Repair: run-local .gitattributes '* -text' preserves exact bytes for this audit folder only. Restage unchanged original evidence so Git stores the reviewed original hashes. validate-run.mjs additionally compares each frozen patch's disk and index blob, and checks all tracked run files' exact disk/index byte equality; this allows verification before commit. Product trees remain unchanged. No deletes/moves/cache cleanup/process/window actions.

Required follow-up: new independent consolidation review v002 of this addendum, attribute rule and integrity test; preserve empty manifest, new empty cleanup receipt; different closure reviewer v002; complete-mode structure/byte check and correction commit. Acceptance and S1–S4 reviews remain valid because product sources are unchanged. Final-log-v001.md and its previous reviews remain historical, not current terminal claims. Model/runtime limitations and explicit override persist unchanged.

