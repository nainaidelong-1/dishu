# S1 verification v002

Base8d4104eff9dfda3cbe01898cbb7a9d489ebab9fe; source tree11ad2d259d709dc7f5834d85a4b0f65dc909c433; source-v003.patch SHA2560ec8ad76c7efe07999fa05fe82a6d4adf00ee08e47da234514ab8eab4cd3f267.
Repair: rely on provider's bounded original-byte read, preserving the pre-read I/O budget reservation, and remove decoded UTF8/raw-byte comparison. Added service mock GBK/UTF16 expansion and native GBK+UTF16 BOM regression cases.

All final frozen-source commands exited0. Raw versioned logs adjacent:
- npm run typecheck: typecheck-v002.txt
- npm run test -- --maxWorkers=4: frontend-v002.txt, 613tests/48files passed,105.28s
- cargo test --manifest-path src-tauri/Cargo.toml: rust-v002.txt,69lib+2bin+9FS=80tests passed
- npm run test:e2e -- e2e/workspace-search.spec.ts --workers=2: edge-v002.txt,3headlessEdge tests passed,30.8s

No native windows/pickers/ComputerUse. No product source edits followed these checks. RootEXE deferredtoS4. FullremainingE2E/release regression remains S4 criterion.

