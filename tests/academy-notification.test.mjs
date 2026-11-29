import { test } from 'node:test';
import assert from 'node:assert/strict';
import { academyDeliveryStatus, classifyAcademyEnvelope } from '../scripts/academy-notification.mjs';

const repo = { id: 1476216199, full_name: 'apotet/netops-academy' };
const sha = '1948ef211a62129227436a188a0e40fa1b5b6c60';
const other = '4389bd383e8417db52672ec4cc51200428b81452';
const run = {
  id: 46232601870, run_attempt: 1, workflow_id: 434286086, name: 'Academy CI and Pages',
  repository: repo, head_repository: repo, status: 'completed', conclusion: 'success',
  event: 'push', head_branch: 'develop', head_sha: sha, pull_requests: [],
};
const jobs = (r, verify = 'success', deploy = 'skipped') =>
  [['verify', verify], ['deploy', deploy]].map(([name, conclusion]) => ({
    name, conclusion, status: 'completed', run_id: r.id, run_attempt: r.run_attempt,
  }));

const classify = (fields={}, policy) => classifyAcademyEnvelope({ repo, ...fields }, policy);
const ci = (r = run, overrides = {}) => classify({ topic: 'ci', run: r, jobs: jobs(r), branchHead: r.head_sha, ...overrides });
const main = { ...run, id: 46229750436, head_branch: 'main', head_sha: other };
const release = {
  url: 'https://apotet.github.io/netops-academy/release.json', httpStatus: 200,
  data: { schemaVersion: 1, commit: other },
};
const published = overrides => classify({
  topic: 'published', run: main, jobs: jobs(main, 'success', 'success'), publication: release, ...overrides,
});

const pull = {
  number: 4, state: 'open', merged: false, draft: false, user: { id: 100 },
  base: { ref: 'develop', repo }, head: { ref: 'fedot/fixture', sha, repo },
};
const audit = { recordId: 22, actorId: 200, repoId: repo.id, pullNumber: pull.number, sha, status: 'final', verdict: 'pass' };
const fixturePolicy = { auditActorIds: [200] };
const prRun = {
  ...run, id: 46235630207, event: 'pull_request', head_branch: pull.head.ref,
  pull_requests: [{ number: pull.number, head: pull.head, base: pull.base }],
};
const onReview = (topic, overrides, policy = fixturePolicy) => classify({
  topic, pull, audit, run: prRun, jobs: jobs(prRun), ...overrides,
}, policy);

test('CI emits one fixed terminal outcome per current develop SHA, not every retry or intermediate job', () => {
  const value = ci();
  assert.deepEqual(value, {
    schema: 1, project: 'Academy', kind: 'ci', sha,
    key: `academy:v1:${repo.id}:ci:develop:${sha}:success`,
    text: '[Academy] Проверка develop прошла (1948ef21)\nhttps://github.com/apotet/netops-academy/actions/runs/46232601870/attempts/1',
  });
  assert.equal(ci({ ...run, run_attempt: 2 }).key, value.key);
  assert.equal(ci({ ...run, id: run.id + 1 }).key, value.key);
  const failed = { ...run, conclusion: 'failure' };
  assert.notEqual(ci(failed, { jobs: jobs(failed, 'failure') }).key, value.key);
  assert.equal(ci(run, { branchHead: other }), null);
  assert.equal(ci(run, { branchHead: undefined }), null);
  assert.equal(ci({ ...run, status: 'in_progress' }), null);
  assert.equal(ci({ ...run, conclusion: 'cancelled' }), null);
  assert.equal(ci(prRun), null);
  assert.equal(ci(main, { jobs: jobs(main, 'success', 'success') }), null);
  assert.equal(ci(run, { jobs: [jobs(run)[0]] }), null);
});

test('CI metadata rejects wrong repositories, workflow, heads and inconsistent job attempts', () => {
  assert.equal(ci({ ...run, workflow_id: 123 }), null);
  assert.equal(ci({ ...run, name: 'wrong' }), null);
  assert.equal(ci(run, { repo: { ...repo, id: 123 } }), null);
  assert.equal(ci({ ...run, repository: { ...repo, id: 123 } }), null);
  assert.equal(ci({ ...run, head_repository: { ...repo, full_name: 'other/fork' } }), null);
  assert.equal(ci({ ...run, head_sha: sha + '\nspoof' }), null);
  assert.equal(ci(run, { jobs: jobs({ ...run, run_attempt: 2 }) }), null);
  assert.equal(ci(run, { jobs: [...jobs(run), ...jobs(run)] }), null);
});

test('published main requires both exact successful deploy and the actual release.json SHA', () => {
  const value = published();
  assert.equal(value.kind, 'published');
  assert.match(value.text, /^\[Academy\] Опубликовано \(4389bd38\): https:\/\/apotet\.github\.io\/netops-academy\//);
  assert.equal(published({ run: { ...main, run_attempt: 2 }, jobs: jobs({ ...main, run_attempt: 2 }, 'success', 'success') }).key, value.key);
  assert.equal(published({ jobs: jobs(main) }), null);
  assert.equal(published({ publication: undefined }), null);
  assert.equal(published({ publication: { ...release, url: 'https://outside.invalid/release.json' } }), null);
  assert.equal(published({ publication: { ...release, httpStatus: 304 } }), null);
  assert.equal(published({ publication: { ...release, data: { schemaVersion: 1, commit: sha } } }), null);
  assert.equal(published({ run, jobs: jobs(run, 'success', 'success') }), null);
  assert.equal(published({ run: { ...main, conclusion: 'failure' }, jobs: jobs(main, 'success', 'failure') }), null);
});

test('audit uses explicit verified actor approval and final verdict for the exact open develop PR head', () => {
  assert.equal(onReview('audit', {}, {}), null);
  assert.equal(onReview('audit', { audit: { ...audit, actorId: pull.user.id } }, { auditActorIds: [pull.user.id] }), null);
  assert.equal(onReview('audit', { audit: { ...audit, status: 'pending' } }), null);
  assert.equal(onReview('audit', { audit: { ...audit, sha: other } }), null);
  assert.equal(onReview('audit', { audit: { ...audit, repoId: -1 } }), null);
  assert.equal(onReview('audit', { audit: { ...audit, verdict: 'comment' } }), null);
  assert.equal(onReview('audit', { pull: { ...pull, state: 'closed' } }), null);
  assert.equal(onReview('audit', { pull: { ...pull, base: { ...pull.base, ref: 'main' } } }), null);
  const value = onReview('audit', { audit: { ...audit, message: 'unapproved text', url: 'https://outside.invalid/' } });
  assert.match(value.text, /^\[Academy\] Независимый аудит PR #4: PASS/);
  assert.doesNotMatch(value.text, /unapproved|outside/);
  assert.equal(onReview('audit', { audit: { ...audit, recordId: 99 } }).key, value.key);
  assert.notEqual(onReview('audit', { audit: { ...audit, verdict: 'fix' } }).key, value.key);
});

test('ready requires non-draft + accepted audit + exact CI; comment, old and fork runs cannot qualify', () => {
  const value = onReview('ready');
  assert.match(value.text, /^\[Academy\] PR #4 готов к приёмке/);
  assert.equal(onReview('ready', { audit: { ...audit, recordId: 99 } }).key, value.key);
  assert.equal(onReview('ready', { pull: { ...pull, draft: true } }), null);
  assert.equal(onReview('ready', { audit: { ...audit, verdict: 'fix' } }), null);
  assert.equal(onReview('ready', { run: { ...prRun, head_sha: other } }), null);
  assert.equal(onReview('ready', { run: { ...prRun, pull_requests: [] } }), null);
  assert.equal(onReview('ready', { run: { ...prRun, pull_requests: [{ ...prRun.pull_requests[0], number: 5 }] } }), null);
  assert.equal(onReview('ready', { run: { ...prRun, event: 'issue_comment' } }), null);
  assert.equal(onReview('ready', { run: { ...prRun, head_repository: { ...repo, id: 10 } } }), null);
  assert.equal(onReview('ready', { jobs: jobs(prRun, 'success', 'success') }), null);
  assert.equal(onReview('ready', { jobs: jobs({ ...prRun, run_attempt: 2 }) }), null);
});

test('only the exact known chat and positive receipt confirm delivery; uncertainty has no retry', () => {
  const approvedChatId = '-112233'; // synthetic fixture, not a configured destination
  const receipt = { ok: true, result: { message_id: 22, chat: { id: -112233 } } };
  assert.deepEqual(academyDeliveryStatus(), { state: 'unavailable', retryAutomatically: false });
  assert.deepEqual(academyDeliveryStatus({ attempt: 'not-started', approvedChatId }), { state: 'not-attempted', retryAutomatically: false });
  assert.deepEqual(academyDeliveryStatus({ attempt: 'not-started', approvedChatId, receipt }), { state: 'unavailable', retryAutomatically: false });
  assert.deepEqual(academyDeliveryStatus({ attempt: 'started', approvedChatId, receipt }),
    { state: 'confirmed', messageId: 22, retryAutomatically: false });
  for (const bad of [undefined, null, { ok: false }, { ...receipt, result: { ...receipt.result, message_id: '22' } },
    { ...receipt, result: { ...receipt.result, message_id: -1 } },
    { ...receipt, result: { ...receipt.result, chat: { id: 99 } } }]) {
    assert.deepEqual(academyDeliveryStatus({ attempt: 'started', approvedChatId, receipt: bad }),
      { state: 'ambiguous', retryAutomatically: false });
  }
  assert.deepEqual(academyDeliveryStatus({ attempt: 'started', receipt }),
    { state: 'ambiguous', retryAutomatically: false });
});
