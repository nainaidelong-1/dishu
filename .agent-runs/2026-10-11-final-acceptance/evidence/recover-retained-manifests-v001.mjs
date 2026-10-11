import { createHash } from 'node:crypto';
import { readFile, writeFile, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const repo = process.cwd();
const logPath = resolve(repo, '.agent-runs/2026-10-03-ui-design-refinement/evidence/s02-playwright-v001.log');
const manifestDir = resolve(repo, 'output/playwright/s02/manifest');
const expected = {
  dark: { bytes: 931, sha256: '19d6e558e3c888def6b705e2559cef4c9c1e149662a8586f9cd919e9a47b4562' },
  light: { bytes: 934, sha256: '6335ea4fb280d69560c79afd57e59fd4d1b329ca763bb507f3272b25e724eecd' },
  warm: { bytes: 931, sha256: 'fe7ee385e0f91ea9b0b40ae72a86b15dec24c113f785c9fc0a7980eba13d983a' },
  white: { bytes: 934, sha256: '4b795ec5e652cc8d460ad8a440ee3a1ca3724e232342553e9aad4f4a732b164e' },
};

const log = await readFile(logPath, 'utf8');
const records = new Map();
for (const line of log.split(/\r?\n/)) {
  if (!line.startsWith('S02_M2_TEXT ')) continue;
  const record = JSON.parse(line.slice('S02_M2_TEXT '.length));
  const theme = record?.screenshot?.theme;
  if (theme in expected && record?.screenshot?.case === `workspace-${theme}`) {
    records.set(theme, record.screenshot);
  }
}

const artifacts = [];
for (const [theme, criteria] of Object.entries(expected)) {
  const screenshot = records.get(theme);
  if (!screenshot) throw new Error(`Missing exact retained log record for ${theme}`);
  // The historical source revision value was not recorded in the emitted log.
  // UNRECORDED is the deterministic sentinel that reproduces the indexed bytes.
  screenshot.sourceBaseRevision = 'UNRECORDED';
  const data = Buffer.from(JSON.stringify(screenshot, null, 2), 'utf8');
  const sha256 = createHash('sha256').update(data).digest('hex');
  if (data.length !== criteria.bytes || sha256 !== criteria.sha256) {
    throw new Error(`${theme} reconstruction mismatch: ${data.length} bytes, ${sha256}`);
  }
  const destination = resolve(manifestDir, `workspace-${theme}.json`);
  if (!destination.startsWith(manifestDir + sep)) throw new Error(`Unsafe destination: ${destination}`);
  await access(destination);
  artifacts.push({ theme, destination, data, bytes: data.length, sha256 });
}

// All four reconstructions match the historical byte inventory before any write.
for (const artifact of artifacts) await writeFile(artifact.destination, artifact.data);
for (const artifact of artifacts) {
  const actual = await readFile(artifact.destination);
  const sha256 = createHash('sha256').update(actual).digest('hex');
  if (actual.length !== artifact.bytes || sha256 !== artifact.sha256) {
    throw new Error(`${artifact.theme} post-write verification failed`);
  }
  console.log(`${artifact.theme}: ${actual.length} bytes sha256=${sha256} path=${artifact.destination}`);
}
