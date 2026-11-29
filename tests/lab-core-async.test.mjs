import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createAsyncLabSession, createAsyncTopologyOwner, createMockAsyncLabSession, readAsyncExperimentalCheckpoint,
} from '../src/laboratories/core/async/index.ts';
import { createMockLabRegistry, MOCK_LAB_SCENARIO } from '../src/laboratories/core/index.ts';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';

const ref = (id, revision = 1) => ({ id, revision });
const graph = { ...ref('fixture-topology'), nodes: [], links: [] };
const identity = {
  attemptId: 'fixture-attempt', scenarioRef: ref('fixture-scenario'), adapterRef: ref('fixture-adapter'),
  topologyRef: ref(graph.id),
};
const setup = () => {
  const { view, writer } = createAsyncTopologyOwner(graph, 'designated-owner');
  const started = [];
  const transport = {
    mode: 'simulation', actions: ['observe'],
    start(scope, action, signal, publish) {
      return new Promise((resolve, reject) => {
        started.push({ scope, action, signal, publish, resolve, reject });
      });
    },
  };
  return { view, writer, started, transport, session: createAsyncLabSession(identity, view, transport) };
};
const frame = (op, ordinal, payload) => ({ scope: op.scope, ordinal, payload });
const stdout = { kind: 'stdout', text: 'Условная строка' };
const stderr = { kind: 'stderr', text: 'Условная диагностика' };
const flush = async () => { await Promise.resolve(); };
const outcomes = op => op.events().filter(item => item.kind === 'completion');

test('public async mock: synthetic stdout, stderr, prompt, status and completion have canonical order', async () => {
  const { session } = createMockAsyncLabSession('fixture-outputs');
  const op = session.run('sample');
  assert.equal(session.checkpoint(), null);
  const done = await op.done;
  const items = op.events();
  assert.deepEqual(items.map(e => e.kind), ['status', 'prompt', 'stdout', 'completion']);
  assert.deepEqual(items.map(e => e.sequence), [1, 2, 3, 4]);
  assert.ok(items.every(e => e.scope.attemptId === op.scope.attemptId && e.scope.topologyRef.revision === 1));
  assert.equal(done.outcome, 'succeeded');
  assert.equal(done.credit, 'none');
  assert.equal('practice' in done, false);
  assert.equal('completedObjectiveIds' in done, false);
  const failed = session.run('sample-fault');
  const failure = await failed.done;
  assert.deepEqual(failed.events().map(e => e.kind), ['status', 'prompt', 'stderr', 'completion']);
  assert.equal(failure.outcome, 'failed');
  assert.equal(failure.error, 'transport-failure');
  assert.equal(session.checkpoint(), null);
  assert.throws(() => session.run('any external command string'), /Unsupported async lab action/);
});

test('same-tick cancellation never starts the transport; late completion after in-flight abort is fenced', async () => {
  const { started, session } = setup();
  const early = session.run('observe');
  assert.equal(session.cancel(), true);
  assert.equal((await early.done).reason, 'requested');
  await flush();
  assert.equal(started.length, 0);

  const old = session.run('observe');
  await flush();
  const current = started[0];
  assert.throws(() => session.run('observe'), /already running/);
  current.publish(frame(current, 1, stdout));
  assert.equal(session.cancel(), true);
  assert.equal(current.signal.aborted, true);
  assert.equal(session.cancel(), false);
  const next = session.run('observe');
  await flush();
  current.publish(frame(current, 2, stderr));
  current.reject(new Error('untrusted transport detail'));
  const cancelled = await old.done;
  assert.equal(cancelled.outcome, 'cancelled');
  assert.equal(outcomes(old).length, 1);
  assert.deepEqual(old.events().map(e => e.kind), ['status', 'stdout', 'status', 'completion']);
  started[1].resolve();
  assert.equal((await next.done).outcome, 'succeeded');
  assert.equal(next.scope.epoch, old.scope.epoch);
  assert.notEqual(next.scope.operationId, old.scope.operationId);
});

test('reset fences synchronous abort callbacks and both epochs; close is terminal and idempotent', async () => {
  const { started, session } = setup();
  const old = session.run('observe');
  await flush();
  let reentryRejected = false;
  started[0].signal.addEventListener('abort', () => {
    try { session.run('observe'); } catch (error) { reentryRejected = /reset is in progress/.test(error.message); }
    started[0].publish(frame(started[0], 1, stderr));
  });
  assert.equal(session.reset(), 1);
  assert.equal(reentryRejected, true);
  assert.equal((await old.done).reason, 'reset');
  assert.deepEqual(old.events().map(e => e.kind), ['status', 'status', 'completion']);
  assert.equal(session.checkpoint(), null);
  const next = session.run('observe');
  assert.equal(next.scope.epoch, 1);
  await flush();
  session.close();
  session.close();
  assert.equal(started[1].signal.aborted, true);
  started[1].resolve();
  started[0].resolve();
  assert.equal((await next.done).reason, 'closed');
  assert.equal(outcomes(next).length, 1);
  assert.equal(session.checkpoint(), null);
  assert.throws(() => session.run('observe'), /closed/);
  assert.throws(() => session.reset(), /closed/);
});

test('duplicate ordinals are ignored; gaps, incorrect scope and spoofed terminals fail closed', async () => {
  const { started, session } = setup();
  const op = session.run('observe');
  await flush();
  const half = started[0];
  half.publish(frame(half, 1, stdout));
  half.publish(frame(half, 1, stderr)); // duplicate never alters delivered output
  half.publish(frame(half, 3, stderr));
  half.resolve();
  assert.equal((await op.done).error, 'protocol-error');
  assert.equal(half.signal.aborted, true);
  assert.deepEqual(op.events().map(e => e.kind), ['status', 'stdout', 'completion']);
  for (const corrupt of [
    (current) => ({ ...frame(current, 1, stdout), scope: { ...current.scope, operationId: 99 } }),
    (current) => frame(current, 1, { kind: 'completion', credit: 'none', outcome: 'succeeded' }),
    (current) => frame(current, 1, { kind: 'prompt', label: 'synthetic', command: 'not part of the protocol' }),
    (current) => frame(current, 1, { kind: 'stderr', text: '\u001b[0m' }),
  ]) {
    const next = session.run('observe');
    await flush();
    const current = started.at(-1);
    current.publish(corrupt(current));
    current.resolve();
    assert.equal((await next.done).error, 'protocol-error');
    assert.equal(outcomes(next).length, 1);
  }
  assert.equal(session.checkpoint(), null);
});

test('one private owner commits exact +1 topology revision and aborts stale sessions', async () => {
  const { writer, view, started, session, transport } = setup();
  assert.equal(writer.ownerId, 'designated-owner');
  assert.equal('replace' in view, false);
  const current = view.snapshot();
  current.revision = 8;
  assert.deepEqual(view.currentRef(), ref(graph.id));
  assert.deepEqual(writer.replace(ref(graph.id, 2), { ...graph, revision: 3 }), { ok: false, reason: 'revision-conflict' });
  assert.deepEqual(writer.replace(ref(graph.id), { ...graph, revision: 3 }), { ok: false, reason: 'invalid-topology' });
  assert.deepEqual(writer.replace(ref(graph.id), { ...graph, id: 'another', revision: 2 }), { ok: false, reason: 'invalid-topology' });
  const op = session.run('observe');
  await flush();
  const subscription = view.subscribe(() => { throw new Error('synthetic observer fault'); });
  assert.deepEqual(writer.replace(ref(graph.id), { ...graph, revision: 2 }), { ok: true, revision: ref(graph.id, 2) });
  subscription();
  assert.equal(started[0].signal.aborted, true);
  started[0].publish(frame(started[0], 1, stdout));
  started[0].resolve();
  assert.equal((await op.done).error, 'topology-conflict');
  assert.equal(session.checkpoint(), null);
  assert.throws(() => session.run('observe'), /topology conflict/);
  assert.throws(() => session.reset(), /topology conflict/);
  assert.throws(() => createAsyncLabSession(identity, view, transport), /Incompatible async lab identity/);
  assert.doesNotThrow(() => createAsyncLabSession({ ...identity, topologyRef: ref(graph.id, 2) }, view, transport).close());
});

test('checkpoint is exact-scope experimental metadata; loss and corruption cannot mint credit or transcripts', async () => {
  const { session, writer, view } = createMockAsyncLabSession('fixture-checkpoint');
  const op = session.run('sample');
  await op.done;
  const saved = session.checkpoint();
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved);
  assert.deepEqual(readAsyncExperimentalCheckpoint(saved, op.scope), saved);
  assert.equal(readAsyncExperimentalCheckpoint({ ...saved, schema: 2 }, op.scope), null);
  assert.equal(readAsyncExperimentalCheckpoint({ ...saved, credit: 'earned' }, op.scope), null);
  assert.equal(readAsyncExperimentalCheckpoint({ ...saved, transcript: ['untrusted text'] }, op.scope), null);
  assert.equal(readAsyncExperimentalCheckpoint(saved, { ...op.scope, epoch: 1 }), null);
  assert.equal(readAsyncExperimentalCheckpoint(saved, { ...op.scope, topologyRef: { ...op.scope.topologyRef, revision: 2 } }), null);
  assert.equal(readAsyncExperimentalCheckpoint(saved, { ...op.scope, operationId: 2 }), null);
  const invalidScope = { ...op.scope, operationId: -1, epoch: -1 };
  assert.equal(readAsyncExperimentalCheckpoint({ ...saved, scope: invalidScope }, invalidScope), null);
  assert.deepEqual(writer.replace(view.currentRef(), { ...view.snapshot(), revision: 2 }), { ok: true, revision: { ...op.scope.topologyRef, revision: 2 } });
  assert.equal(session.checkpoint(), null);
});

test('mock requires an explicit synthetic ID and checkpoints cannot cross independent attempts', async () => {
  assert.throws(() => createMockAsyncLabSession(), /Invalid async lab attempt ID/);
  for (const invalid of [undefined, null, '', ' ', 'invalid/id', 'INVALID', 128, { id: 'fixture' }, 'a'.repeat(81)]) {
    assert.throws(() => createMockAsyncLabSession(invalid), /Invalid async lab attempt ID/);
  }
  const a = createMockAsyncLabSession('fixture-independent-a').session;
  const b = createMockAsyncLabSession('fixture-independent-b').session;
  const opA = a.run('sample'), opB = b.run('sample');
  await Promise.all([opA.done, opB.done]);
  assert.equal(opA.scope.epoch, opB.scope.epoch);
  assert.equal(opA.scope.operationId, opB.scope.operationId);
  assert.notEqual(opA.scope.attemptId, opB.scope.attemptId);

  const aSaved = a.checkpoint(), bSaved = b.checkpoint();
  assert.ok(aSaved && bSaved);
  assert.deepEqual(readAsyncExperimentalCheckpoint(aSaved, opA.scope), aSaved);
  assert.deepEqual(readAsyncExperimentalCheckpoint(bSaved, opB.scope), bSaved);
  assert.equal(readAsyncExperimentalCheckpoint(aSaved, opB.scope), null);
  assert.equal(readAsyncExperimentalCheckpoint(bSaved, opA.scope), null);
  a.close();
  b.close();
});

test('checkpoint reader projects every allowlisted scope field without copying caller metadata', async () => {
  const mock = createMockAsyncLabSession('fixture-metadata');
  const op = mock.session.run('sample');
  await op.done;
  const saved = mock.session.checkpoint();
  const decorated = {
    ...op.scope,
    extra: { transcript: ['untrusted metadata'] },
    scenarioRef: { ...op.scope.scenarioRef, source: 'unlisted' },
    adapterRef: { ...op.scope.adapterRef, driver: 'unlisted' },
    topologyRef: { ...op.scope.topologyRef, locator: 'unlisted' },
  };
  const read = readAsyncExperimentalCheckpoint(saved, decorated);
  assert.deepEqual(read, saved);
  assert.deepEqual(readAsyncExperimentalCheckpoint(JSON.parse(JSON.stringify(read)), decorated), saved);
  assert.deepEqual(readAsyncExperimentalCheckpoint(read, op.scope), saved);
  assert.equal(readAsyncExperimentalCheckpoint({ ...saved, scope: decorated }, decorated), null);
  const payloadWithExtraRef = { ...saved, scope: { ...op.scope, scenarioRef: decorated.scenarioRef } };
  assert.equal(readAsyncExperimentalCheckpoint(payloadWithExtraRef, decorated), null);
  assert.equal(readAsyncExperimentalCheckpoint(read, { ...decorated, attemptId: 'fixture-unrelated' }), null);
  assert.ok(!JSON.stringify(read).includes('unlisted'));
  assert.ok(!JSON.stringify(read).includes('transcript'));
  mock.session.close();
});

test('original sync caller and empty catalogue remain unchanged; no async fixture acquires skills', () => {
  const syncCore = createMockLabRegistry().list();
  assert.equal(syncCore.length, 1);
  assert.equal(syncCore[0].scenario.id, MOCK_LAB_SCENARIO.id);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
});
