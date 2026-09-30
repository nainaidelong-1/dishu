# Implementation plan v003

Status: PLAN_READY  
Goal: inputs/goal-v001.md; inputs/override-v001.md  
Research: research-v001.md
Revision reason: review-plan-v001.md requires storage-level bounds and explicit HTML export I/O; review-plan-v002.md requires enforceable native destination authorization. User explicitly allows Controller planning/implementation due unavailable new-agent capacity; existing independent Reviewer remains separate.  
Base revision: 827263b

## Objective and requirements

Deliver workspace full-text search, offline Mermaid preview, and PDF/standalone HTML export in the existing Windows Tauri 2 React Markdown reader. Preserve multi-root and multi-document state, unsaved drafts, undo history, source mapping, preview editing, file safety, and offline operation. Build and commit the self-contained root mdreader.exe.

| ID | Requirement | Step |
|---|---|---|
| R45 | Search readable files across all open roots, including unsaved open documents, with literal/case options, cancellation, bounds, snippets, line locations, and skipped-file reporting. | S1 |
| R46 | Render Mermaid offline and lazily; preserve editable source, source mapping, copy and double-click editing, and safe failure fallback. | S2 |
| R47 | Export the current document to standalone HTML and PDF with local images, math, fonts, Mermaid, and Chinese text. | S3 |
| R48 | Preserve other open buffers, editor history, source navigation, and preview edits. | S1–S3 |
| R49 | Keep file and render handling bounded, sanitized, offline, and explicit about cancel/overwrite/error behavior. | S1–S3 |
| R50 | Test, independently review, and commit every step; run full regressions and release the root executable. | S1–S4 |

## Ordered execution

### S1 — Full-text search UI and scanner

Scope: Add search UI and a scanner that recursively enumerates each loaded root via its StorageProvider. Search readable text candidates and overlay workspace.documents buffers so current unsaved text wins without duplicate disk matches. Support literal matching with a case-sensitive option, cancellation, and navigation to a hit by root/path/line/snippet/source range. Selecting a result must activate or reuse the existing document and select the match without replacing its editor state or undo history. Skip common generated/VCS directories (.git, node_modules, target, dist, build, .cache). Add a search-only bounded directory listing method to Memory/Tauri providers and a Rust command. Collect at most 1,001 entries to return at most 1,000 entries plus truncation flag, with an absolute command ceiling of 1,000. Stop traversal on total entry/directory ceilings as well as file count; do not use the unbounded tree listing in search. Existing tree and quick-open list APIs remain intact. Test the native collection cap and provider contract, large directory truncation, generated-folder skipping and cancellation. Suggested query bounds: 256 characters, 10,000 files, 1 MiB per file, 64 MiB total read, and 1,000 results; report truncation and skip counts with capped path examples.

Acceptance and evidence: Focused service/UI tests cover multiple roots, overlapping paths, unsaved-buffer precedence, literal/case modes, correct line and UTF-16 selection range, existing-document navigation, cancellation between async operations, bounds, skipped unreadable/binary files, and unchanged editor history. Headless UI test covers query, results, and navigation.

Risks/permissions: Candidate classification must include ordinary text/source files and exclude binary content. Limits must be visible to avoid suggesting a truncated scan is complete. User has authorized implementation and tests; no native UI is needed.

### S2 — Lazy local Mermaid rendering

Depends on S1. Add exact dependency @mermaid-js/tiny 12.0.0. Dynamically load only when a Mermaid fence exists; render after the sanitized Markdown pipeline in the DOM, outside the worker. Use fixed strict configuration and local bundled assets only. Replace only visual fence contents; preserve source range/edit attributes and copy/double-click source editing. On render failure, keep source visible and show a safe local error. Document Tiny limitations: mindmap, architecture, KaTeX rendering, lazy loading, and ELK.

Acceptance and evidence: Unit and headless preview tests cover lazy loading, common flowchart and sequence diagrams, source mapping/copy/edit, malformed and hostile input, safe fallback, and no remote requests. Confirm documents without Mermaid do not load the Mermaid chunk. Existing KaTeX remains responsible for math.

Risks/permissions: Mermaid 12 targets ES2024; verify compatibility in the bundled WebView and headless browser. Pin the exact version and review license/integrity in the lockfile. No CDN or runtime network is permitted.

### S3 — Current-document PDF and standalone HTML export

Depends on S2. Render a snapshot from the active document's current unsaved text, not the debounced preview. Reuse sanitized Markdown/KaTeX and completed Mermaid SVG; wait for render, document.fonts.ready, and image decode. Add a dedicated read_export_asset native command and corresponding export asset loader: accept only a registered workspace root and workspace-relative image path, resolve with existing traversal/symlink guards, allow existing image MIME types, read via a bounded stream (at most 8 MiB + 1 byte) and reject oversized files. Return bounded bytes plus MIME for conversion to a data URI. Memory/browser tests use local data image assets. Cap total image bytes at 32 MiB and refuse missing, unreadable or remote images. Test invalid root/path/MIME, symlink escape, size bounds and read failures. Inline local images as data URIs for HTML; embed stylesheet and all referenced KaTeX fonts, SVG, and CSS. Emit standalone UTF-8 HTML with no external scripts, remote subresources, or workspace-relative image references. Preserve Chinese text using Windows system CJK font fallback; disclose that system font availability affects cross-machine rendering.

Both HTML and PDF use the existing Tauri save picker with suggested .html/.pdf name, cancel before invoking destination writes/printing, and require explicit confirmation for overwrite. Use a native prepare_export_destination command which itself owns the save picker and overwrite confirmation, validates .html/.pdf extension and canonical existing parent, and returns an opaque, unguessable, single-use short-lived grant scoped to the calling window and format. Store the selected absolute path only in backend state; renderer destination paths are never accepted by write or print commands. Reject missing, expired, mismatched, reused or foreign-window grants. write_export_html accepts only that grant and bounded UTF-8 document, and atomically writes via temporary sibling + replace. Also revalidate destination identity/existence before replacing to reject changes after authorization. PDF printing likewise consumes only a PDF grant. Destination I/O is intentionally separate from workspace-relative StorageProvider.writeFile. Test successful HTML output, cancellation, overwrite refusal, extension/source guards, unauthorized/no-grant/expired/reused/foreign-window/mismatched grants, destination races, size bounds, errors, atomic replacement and temp cleanup. PDF: Use the existing Tauri save picker; cancel before invoking export and explicitly handle overwrite. Put a print-only snapshot in the current document and use print CSS to hide reader chrome. Call Windows WebView2 ICoreWebView2_7 PrintToPdf through Tauri with_webview; do not call window.print or open a second browser. Use backend-held authorized destination only. Print to a temporary sibling and replace the destination only after successful completion; surface native/timeout/write errors and preserve existing output on failure.

Acceptance and evidence: Headless browser tests verify latest unsaved text, Chinese, math, Mermaid, local images, print-only CSS, and standalone HTML with inline assets and no external subresources. Mock save picker and native print boundary for cancellation, overwrite, success/failure, timeout, and preservation of existing output. Rust tests cover temporary output and replacement/error cleanup. Compile the Windows COM adapter against the repository lock. Tests do not open native dialogs/windows or exercise a live WebView2 COM print callback; record this limitation and do not claim native end-to-end proof.

Risks/permissions: Tauri WebView/COM access is Windows-specific and main-thread-affine. Missing, oversized, or unreadable image assets must fail with a clear message, not silently produce broken exports. Native picker appears only after an explicit user export action; automated tests remain headless.

### S4 — Documentation, full regression, and release

Depends on S1–S3. Update requirements/decision/roadmap docs with R45–R47, remove delivered search/Mermaid/export work and already-implemented multi-root work from the remaining route, update README usage and limitations, and correct docs.test.ts so it reports only still-true gaps. Preserve disclosure that no live native COM/dialog test or AA certification is claimed.

Run npm run verify, npm run test:e2e headlessly, and npm run build:exe. Confirm the embedded-frontend check passes and the release executable SHA-256 matches root mdreader.exe. Commit docs, relevant test updates, and the tracked root executable as the S4 commit.

Acceptance and evidence: All commands pass; independent review checks documentation diffs, exact command results, embedded frontend, matching hashes, and root executable. Do not start or focus a foreground test/native window.

Risks/permissions: Root mdreader.exe is tracked. Headless checks do not prove OS picker behavior or actual WebView2 runtime printing. User authorized all tests and delivery of the executable; publishing/deployment is outside scope.

## Per-step gates

Run only one step at a time. User override inputs/override-v001.md authorizes Controller as Planner/Executor while existing independently dispatched Reviewer remains read-only; original model policy applies to that Reviewer, with Controller model/runtime not claimed. For each step, perform the listed relevant tests, record exact command/result and immutable source revision/diff evidence, obtain an independent read-only review, then commit only that step. Start the next step only after PASS. Repair and re-review failures within the current step. Repository AGENTS.md requires a commit for every change and passing tests/verification before delivery.

## Post-acceptance consolidation

After S1–S4 pass and independent acceptance review returns PASS, Controller (under the authorized role override) integrates final approved artifact/evidence references. Create immutable final-log-v001.md for significant milestones, decisions, reviews, checks, and limitations, plus cleanup-manifest-v001.md naming only redundant agent-generated scratch logs. Do not delete logs until independent consolidation review passes. Then remove only approved targets, create a cleanup receipt, and obtain a separate closure review by a different existing reviewer; assignment/runtime settings of inherited historic agents may be unobservable and must be disclosed under the override. Preserve state snapshots, event log through closure, plans, research, reviews, evidence, and products. Controller alone writes state/events and compacts the event log after closure.

No material user decision remains open. Dependencies, APIs, tests, and limits are resolved as routine implementation choices; exact implementation detail remains subject to review.




