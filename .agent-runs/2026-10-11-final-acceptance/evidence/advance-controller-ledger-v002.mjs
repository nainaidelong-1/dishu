import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(process.cwd(), '.agent-runs/2026-10-11-final-acceptance');
const state = JSON.parse(await readFile(resolve(root, 'state-v0016.json'), 'utf8'));
const eventsPath = resolve(root, 'events.jsonl');
const existing = (await readFile(eventsPath, 'utf8')).trimEnd().split(/\r?\n/);
const lastSequence = JSON.parse(existing.at(-1)).sequence;
if (lastSequence !== 16 || state.latest_event_sequence !== 16) {
  throw new Error(`Ledger advanced unexpectedly: last=${lastSequence}, state=${state.latest_event_sequence}`);
}

const now = () => new Date().toISOString();
const make = (sequence, event, actor, from_status, to_status, opts = {}) => ({
  sequence,
  snapshot_revision: sequence,
  timestamp: now(),
  event,
  actor,
  from_status,
  to_status,
  plan_revision: 2,
  step_id: opts.step_id ?? 'S2',
  feedback_cycle: 1,
  verdict: opts.verdict ?? null,
  finding_refs: opts.finding_refs ?? [],
  artifact_refs: opts.artifact_refs ?? [],
  input_revisions: opts.input_revisions ?? [],
  evidence_refs: opts.evidence_refs ?? [],
  delegation_method: opts.delegation_method ?? 'controller',
  tool_outcome: opts.tool_outcome ?? 'recorded',
  requested_model: opts.requested_model ?? null,
  requested_reasoning_effort: opts.requested_reasoning_effort ?? null,
  assignment_status: opts.assignment_status ?? null,
  policy_match: opts.policy_match ?? null,
  assigned_model: opts.assigned_model ?? null,
  assigned_reasoning_effort: opts.assigned_reasoning_effort ?? null,
  runtime_reported_model: null,
  runtime_reported_reasoning_effort: null,
  runtime_observability: 'UNAVAILABLE',
  notes: opts.notes ?? '',
});
const baseInputs = ['inputs/goal-v001.md', 'plans/plan-v002.md#v002', '1c1a23667f18abb0e6b4dd22b2fec7c347eb2f0f'];
const events = [
  make(17, 'S2_AUDIT_RETURNED', '/root/final_s2_audit', 'EXECUTING', 'EXECUTION_REVIEW', {
    verdict: 'STEP_DONE',
    artifact_refs: ['evidence/s2-audit-v001.md#v001'],
    input_revisions: [...baseInputs, 'reviews/S1-review-v002.md#PASS', 'research/prior-art-v001.md#v001'],
    evidence_refs: ['evidence/s2-audit-v001.md#确证缺陷', 'evidence/s2-audit-v001.md#可新增功能建议'],
    delegation_method: 'collaboration.spawn_agent', tool_outcome: 'read-only audit complete; no source modifications',
    requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max', assignment_status: 'ACCEPTED', policy_match: 'MATCH',
    assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '发现一项发布文档过期问题；无新增代码缺陷确认；提出用户论文场景功能建议。',
  }),
  make(18, 'S2_REVIEWER_ACCEPTED', '/root', 'EXECUTION_REVIEW', 'EXECUTION_REVIEW', {
    artifact_refs: ['evidence/s2-audit-v001.md#v001'], input_revisions: [...baseInputs, 'evidence/s2-audit-v001.md#v001'],
    delegation_method: 'collaboration.spawn_agent', tool_outcome: 'accepted agent /root/final_s2_reviewer',
    requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max', assignment_status: 'ACCEPTED', policy_match: 'MATCH',
    assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '独立核查 S2 的证据行号、现有功能和建议优先级。',
  }),
  make(19, 'S2_REVIEW_RETURNED', '/root/final_s2_reviewer', 'EXECUTION_REVIEW', 'FINAL_REVIEW', {
    verdict: 'PASS', finding_refs: ['evidence/s2-audit-v001.md#D-01'],
    artifact_refs: ['reviews/S2-review-v001.md#PASS', 'evidence/s2-audit-v001.md#v001'],
    input_revisions: [...baseInputs, 'evidence/s2-audit-v001.md#v001'],
    evidence_refs: ['reviews/S2-review-v001.md#核验结果'],
    delegation_method: 'collaboration.spawn_agent', tool_outcome: 'independent S2 review PASS',
    requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max', assignment_status: 'ACCEPTED', policy_match: 'MATCH',
    assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '评审确认文档问题、草稿恢复语义、Word 行距、引用和代码编辑候选、人工边界均证据充分。',
  }),
  make(20, 'FINAL_ACCEPTANCE_REVIEW_DISPATCHED', '/root', 'FINAL_REVIEW', 'FINAL_REVIEW', {
    step_id: 'S3', artifact_refs: ['reviews/S1-review-v002.md#PASS', 'reviews/S2-review-v001.md#PASS'],
    input_revisions: [...baseInputs, 'evidence/s1-artifact-side-effects-v002.md#v002', 'evidence/s2-audit-v001.md#v001', 'reviews/S2-review-v001.md#v001'],
    delegation_method: 'collaboration.followup_task', tool_outcome: 'accepted existing Reviewer /root/final_plan_reviewer',
    requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max', assignment_status: 'ACCEPTED', policy_match: 'MATCH',
    assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '独立总验收；确认综合结论与证据准确、风险和功能建议不混淆。',
  }),
  make(21, 'FINAL_ACCEPTANCE_REVIEWER_ACCEPTED', '/root', 'FINAL_REVIEW', 'FINAL_REVIEW', {
    step_id: 'S3', artifact_refs: ['reviews/final-acceptance-review-v001.md'],
    input_revisions: [...baseInputs, 'reviews/S1-review-v002.md#v002', 'reviews/S2-review-v001.md#v001'],
    delegation_method: 'collaboration.followup_task', tool_outcome: 'accepted existing Reviewer /root/final_plan_reviewer',
    requested_model: 'gpt-6-luna', requested_reasoning_effort: 'max', assignment_status: 'ACCEPTED', policy_match: 'MATCH',
    assigned_model: 'gpt-6-luna', assigned_reasoning_effort: 'max',
    notes: '总验收评审角色接受；runtime 模型 telemetry 不可见。',
  }),
];

for (const event of events) {
  await appendFile(eventsPath, `${JSON.stringify(event)}\n`, 'utf8');
  state.revision = event.sequence;
  state.latest_event_sequence = event.sequence;
  state.updated_at = event.timestamp;
  if (event.sequence === 17) {
    const s2 = state.steps.find(step => step.id === 'S2');
    s2.status = 'IN_REVIEW';
    s2.artifact_refs = ['evidence/s2-audit-v001.md'];
  }
  if (event.sequence === 18) {
    state.model_policy.dispatches.push({
      role: 'Reviewer', cycle: 1, requested_model: event.requested_model,
      requested_reasoning_effort: event.requested_reasoning_effort, assigned_model: event.assigned_model,
      assigned_reasoning_effort: event.assigned_reasoning_effort, assignment_status: event.assignment_status,
      policy_match: event.policy_match, delegation_method: event.delegation_method,
      tool_outcome: event.tool_outcome, runtime_reported_model: null,
      runtime_reported_reasoning_effort: null, runtime_observability: 'UNAVAILABLE', model_decision: 'KEEP_CURRENT',
    });
  }
  if (event.sequence === 19) {
    state.steps.find(step => step.id === 'S2').status = 'PASS';
    state.steps.find(step => step.id === 'S2').review_records = ['reviews/S2-review-v001.md'];
    state.steps.find(step => step.id === 'S2').artifact_refs.push('reviews/S2-review-v001.md');
    state.steps.find(step => step.id === 'S3').status = 'IN_PROGRESS';
  }
  if (event.sequence === 20) {
    state.model_policy.dispatches.push({
      role: 'Reviewer', cycle: 1, requested_model: event.requested_model,
      requested_reasoning_effort: event.requested_reasoning_effort, assigned_model: event.assigned_model,
      assigned_reasoning_effort: event.assigned_reasoning_effort, assignment_status: event.assignment_status,
      policy_match: event.policy_match, delegation_method: event.delegation_method,
      tool_outcome: event.tool_outcome, runtime_reported_model: null,
      runtime_reported_reasoning_effort: null, runtime_observability: 'UNAVAILABLE', model_decision: 'KEEP_CURRENT',
    });
  }
  await writeFile(resolve(root, `state-v${String(event.sequence).padStart(4, '0')}.json`), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
console.log(`Appended events ${events[0].sequence}-${events.at(-1).sequence} and snapshots state-v0017..state-v0021`);
