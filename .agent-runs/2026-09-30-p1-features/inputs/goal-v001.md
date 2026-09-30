# User goal and constraints

User accepted the recommended direction: workspace full-text search → Mermaid → PDF/HTML export.

- Implement each feature and integrate with current multi-root / multi-document reader.
- Preserve unsaved drafts, undo history, source mapping, preview edits, file safety and offline use.
- AGENTS.md requires relevant tests and a commit for each completed change.
- Prefer headless/background checks; do not open or focus native test windows during normal work.
- Do not use Computer Use, force-close user applications, clean caches, or publish changes.
- Deliver the self-contained executable at D:/桌面/md阅读器/mdreader.exe.
- Investigation and routine implementation/dependency choices are authorized by this development request.
- Current base commit is 827263b; initial working tree clean.
- Controller is sole state/event writer. Planner may research and write plan only before approval.
- Model policy: all roles gpt-6-luna/max unless reviewer-directed Planner upgrade at correction cycle >=4. Runtime telemetry unavailable.
