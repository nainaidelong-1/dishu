// Read-only structural verification of the preserved workflow and product identities.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const run = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(run, '../..');
const parse = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const names = fs.readdirSync(run).filter(n => /^state-v\d{4}\.json$/.test(n)).sort();
const states = names.map(n => parse(path.join(run, n)));
const events = fs.readFileSync(path.join(run, 'events.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
assert.equal(states.length, events.length, 'Every transition has a snapshot and event');
states.forEach((s, i) => {
  assert.equal(s.revision, i + 1);
  assert.equal(events[i].sequence, i + 1);
  assert.equal(events[i].snapshot_revision, s.revision);
  assert.equal(s.latest_event_sequence, events[i].sequence);
  assert.ok(s.feedback_cycles.used <= s.feedback_cycles.limit);
});
const state = states.at(-1);
for (const [ref, digest] of [[state.consolidation.final_log_ref, state.consolidation.artifact_digests.final_log], [state.consolidation.cleanup_manifest_ref, state.consolidation.artifact_digests.cleanup_manifest]]) {
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(run, ref))).digest('hex'), digest, `Current consolidation digest: ${ref}`);
}
assert.equal(state.plan.status, 'APPROVED');
for (const step of state.steps) {
  assert.equal(step.status, 'APPROVED', step.id);
  assert.equal(step.review_records.at(-1).status, 'PASS', step.id);
  const tree = execFileSync('git', ['rev-parse', `${step.source_revision.head}^{tree}`], { cwd: repo, encoding: 'utf8', windowsHide: true }).trim();
  assert.equal(tree, step.source_revision.tree, `${step.id} reviewed tree equals committed tree`);
  for (const ref of [...step.artifact_refs, ...step.evidence, step.review_records.at(-1).record_ref]) {
    assert.ok(fs.existsSync(path.join(run, ref)), `${step.id}: ${ref}`);
  }
  const patch = `${path.relative(repo, run).replaceAll('\\', '/')}/${step.source_revision.diff_ref}`;
  assert.deepEqual(fs.readFileSync(path.join(repo, patch)), execFileSync('git', ['show', `:${patch}`], { cwd: repo, windowsHide: true }), `${step.id} frozen patch must survive Git unchanged`);
}
const trackedRunFiles = execFileSync('git', ['ls-files', '-z', '--', path.relative(repo, run)], { cwd: repo, windowsHide: true }).toString().split('\0').filter(Boolean);
for (const file of trackedRunFiles) assert.deepEqual(fs.readFileSync(path.join(repo, file)), execFileSync('git', ['show', `:${file}`], { cwd: repo, windowsHide: true }), `Immutable run bytes: ${file}`);
const identity = parse(path.join(run, 'evidence/S4/exe-identity-v001.json'));
const exe = fs.readFileSync(path.join(repo, 'mdreader.exe'));
assert.equal(exe.length, identity.Bytes);
assert.equal(createHash('sha256').update(exe).digest('hex'), identity.Sha256);
assert.equal(identity.Sha256, identity.ReleaseSha256);
const embedded = parse(path.join(run, 'evidence/S4/embedded-v001.txt'));
assert.equal(embedded.exit, 0);
assert.equal(embedded.gui, false);
for (const stage of ['acceptance', 'consolidation', 'closure']) {
  const record = state.final_reviews[stage];
  if (record.status === 'PASS') assert.ok(fs.existsSync(path.join(run, record.record_ref)));
}
if (process.argv.includes('--complete')) {
  assert.equal(state.run_status, 'COMPLETE');
  for (const stage of ['acceptance', 'consolidation', 'closure']) assert.equal(state.final_reviews[stage].status, 'PASS');
  assert.ok(fs.existsSync(path.join(run, state.consolidation.final_log_ref)));
  assert.ok(fs.existsSync(path.join(run, state.consolidation.cleanup_manifest_ref)));
  assert.ok(fs.existsSync(path.join(run, state.consolidation.cleanup_receipt_ref)));
}
console.log(JSON.stringify({ snapshots: states.length, events: events.length, productSteps: 4, budgetUsed: state.feedback_cycles.used, budgetLimit: state.feedback_cycles.limit, final: state.run_status, completeMode: process.argv.includes('--complete'), exeSha256: identity.Sha256, result: 'PASS' }, null, 2));
