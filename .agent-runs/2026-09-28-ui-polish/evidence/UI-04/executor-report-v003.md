# UI-04 correction execution report v003

**Outcome:** PASS. The stale tree/outline E2E locator fix remains the only test-source change from the UI-04 correction. Temporary KaTeX diagnostics were removed. Full E2E, diff check, and root executable build succeeded. No source change to `e2e/math.spec.ts`, no unrelated test changes, and no commit were made.

## KaTeX diagnosis

The failing KaTeX test was run in isolation with a JSON reporter and temporary browser diagnostics attached before navigation. In the isolated Edge run:

- `node_modules/katex/dist/katex.min.css`, `src/App.css`, and `rehype-katex.js` each returned HTTP 200.
- KaTeX Math Italic and Main Regular WOFF2 font requests returned HTTP 200; no matching request failures were recorded.
- The active `.katex` CSS rule matched and declared `font: 1.21em / 1.2 KaTeX_Main, "Times New Roman", serif`.
- Computed `fontFamily` was `KaTeX_Main, "Times New Roman", serif`.
- Target was connected to `HTMLDocument`; document and preview each contained one `.katex` node, with zero active-token nodes.

A full JSON-reporter E2E run then reproduced the earlier failure (81 passed / 1 failed). That failure payload recorded the same successful CSS and font responses and matching `.katex` font rule, but the target class was `katex md-source-active-token` and all four computed fields (`font`, `fontFamily`, `display`, `visibility`) were empty. That failed capture predated the connection-count probe, so it does not establish whether that target was detached. No CSS/product cause was established from that single capture.

A subsequent full JSON-reporter run with `isConnected` and DOM-count diagnostics passed 82/82. The target was connected, one document/preview `.katex` node existed, active-token count was zero, the same CSS/font requests returned 200, and computed `fontFamily` was correct. Temporary diagnostic listeners and DOM inspection were removed before the final validation.

## Final validation

| Command | Result |
|---|---|
| `npm run test:e2e` in normal sandbox | Environment restriction: `spawn EPERM` |
| `npm run test:e2e` with approved elevated execution, final files without diagnostic code | PASS, 82/82 in 2.3 min |
| `git diff --check` | PASS, exit 0; Git emitted CRLF-to-LF advisory for existing `src/App.css` and `src/App.tsx` working copies |
| `npm run build:exe` in normal sandbox | Environment restriction: Vite child process `spawn EPERM` |
| `npm run build:exe` with approved elevated execution | PASS, release executable built and copied to repository root |

## Root executable refresh

Before build, `mdreader.exe` was 6,554,112 bytes, last modified `2026-09-27 23:59:55.6635 +08:00`, SHA-256 `339866F68A8FA90226871718235F0149C11DBDB4D016C4EE0E32536F70262438`.

After build, `D:\桌面\md阅读器\mdreader.exe` is 6,554,624 bytes, last modified `2026-09-29 01:15:23.3279 +08:00`, SHA-256 `30193B2C734E5ED0C1869EF248CBE357797BF1EE7EAB56D8C65C44434A857555`. The size, modification time, and hash all changed; Tauri's copy script reported the same SHA-256.

## Artifact SHA-256

- `katex-diagnosis-normal-v003.log`: `D173E25EC08F9A2B1E7E427ECF02189C4B778544E0D210CBA338A8A089618119`
- `katex-diagnosis-elevated-v003.log`: `F3A44F04EDA4A43092507F2BE7451FA9704A1C30CCFB9E94E99091304C535348`
- `katex-diagnosis-json-v003.log`: `6BE2D8ADDC9354DE1CE402A9C9CBC67792C46CBB2606B1393AA934536A0DE6A2`
- `katex-css-diagnostics-isolated-v003.json`: `02018247FAC60C2635DB768FF3B01E1CF2373FD30AC36392354CAAB0D8F6B9B5`
- `katex-connection-isolated-v003.log`: `636993FAC4813859100F837E96B9A6175E15153F3614E196903443551B7723AF`
- `katex-dom-state-isolated-v003.json`: `6B919902E19E516993159338D010BA3F5AD694F09BFAC1D56E2451B926CF9716`
- `test-e2e-json-v003.log` (normal sandbox EPERM): `ADBF5C159595377842623F46F5770639218F44177A140B9C42F7C6F0BAF69B77`
- `test-e2e-json-elevated-v003.log` (81/82 diagnostic failure): `915F80C848E8ECE69598DFBB396930A15AEAB2959716FFE45B913B2955F167F2`
- `katex-full-failure-v003.json`: `6095447A5D636D00039AAE4F48DA5B770DE992F96BD7161EB922B9C975155173`
- `test-e2e-domstate-json-elevated-v003.log` (82/82 with diagnostics): `2799EBF6C9D077D35F88F430F146AE97419AA60B74E4681B7C145025B3D35C2F`
- `katex-dom-state-full-v003.json`: `9CF9452E260B5CF64806EA00A79BB52403EEC060DD3079EFC75C91D6C2FABC00`
- `test-e2e-final-normal-v003.log` (normal sandbox EPERM): `14A3AF06F76C6A75E59214913189624585614474C6B5A4A8DA8BBF19FD88B6C0`
- `test-e2e-final-elevated-v003.log` (82/82 final): `EDBD42F2E2B15D1C9765029D09EB74EF0461BC7F13A30500F53FB511958FAFF0`
- `diff-check-v003.log`: `4874FF6CFBF84B0CA59DFE75E79E78CD19667232441F3D538F32C2C7D2788DE4`
- `build-exe-v003.log` (normal sandbox EPERM): `90C9BAC2BA1E7D354CA6B17005852010B7F0C13158573F93B421F757FB8DBBEA`
- `build-exe-elevated-v003.log`: `FCF32C2623E1BDA8DABD56FFB5651FA4FE1A6CE4601DF2CBF1BFD3E24F6DF420`
- `exe-metadata-prebuild-v003.log`: `9CADB900DB99AA7CD0EB123F4AA851CC4EA49F9A71AA7F78D3340077C870D795`
- `exe-metadata-postbuild-v003.log`: `4EE14C37C6520C39EF93587C9A1C61A08857C41DDE51C0D885970E32980F4FFA`
- `p0-locator-correction-v003.patch`: `730D8EB19DB2353F35A9903D906E20A785B368D805A482A0F895C913B3020E51`

All files are under `.agent-runs/2026-09-28-ui-polish/evidence/UI-04/`.
