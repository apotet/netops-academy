import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createNetworkBuilderPrototypeRegistry, NETWORK_BUILDER_PROTOTYPE_REF,
} from '../src/laboratories/engines/network-builder/index.ts';

const navigation = { spec: {
  firstLesson: 'lesson-one', defaultNode: 'switching',
  lessonIds: new Set(['lesson-one']), nodeIds: new Set(['switching']), roleIds: new Set(),
} };
const launch = (registry, attemptId = 'builder-fixture-one', expectedTopology = registry.view.currentRef()) => ({
  scenario: NETWORK_BUILDER_PROTOTYPE_REF, attemptId, navigation, expectedTopology,
  clientCapabilities: registry.list()[0].scenario.needs,
});
const open = (registry, attempt) => registry.open(launch(registry, attempt));
const conflict = { ok: false, reason: 'revision-conflict' };
const A = 'connect-host-a', B = 'connect-host-b';

test('isolated public registry advertises real bounded edits and shares only a detached view', () => {
  const registry = createNetworkBuilderPrototypeRegistry();
  const [{ scenario, adapter }] = registry.list();
  assert.equal(adapter.kind, 'network-builder');
  assert.equal(adapter.execution, 'simulation');
  assert.equal(scenario.topology.nodes.length, 3);
  assert.equal(scenario.topology.links.length, 0);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.deepEqual(Object.keys(registry.view), ['currentRef', 'snapshot', 'subscribe']);
  assert.equal('writer' in registry, false);
  assert.equal('replace' in registry.view, false);
  const raw = registry.view.snapshot();
  raw.nodes[0].id = 'forged';
  assert.deepEqual(registry.view.snapshot(), scenario.topology);
  assert.throws(() => registry.open({ ...launch(registry), clientCapabilities: scenario.needs.filter(c => c !== 'build-topology') }),
    /Unsupported lab capabilities/);
  const session = open(registry);
  assert.ok(session.capabilities.includes('build-topology'));
  assert.equal(session.check().passed, false);
  session.close();
});

test('two edits with one expected revision cannot overwrite each other; stale async runner is fenced', async () => {
  const registry = createNetworkBuilderPrototypeRegistry();
  const base = registry.view.snapshot();
  const oldLaunch = launch(registry);
  const a = registry.open(oldLaunch);
  const b = registry.open({ ...oldLaunch, attemptId: 'builder-fixture-two' });
  const observed = [];
  const unsub = registry.view.subscribe(() => observed.push(registry.view.currentRef().revision));
  const pending = b.observe();
  assert.deepEqual(a.edit(A), { ok: true, revision: { id: base.id, revision: 2 } });
  const terminal = await pending.done;
  assert.equal(terminal.outcome, 'failed');
  assert.equal(terminal.error, 'topology-conflict');
  assert.equal(terminal.credit, 'none');
  assert.equal(pending.events().some(e => e.kind === 'stdout'), false);
  assert.deepEqual(b.edit(B), conflict);
  assert.deepEqual(b.resetTopology(), conflict);
  assert.deepEqual(a.edit(B), conflict, 'the successful writer now also holds an old pinned revision');
  assert.throws(() => b.check(), /Builder topology conflict/);
  assert.throws(() => b.observe(), /Builder topology conflict/);
  assert.throws(() => registry.open(oldLaunch), /Builder topology conflict/);
  assert.equal(registry.view.currentRef().revision, 2);
  assert.deepEqual(registry.view.snapshot().nodes, base.nodes);
  assert.deepEqual(observed, [2]);
  const fresh = open(registry);
  assert.equal(fresh.check().passed, false);
  const freshObservation = fresh.observe();
  assert.equal((await freshObservation.done).outcome, 'succeeded');
  assert.deepEqual(freshObservation.events().filter(e => e.kind === 'stdout').map(e => e.text), ['Учебных соединений: 1']);
  [a, b, fresh].forEach(session => session.close());
  unsub();
});

test('canonical graph ignores independent click order; goal and async observation never award credit', async () => {
  const finalTopologies = [];
  for (const recipe of [[A, B], [B, A]]) {
    const registry = createNetworkBuilderPrototypeRegistry();
    for (const operation of recipe) {
      const session = open(registry);
      const before = registry.view.currentRef();
      const result = session.edit(operation);
      assert.equal(result.ok, true);
      assert.equal(result.revision.revision, before.revision + 1);
      session.close();
    }
    const current = open(registry);
    const observation = current.check();
    assert.deepEqual(observation.goalIds, ['both-hosts-connected']);
    assert.equal(observation.passed, true);
    assert.equal(observation.credit, 'none');
    assert.equal('completedObjectiveIds' in observation, false);
    assert.equal((await current.observe().done).credit, 'none');
    finalTopologies.push(registry.view.snapshot());
    current.close();
  }
  assert.deepEqual(finalTopologies[0], finalTopologies[1]);
});

test('invalid operation, dangling/foreign endpoints, duplicate links and reset cannot change revision on refusal', () => {
  const registry = createNetworkBuilderPrototypeRegistry();
  const first = open(registry);
  const before = registry.view.snapshot();
  assert.deepEqual(first.resetTopology(), { ok: false, reason: 'no-change' });
  for (const bad of [
    'connect-custom', '__proto__', { type: A, ownerId: 'foreign' },
    { type: A, endpoints: [{ nodeId: 'fixture-host-a', portId: 'missing-nic' }] },
    { type: B, endpoints: [{ nodeId: 'fixture-switch', portId: 'access-a' }] },
  ]) {
    assert.deepEqual(first.edit(bad), { ok: false, reason: 'unsupported-operation' });
    assert.deepEqual(registry.view.snapshot(), before);
  }
  first.edit(A);
  first.close();
  const second = open(registry);
  assert.deepEqual(second.edit(A), { ok: false, reason: 'invalid-topology' });
  assert.equal(registry.view.currentRef().revision, 2);
  assert.deepEqual(second.resetTopology(), { ok: true, revision: { id: before.id, revision: 3 } });
  assert.deepEqual(registry.view.snapshot(), { ...before, revision: 3 });
  assert.deepEqual(second.resetTopology(), conflict);
  assert.throws(() => second.snapshot(), /topology conflict/);
  second.close();
  assert.throws(() => second.edit(B), /session is closed/);
});

test('serialized topology view restores only at exact current scope; snapshot cannot write any graph', () => {
  const registry = createNetworkBuilderPrototypeRegistry();
  const first = open(registry);
  first.edit(A);
  first.close();
  const descriptor = launch(registry);
  const second = registry.open(descriptor);
  const saved = JSON.parse(JSON.stringify(second.snapshot()));
  const resumed = registry.open({ ...descriptor, snapshot: saved });
  assert.deepEqual(resumed.snapshot(), saved);
  for (const ref of ['scenarioRef', 'adapterRef', 'topologyRef']) {
    const forged = { ...saved, [ref]: { ...saved[ref], revision: 999 } };
    assert.throws(() => registry.open({ ...descriptor, snapshot: forged }), /Incompatible lab snapshot/);
  }
  assert.throws(() => registry.open({ ...descriptor, snapshot: saved, attemptId: 'builder-fixture-other' }),
    /Incompatible lab snapshot/);
  const forged = { ...saved, state: { links: ['fixture-link-a:foreign/node:foreign/switch'] } };
  assert.throws(() => registry.open({ ...descriptor, snapshot: forged }), /Invalid lab snapshot state/);
  second.edit(B);
  assert.throws(() => registry.open({ ...launch(registry), snapshot: saved }), /Incompatible lab snapshot/);
  assert.equal(registry.view.currentRef().revision, 3);
  resumed.close();
  second.close();
});
