import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const run = '.agent-runs/2026-10-01-reading-library/';
const hash = data => createHash('sha256').update(data).digest('hex');
const check = filename => {
  const data = fs.readFileSync(filename);
  const result = spawnSync(path.resolve(filename), ['--verify-embedded-frontend'], {
    cwd: process.cwd(), windowsHide: true, timeout: 5000, encoding: 'utf8',
  });
  if (result.error || result.status !== 0) throw new Error(`Configuration check failed: ${filename}: ${result.error?.message ?? result.status}`);
  return { path: filename, bytes: data.length, sha256: hash(data), configurationExitCode: result.status };
};
const root = check('mdreader.exe');
const release = check('src-tauri/target/release/mdreader.exe');
if (root.sha256 !== release.sha256) throw new Error('Root/release executable mismatch');
const artifacts = [];
function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = `${directory}/${entry.name}`;
    if (entry.isDirectory()) collect(name);
    else { const data = fs.readFileSync(name); artifacts.push({ path: name, bytes: data.length, sha256: hash(data) }); }
  }
}
collect('dist');
const record = { root, release, dist: artifacts, nativeGuiStarted: false, desktopInputSent: false,
  scope: 'The dedicated parameter exits before instance forwarding or WebView initialization; this confirms release configuration, not native GUI behavior.' };
fs.writeFileSync(run + 'release-identity-v001.json', JSON.stringify(record, null, 2) + '\n');
console.log(JSON.stringify({ root, release, distFiles: artifacts.length, nativeGuiStarted: false, desktopInputSent: false }, null, 2));
