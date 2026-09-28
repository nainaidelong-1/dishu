# UI-05 Commit Evidence v002

**Executor status:** STEP_DONE  
**Commit:** `d1187efe96003cb7eb402f655ca770221acacbe8`  
**Parent:** `cfed5344460e666cf96465c4449499abd7823bb6`

The focused commit contains exactly these six approved product files:

- `src/App.tsx`
- `src/App.css`
- `src/App.test.tsx`
- `e2e/ui-layout.spec.ts`
- `e2e/p0-completion.spec.ts`
- `mdreader.exe`

Observed `git show --stat --oneline --summary` output:

```text
d1187ef 改进阅读器界面控件分组
 e2e/p0-completion.spec.ts |   9 ++-
 e2e/ui-layout.spec.ts     | 159 ++++++++++++++++++++++++++++++++++++++++++++++
 mdreader.exe              | Bin 6554112 -> 6554624 bytes
 src/App.css               | 127 ++++++++++++++++++++++++++++++++----
 src/App.test.tsx          | 127 ++++++++++++++++++++++++++++++++++--
 src/App.tsx               | 148 ++++++++++++++++++++++++++++++------------
 6 files changed, 511 insertions(+), 59 deletions(-)
 create mode 100644 e2e/ui-layout.spec.ts
```

The Executor reported post-commit `git status --short` as:

```text
?? .agent-runs/
```

No product files were left uncommitted. UI-04 had already run and passed the full verification suite against the implementation before this commit; UI-05 was limited to making the authorized local commit, so no tests or builds were rerun here. The root executable SHA-256 is `30193B2C734E5ED0C1869EF248CBE357797BF1EE7EAB56D8C65C44434A857555` as independently verified in UI-04 review v003.

This controller-generated version corrects formatting defects in `executor-evidence-v001.md`; v001 is retained unchanged for audit history and is not the canonical evidence copy.