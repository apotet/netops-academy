import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAcademyNotification as classify, validTelegramReceipt } from '../scripts/telegram-event.mjs';

const repo = { id: 1476216199, full_name: 'apotet/netops-academy' };
const sha = 'e6c59acfd6e9d3c7d5308546cc3804e65d74d6a1';
const meta = { id: 46221796765, run_attempt: 1, name: 'Academy CI and Pages', head_sha: sha,
  event: 'push', status: 'completed', head_branch: 'main', conclusion: 'failure' };
const jobs = (attempt, verify, deploy) => [ ['verify',verify], ['deploy',deploy] ].map(([name,conclusion]) =>
  ({ name, conclusion, status: 'completed', run_id: meta.id, run_attempt: attempt }));

test('Academy Pages replay: failed first deploy and successful second attempt are distinct', () => {
  const fail = classify(repo, meta, jobs(1,'success','failure'));
  assert.equal(fail.kind, 'release-failed');
  assert.doesNotMatch(fail.text, /github\.io/);
  const retry = { ...meta, run_attempt: 2, conclusion: 'success' };
  const success = classify(repo, retry, jobs(2,'success','success'));
  assert.equal(success.kind, 'release');
  assert.match(success.text, /github\.io\/netops-academy\//);
  assert.notEqual(fail.key, success.key);
  assert.equal(classify(repo, retry, jobs(2,'success','success')).key, success.key);
  assert.equal(classify(repo, retry, jobs(1,'success','success')), null);
});

test('a PR, wrong repo, spoofed job, or absent deploy evidence cannot announce a release', () => {
  const good = { ...meta, conclusion: 'success' };
  const j = jobs(1,'success','success');
  assert.equal(classify(repo, {...good, event:'pull_request'}, j), null);
  assert.equal(classify({...repo, id:2}, good, j), null);
  assert.equal(classify(repo, good, [j[0], {...j[1], name:'my-deploy'}]), null);
  assert.equal(classify(repo, good, jobs(1,'success','skipped')), null);
  assert.equal(classify(repo, good, [j[0],j[1],j[1]]), null);
  assert.equal(classify(repo, {...good,head_branch:'develop'}, jobs(1,'success','skipped')).kind,'ci');
});

test('a delivery receipt must identify the approved chat and a positive integer message', () => {
  const receipt = { ok:true, result:{ message_id:27, chat:{ id:-1234 } } };
  assert.ok(validTelegramReceipt(receipt,'-1234'));
  assert.ok(!validTelegramReceipt(receipt,'-1235'));
  assert.ok(!validTelegramReceipt({...receipt,ok:false},'-1234'));
  assert.ok(!validTelegramReceipt({ok:true,result:{...receipt.result,message_id:'27'}},'-1234'));
});
