import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(process.cwd(), '.agent-runs/2026-10-11-final-acceptance');
const statePath = resolve(root, 'state-v0012.json');
const eventsPath = resolve(root, 'events.jsonl');
const state = JSON.parse(await readFile(statePath, 'utf8'));
const existing = (await readFile(eventsPath, 'utf8')).trimEnd().split(/\r?\n/);
const lastSequence = JSON.parse(existing.at(-1)).sequence;
if (lastSequence !== 12 || state.latest_event_sequence !== 12) {
  throw new Error(`Ledger advanced unexpectedly: last=${lastSequence}, state=${state.latest_event_sequence}`);
}

const now = () => new Date().toISOString();
const makeEvent = (sequence, event, actor, from_status, to_status, options = {}) => ({
  sequence,
  snapshot_revision: sequence,
  timestamp: now(),
  event,
  actor,
  from_status,
  to_status,
  plan_revision: 2,
  step_id: options.step_id ?? 'S1',
  feedback_cycle: 1,
  verdict: options.verdict ?? null,
  finding_refs: options.finding_refs ?? [],
  artifact_refs: options.artifact_refs ?? [],
  input_revisions: options.input_revisions ?? [],
  evidence_refs: options.evidence_refs ?? [],
  delegation_method: options.delegation_method ?? 'controller',
  tool_outcome: options.tool_outcome ?? 'recorded',
  requested_model: options.requested_model ?? null,
  requested_reasoning_effort: options.requested_reasoning_effort ?? null,
  assignment_status: options.assignment_status ?? null,
  policy_match: options.policy_match ?? null,
  assigned_model: options.assigned_model ?? null,
  assigned_reasoning_effort: options.assigned_reasoning_effort ?? null,
  runtime_reported_model: null,
  runtime_reported_reasoning_effort: null,
  runtime_observability: 'UNAVAILABLE',
  notes: options.notes ?? '',
});

const sharedInputs = [
  'inputs/goal-v001.md',
  'plans/plan-v002.md#v002',
  'reviews/plan-review-v002.md#v002',
  '1c1a23667f18abb0e6b4dd22b2fec7c347eb2f0f',
];
const events = [
  makeEvent(13, 'S1_REVIEW_V002_DISPATCHED', '/root', 'EXECUTION_REVIEW', 'EXECUTION_REVIEW', {
    finding_refs: ['evidence/s1-artifact-side-effects-v002.md#结论'],
    artifact_refs: ['evidence/s1-commands-v001.md#v001', 'evidence/s1-artifact-side-effects-v002.md#v002'],
    input_revisions: [...sharedInputs, 'evidence/recover-retained-manifests-v001.mjs#v001'],
    delegation_method: 'collaboration.followup_task', requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max',
    assignment_status: 'ACCEPTED', policy_match: 'MATCH', assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '按独立 Reviewer 对更正后的测试副作用重新审查 S1；重点区分应用测试通过与历史 PNG 损失。',
  }),
  makeEvent(14, 'S2_AUDIT_DISPATCHED', '/root', 'EXECUTION_REVIEW', 'EXECUTION_REVIEW', {
    step_id: 'S2', artifact_refs: ['plans/plan-v002.md#v002'], input_revisions: sharedInputs,
    delegation_method: 'collaboration.spawn_agent', requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max',
    assignment_status: 'ACCEPTED', policy_match: 'MATCH', assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '开始只读预审；S2 最终结论仍等待 S1 Review PASS。禁止修改源码、启动 UI 或安装器。',
  }),
  makeEvent(15, 'S2_INDEPENDENT_REVIEW_DISPATCHED', '/root', 'EXECUTION_REVIEW', 'EXECUTION_REVIEW', {
    step_id: 'S2', artifact_refs: ['plans/plan-v002.md#v002'], input_revisions: sharedInputs,
    delegation_method: 'collaboration.spawn_agent', requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max',
    assignment_status: 'ACCEPTED', policy_match: 'MATCH', assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '独立核查 S2 结论及行号；结论待审计执行者报告就绪后形成。',
  }),
  makeEvent(16, 'S1_REVIEW_V002_RETURNED', '/root/final_plan_reviewer', 'EXECUTION_REVIEW', 'EXECUTION_REVIEW', {
    verdict: 'PASS',
    finding_refs: ['evidence/s1-artifact-side-effects-v002.md#corrective-finding'],
    artifact_refs: ['reviews/S1-review-v002.md#v002', 'evidence/s1-artifact-side-effects-v002.md#v002'],
    input_revisions: [...sharedInputs, 'evidence/s1-artifact-side-effects-v002.md#v002'],
    evidence_refs: ['evidence/s1-commands-v001.md#verification-results', 'evidence/s1-artifact-side-effects-v002.md#恢复核验'],
    delegation_method: 'collaboration.followup_task', tool_outcome: 'independent S1 review PASS with LOCAL_EXECUTION_DEFECT concern',
    requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max', assignment_status: 'ACCEPTED', policy_match: 'MATCH',
    assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: 'Reviewer 确认测试、构建通过；manifest 已逐份恢复；旧 PNG 损失仍是历史审计证据问题，不代表应用功能失败。',
  }),
];

for (const event of events) {
  await appendFile(eventsPath, `${JSON.stringify(event)}\n`, 'utf8');
  state.revision = event.sequence;
  state.latest_event_sequence = event.sequence;
  state.updated_at = event.timestamp;
  if (event.sequence === 13 || event.sequence === 14 || event.sequence === 15) {
    state.model_policy.dispatches.push({
      role: event.sequence === 14 ? 'Executor' : 'Reviewer',
      cycle: 1,
      requested_model: event.requested_model,
      requested_reasoning_effort: event.requested_reasoning_effort,
      assigned_model: event.assigned_model,
      assigned_reasoning_effort: event.assigned_reasoning_effort,
      assignment_status: event.assignment_status,
      policy_match: event.policy_match,
      delegation_method: event.delegation_method,
      tool_outcome: event.event,
      runtime_reported_model: null,
      runtime_reported_reasoning_effort: null,
      runtime_observability: 'UNAVAILABLE',
      model_decision: 'KEEP_CURRENT',
    });
  }
  if (event.sequence === 16) {
    state.run_status = 'EXECUTING';
    state.steps.find(step => step.id === 'S1').status = 'PASS';
    state.steps.find(step => step.id === 'S1').review_records = ['reviews/S1-review-v002.md'];
    state.steps.find(step => step.id === 'S1').artifact_refs = [
      ...new Set([...state.steps.find(step => step.id === 'S1').artifact_refs, 'evidence/s1-artifact-side-effects-v002.md', 'reviews/S1-review-v002.md']),
    ];
    state.steps.find(step => step.id === 'S2').status = 'IN_PROGRESS';
    state.steps.find(step => step.id === 'S2').depends_on = ['S1:PASS'];
  }
  const filename = `state-v${String(event.sequence).padStart(4, '0')}.json`;
  await writeFile(resolve(root, filename), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

console.log(`Appended events ${events[0].sequence}-${events.at(-1).sequence} and snapshots state-v0013..state-v0016`);
