const {test} = require('node:test');
const assert = require('node:assert/strict');
const {resolveRequest, reserveAttempt} = require('../scripts/opencode_control.cjs');
const api = '/opencode run zai glm-5.3 accept-budget-risk';
function context(body = api) {
  return {repo: {owner: 'apotet', repo: 'my-gemini-mirror-site'}, actor: 'apotet',
    ref: 'refs/heads/main', eventName: 'issue_comment', payload: {action: 'created',
      sender: {type: 'User'}, issue: {number: 388, title: '[OPENCODE] Audit', user: {login: 'apotet'}},
      comment: {body, user: {login: 'apotet', type: 'User'}}}};
}
test('exact owner API command explicitly accepts risk, never a hard cap', () => {
  assert.deepEqual(resolveRequest(context()), {provider: 'zai', model: 'glm-5.3', risk: true,
    terms: false, paid: true, issue: '388'});
});
test('both Coding Plan commands explicitly confirm CI terms', () => {
  for (const model of ['glm-5.3', 'glm-5.4']) {
    const result = resolveRequest(context(`/opencode run zai-coding-plan ${model} confirm-ci-terms`));
    assert.equal(result.provider, 'zai-coding-plan');
    assert.equal(result.terms, true); assert.equal(result.paid, true); assert.equal(result.risk, false);
  }
});
test('unauthorized actor, author, sender, Issue, PR, fork, ref, action and rerun ignored', () => {
  const mutations = [c => c.actor = 'other', c => c.payload.comment.user.login = 'other',
    c => c.payload.comment.user.type = 'Bot', c => c.payload.sender.type = 'Bot',
    c => c.payload.issue.user.login = 'other', c => c.payload.issue.title = 'Other',
    c => c.payload.issue.pull_request = {}, c => c.repo.owner = 'other',
    c => c.ref = 'refs/pull/388/head', c => c.payload.action = 'edited'];
  for (const mutate of mutations) {const c = context(); mutate(c); assert.equal(resolveRequest(c), null);}
  assert.equal(resolveRequest(context(), {}, 2), null);
  assert.equal(resolveRequest(context(), {}, 1, 'other'), null);
});
test('ordinary comments, malformed commands and shell payloads ignored exactly', () => {
  for (const body of ['hello', api + '\n', ' ' + api, api + ' extra', api + '; echo injected',
    api + '\n$(id)', '/opencode run zai glm-5.4 accept-budget-risk',
    '/opencode run zai glm-5.3', '/opencode run zai-coding-plan glm-5.4',
    '/OPENCODE run zai glm-5.3 accept-budget-risk']) assert.equal(resolveRequest(context(body)), null);
});
test('owner Issue opened and workflow_dispatch dry-runs stay free', async () => {
  const c = context(); c.eventName = 'issues'; c.payload.action = 'opened';
  assert.equal(resolveRequest(c).paid, false);
  c.eventName = 'workflow_dispatch';
  assert.equal(resolveRequest(c, {issue: '388', provider: 'zai', model: 'glm-5.3'}).paid, false);
  // A free dry-run must not even touch GitHub, much less a model or credential.
  await reserveAttempt({}, {}, false, 'mock-run');
});
test('dispatch paid confirmations are still required', () => {
  const c = context(); c.eventName = 'workflow_dispatch';
  assert.throws(() => resolveRequest(c, {issue: '388', provider: 'zai', model: 'glm-5.3', paid: true}), /risk/);
  assert.equal(resolveRequest(c, {issue: '388', provider: 'zai', model: 'glm-5.3', paid: true,
    api_budget_risk_accepted: true}).paid, true);
  assert.throws(() => resolveRequest(c, {issue: '388', paid: true}), /terms/);
  assert.throws(() => resolveRequest(c, {issue: '388', provider: 'zai', model: 'glm-5.4'}), /Unsupported/);
});
test('durable reservation prevents duplicate comment or dispatch, including uncertain outcome', async () => {
  const comments = []; let writes = 0;
  const github = {paginate: async () => comments,
    rest: {issues: {listComments() {}, async createComment({body}) {
      writes++; comments.push({user: {type: 'Bot'}, body});
    }}}};
  const params = {owner: 'apotet', repo: 'my-gemini-mirror-site', issue_number: 388};
  await reserveAttempt(github, params, true, 'mock-run');
  await assert.rejects(reserveAttempt(github, params, true, 'duplicate-run'), /already reserved/);
  assert.equal(writes, 1);
});

test('Issue result publication includes safe summary and usage with archive, not raw fields', async () => {
  const {publishAuditResult} = require('../scripts/opencode_control.cjs');
  const comments = [];
  const github = {rest: {issues: {async createComment(c) { comments.push(c); }}}};
  await publishAuditResult(github, {owner: 'apotet', repo: 'my-gemini-mirror-site', issue_number: 388},
    {status: 'completed', summary: 'Findings with file:line evidence.', final_response: 'RAW_NOT_FOR_ISSUE'},
    {provider: 'zai', tokens: {input: 100, output: 20}, opencode_cost_usd: 0.08,
      budget_usd: 1, target_usd: 0.20, env: 'SECRET_NOT_FOR_ISSUE'},
    'https://github.com/owner/repo/actions/runs/1/artifacts/2', 'https://github.com/owner/repo/actions/runs/1');
  assert.match(comments[0].body, /completed/);
  assert.match(comments[0].body, /Findings with file:line/);
  assert.match(comments[0].body, /0.08/);
  assert.match(comments[0].body, /artifacts\/2/);
  assert.doesNotMatch(comments[0].body, /RAW_NOT_FOR_ISSUE|SECRET_NOT_FOR_ISSUE/);
});
test('missing, interrupted and incomplete output is never published as completed', async () => {
  const {publishAuditResult} = require('../scripts/opencode_control.cjs');
  for (const result of [null, {status: 'interrupted', summary: 'Partial'}, {status: 'incomplete', summary: 'Missing scope'}]) {
    let body;
    await publishAuditResult({rest: {issues: {async createComment(c) {body = c.body;}}}}, {}, result, null, '', 'run-link');
    assert.doesNotMatch(body, /outcome: \*\*completed\*\*/);
    assert.match(body, /"tokens": null/);
    assert.match(body, /Archive: run-link/);
  }
});

test('audit target defaults to main and accepts only complete pinned metadata', () => {
  const {auditTarget} = require('../scripts/opencode_control.cjs');
  const main = 'a'.repeat(40), sha = 'b'.repeat(40);
  const pin = 'Audit-SHA: ' + sha;
  const source = 'Audit-Source: docs/batch-01.json';
  assert.deepEqual(auditTarget('Normal audit', main), {sha: main, source: ''});
  assert.deepEqual(auditTarget(pin + '\n' + source, main), {sha, source: 'docs/batch-01.json'});
  for (const body of [pin, source, pin + '\n' + pin + '\n' + source,
    'pinned SHA ' + sha, 'Audit-SHA: main\n' + source, pin + '; id\n' + source,
    pin + '\nAudit-Source: ../escape.json']) {
    assert.throws(() => auditTarget(body, main), /Audit-SHA/);
  }
});

test('exact cross-repository targets reject ambiguity and validate live PR identity', async () => {
  const {auditTarget, verifyTarget} = require('../scripts/opencode_control.cjs');
  const sha = 'a'.repeat(40), tree = 'b'.repeat(40);
  const body = `Audit-Repository: apotet/netops-academy\nAudit-Ref: refs/pull/4/head\nAudit-PR: 4\nAudit-SHA: ${sha}\nAudit-Tree: ${tree}`;
  const target = auditTarget(body, 'c'.repeat(40));
  assert.equal(target.repository, 'apotet/netops-academy');
  for (const invalid of [body.replace('netops-academy', 'evil'), body.replace(tree, 'main'),
    body.replace('Audit-PR: 4', 'Audit-PR: 5'), body + '\nAudit-SHA: ' + sha,
    body.replace('Audit-Tree:', 'Tree:'), 'Audit https://github.com/apotet/netops-academy/pull/4']) {
    assert.throws(() => auditTarget(invalid, sha));
  }
  const api = {rest: {repos: {getCommit: async () => ({data: {sha, commit: {tree: {sha: tree}}}})},
    pulls: {get: async () => ({data: {head: {sha, repo: {full_name: target.repository}}, base: {sha: 'd'.repeat(40)}}})}}};
  assert.equal(await verifyTarget(api, target), 'd'.repeat(40));
  await assert.rejects(verifyTarget(api, {...target, sha: 'e'.repeat(40)}), /mismatch/);
  api.rest.pulls.get = async () => ({data: {head: {sha, repo: {full_name: 'fork/academy'}}}});
  await assert.rejects(verifyTarget(api, target), /fork/);
  const c = context('/opencode run zai-coding-plan glm-5.4 confirm-ci-terms');
  c.repo.repo = 'netops-academy';
  assert.equal(resolveRequest(c).paid, true);
  c.ref = 'refs/heads/develop';
  assert.equal(resolveRequest(c), null);
});
