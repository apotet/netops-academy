import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStudioJournal } from '../src/engine/studio-journal.ts';
import { allowsRecoveryPage, createStudioRecoveryFlow, MAX_RECOVERY_FILE_BYTES } from '../src/studio-recovery/flow.ts';

const legacy = 'netops-academy-demo-session-v2';
const older = ' {"readLessonIds":["demo-net05-l2"],"completedObjectiveIds":["obj-subnet-split"],"assessmentAnswers":{"demo-q1":0},"assessmentSubmitted":false,"isSimulatedPreset":false} \r\n';
function port(contents = []) {
  const rows = new Map(contents);
  const written = [];
  return { rows, written, get length() { return rows.size; }, key: i => [...rows.keys()][i] ?? null,
    getItem: key => rows.get(key) ?? null, setItem(key, value) { written.push(key); rows.set(key, value); } };
}
const encode = value => new TextEncoder().encode(JSON.stringify(value));
async function fixture() {
  const source = port([[legacy, older]]);
  const journal = createStudioJournal(source, { nextId: () => 'mark-a' });
  assert.equal(journal.dispatch({ type: 'toggle-lesson', id: 'demo-net05-l3' }).saved, true);
  const bundle = await journal.exportRecovery();
  assert.equal(bundle.ok, true);
  const plan = { scope: bundle.archive.scope, versionKey: bundle.archive.versionKey, expectedSha256: bundle.sha256,
    quarantineId: 'test-ui-isolated', profileToken: '35907d4e-ff38-4882-8e0a-8fddaf221068' };
  return { source, journal, bundle, plan };
}

test('UI preflight is memory-only; saved copy and explicit confirmation required before quarantine', async () => {
  const { source, bundle, plan } = await fixture();
  const before = [...source.rows], target = port();
  const flow = createStudioRecoveryFlow(target);
  assert.equal((await flow.inspect(plan)).reason, 'wrong-profile');
  const bytes = encode(bundle);
  assert.equal((await flow.preflight(plan, bytes)).ok, true);
  assert.deepEqual(target.written, []);
  assert.equal((await flow.confirm(true)).reason, 'backup-required');
  assert.equal(flow.verifySavedBackup(bytes).reason, 'backup-required');
  const backup = flow.exportBackup();
  assert.deepEqual(backup, bytes);
  backup[0] = 32;
  assert.equal(flow.verifySavedBackup(backup).reason, 'backup-mismatch');
  assert.equal((await flow.confirm(true)).reason, 'backup-required');
  assert.equal(flow.verifySavedBackup(bytes).ok, true);
  flow.clearBackupProof();
  assert.equal((await flow.confirm(true)).reason, 'backup-required');
  assert.equal(flow.verifySavedBackup(bytes).ok, true);
  assert.equal((await flow.confirm(false)).reason, 'confirmation-required');
  assert.deepEqual(target.written, []);
  assert.equal((await flow.confirm(true)).ok, true);
  assert.equal(target.written.length, 2);
  assert.match(target.written[0], /^netops-academy-recovery-profile-v1:/);
  assert.match(target.written[1], /^netops-academy-recovery-quarantine-v1:/);
  assert.deepEqual(await createStudioRecoveryFlow(target).inspect(plan), { ok: true });
  assert.equal((await createStudioRecoveryFlow(target).preflight(plan, bytes)).reason, 'wrong-profile');
  const active = createStudioJournal(target).load();
  assert.equal(active.available, true);
  assert.deepEqual(active.session.readLessonIds, []);
  assert.deepEqual(active.session.completedObjectiveIds, []);
  assert.deepEqual(active.session.assessmentAnswers, {});
  assert.equal(active.session.assessmentSubmitted, false);
  assert.deepEqual([...source.rows], before);
});

test('unsupported revisions, tampered content, damaged files and a real profile are refused before writing', async () => {
  const { journal, bundle, plan } = await fixture();
  const target = port();
  const flow = createStudioRecoveryFlow(target);
  assert.equal((await flow.preflight({ ...plan, versionKey: 'future' }, encode(bundle))).reason, 'invalid-plan');
  const unknown = structuredClone(bundle);
  unknown.archive.versionKey = 'future';
  assert.equal((await flow.preflight(plan, encode(unknown))).reason, 'invalid-copy');
  const tampered = structuredClone(bundle);
  tampered.archive.rows[0][1] += 'x';
  assert.equal((await flow.preflight(plan, encode(tampered))).reason, 'digest-mismatch');
  assert.equal((await flow.preflight(plan, Uint8Array.of(0xc0, 0xaf))).reason, 'invalid-package');
  assert.equal((await flow.preflight(plan, new Uint8Array(MAX_RECOVERY_FILE_BYTES + 1))).reason, 'invalid-file');
  target.rows.set(journal.scope + 'private', 'untouched');
  assert.equal((await flow.preflight(plan, encode(bundle))).reason, 'wrong-profile');
  assert.deepEqual(target.written, []);
  assert.deepEqual([...target.rows.values()], ['untouched']);
});

test('changed inputs and interleaved profile writes cannot reuse a preflight', async () => {
  const { bundle, plan } = await fixture();
  const target = port();
  const flow = createStudioRecoveryFlow(target);
  const pending = flow.preflight(plan, encode(bundle));
  flow.invalidate();
  assert.equal((await pending).reason, 'inputs-changed');
  assert.equal(flow.exportBackup(), undefined);
  assert.equal((await flow.preflight(plan, encode(bundle))).ok, true);
  flow.verifySavedBackup(flow.exportBackup());
  target.rows.set('unrelated', 'unchanged');
  assert.equal((await flow.confirm(true)).reason, 'wrong-profile');
  assert.deepEqual(target.written, []);
  assert.deepEqual([...target.rows], [['unrelated', 'unchanged']]);
});

test('recovery mounting is limited to the separate secure top-level loopback fixture', () => {
  const location = { hostname: '127.0.0.1', protocol: 'http:', pathname: '/netops-academy/scripts/fixtures/studio-recovery-ui.html' };
  assert.equal(allowsRecoveryPage(location, true, true), true);
  assert.equal(allowsRecoveryPage(location, false, true), false);
  assert.equal(allowsRecoveryPage(location, true, false), false);
  assert.equal(allowsRecoveryPage({ ...location, hostname: 'apotet.github.io', protocol: 'https:' }, true, true), false);
  assert.equal(allowsRecoveryPage({ ...location, pathname: '/netops-academy/' }, true, true), false);
});
