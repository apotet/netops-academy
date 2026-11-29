import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import { LAB_KINDS } from '../src/laboratories/core/index.ts';
import { createMockAsyncLabSession } from '../src/laboratories/core/async/index.ts';
import {
  createAcademyPrototypeLabRegistry, NETWORK_CLI_PROTOTYPE_REF, LINUX_LAB_PROTOTYPE_REF, LINUX_LAB_REPORT_CONSOLE_REF,
  NETWORK_BUILDER_PROTOTYPE_REF, CODE_LAB_PROTOTYPE_REF,
} from '../src/laboratories/engines/index.ts';

const navigation = { spec: {
  firstLesson: 'lesson-one', defaultNode: 'switching', lessonIds: new Set(['lesson-one']),
  nodeIds: new Set(['switching']), roleIds: new Set(),
} };
function launch(registry, ref, attemptId = 'integrated-attempt') {
  const { scenario } = registry.list().find(({ scenario }) => scenario.id === ref.id);
  return {
    scenario: ref, attemptId, navigation,
    expectedTopology: { id: scenario.topology.id, revision: scenario.topology.revision },
    clientCapabilities: scenario.needs,
  };
}
function noCredit(observation) {
  assert.equal(observation.credit, 'none');
  assert.equal('completedObjectiveIds' in observation, false);
  assert.equal('confirmedSkillIds' in observation, false);
}

test('opt-in registry lists six lanes with twelve unique fixtures without exposing a shared writer or awarding credit', () => {
  const registry = createAcademyPrototypeLabRegistry();
  const fixtures = registry.list();
  assert.deepEqual(new Set(fixtures.map(({ scenario }) => scenario.kind)), new Set(LAB_KINDS));
  assert.equal(fixtures.length, 12);
  assert.equal(new Set(fixtures.map(({ scenario }) => scenario.id + '@' + scenario.revision)).size, fixtures.length);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.deepEqual(Object.keys(registry.builderView), ['currentRef', 'snapshot', 'subscribe']);
  fixtures[0].scenario.topology.nodes[0].id = 'forged';
  assert.notEqual(registry.list()[0].scenario.topology.nodes[0].id, 'forged');
  for (const { scenario, adapter } of registry.list()) {
    const descriptor = launch(registry, { id: scenario.id, revision: scenario.revision });
    const { mode, session } = registry.open(descriptor);
    assert.equal(mode, scenario.kind === 'network-builder' ? 'builder' : 'static');
    assert.equal(adapter.execution, 'simulation');
    assert.equal(session.capabilities.includes('console'), scenario.id === LINUX_LAB_REPORT_CONSOLE_REF.id);
    noCredit(session.check());
    assert.equal(session.returnContext.safeLanding, 'practice');
    assert.throws(() => registry.open({ ...descriptor, expectedTopology: undefined }), /topology revision conflict/);
    assert.throws(() => registry.open({
      ...descriptor, expectedTopology: { ...descriptor.expectedTopology, revision: 999 },
    }), /topology revision conflict/);
    session.close();
  }
  assert.throws(() => registry.open({ ...launch(registry, NETWORK_CLI_PROTOTYPE_REF),
    scenario: { ...NETWORK_CLI_PROTOTYPE_REF, revision: 999 } }), /Unknown prototype scenario version/);
});

test('session reset, handoff and snapshots remain isolated between six lanes and attempts', () => {
  const registry = createAcademyPrototypeLabRegistry();
  const cli = launch(registry, NETWORK_CLI_PROTOTYPE_REF);
  const linux = launch(registry, LINUX_LAB_PROTOTYPE_REF);
  const a = registry.open(cli).session;
  const b = registry.open({ ...cli, attemptId: 'second-attempt' }).session;
  const c = registry.open(linux).session;
  const bStart = b.snapshot(), cStart = c.snapshot(), aStart = a.snapshot();
  for (const action of [{ type: 'create-vlan', vlan: 10 },
    { type: 'set-access-vlan', portId: 'access-one', vlan: 10 },
    { type: 'set-admin-state', portId: 'access-one', up: true }]) a.dispatch(action);
  assert.equal(a.check().passed, true);
  noCredit(a.check());
  assert.deepEqual(b.snapshot(), bStart);
  assert.deepEqual(c.snapshot(), cStart);
  const snapshot = JSON.parse(JSON.stringify(a.snapshot()));
  const restored = registry.open({ ...cli, snapshot }).session;
  assert.deepEqual(restored.snapshot(), snapshot);
  assert.throws(() => registry.open({ ...linux, snapshot }), /Incompatible lab snapshot/);
  assert.throws(() => registry.open({ ...cli, snapshot, attemptId: 'wrong-attempt' }), /Incompatible lab snapshot/);
  assert.deepEqual(a.reset().state, aStart.state);
  assert.equal(a.snapshot().resetIndex, 1);
  assert.equal(a.check().passed, false);
  assert.equal(restored.check().passed, true);
  assert.deepEqual(c.snapshot(), cStart);
  const withContext = registry.open({ ...linux, navigation: { ...navigation, origin: {
    surface: 'textbook', lessonId: 'lesson-one', nodeId: 'switching', roleId: null,
  } } }).session;
  assert.equal(withContext.returnContext.safeLanding, 'textbook');
  for (const session of [a, b, c, restored, withContext]) session.close();
});

test('builder is one owner per integrated registry, conflicts fence async output, close cancels its pending run', async () => {
  const registry = createAcademyPrototypeLabRegistry();
  const independent = createAcademyPrototypeLabRegistry();
  const descriptor = launch(registry, NETWORK_BUILDER_PROTOTYPE_REF);
  const writer = registry.open(descriptor).session;
  const stale = registry.open({ ...descriptor, attemptId: 'stale-attempt' }).session;
  const inFlight = stale.observe();
  const staticDescriptor = launch(registry, CODE_LAB_PROTOTYPE_REF);
  const code = registry.open(staticDescriptor).session;
  code.dispatch({ type: 'select-rule', ruleId: 'trimmed-length' });
  const codeState = code.snapshot();
  assert.equal(writer.edit('connect-host-a').ok, true);
  const failed = await inFlight.done;
  assert.equal(failed.error, 'topology-conflict');
  noCredit(failed);
  assert.equal(inFlight.events().some(frame => frame.kind === 'stdout'), false);
  assert.throws(() => registry.open(descriptor), /topology revision conflict/);
  assert.deepEqual(stale.edit('connect-host-b'), { ok: false, reason: 'revision-conflict' });
  assert.equal(independent.builderView.currentRef().revision, descriptor.expectedTopology.revision);

  const next = launch(registry, NETWORK_BUILDER_PROTOTYPE_REF);
  const observer = registry.open(next).session;
  const pending = observer.observe();
  observer.close();
  const cancelled = await pending.done;
  assert.equal(cancelled.outcome, 'cancelled');
  noCredit(cancelled);
  assert.equal(pending.events().some(frame => frame.kind === 'stdout'), false);
  const second = registry.open(next).session;
  const saved = second.snapshot();
  assert.equal(second.edit('connect-host-b').ok, true);
  const complete = registry.open(launch(registry, NETWORK_BUILDER_PROTOTYPE_REF)).session;
  assert.equal(complete.check().passed, true);
  noCredit(complete.check());
  assert.throws(() => registry.open({ ...launch(registry, NETWORK_BUILDER_PROTOTYPE_REF), snapshot: saved }), /Incompatible lab snapshot/);
  assert.equal(complete.resetTopology().ok, true);
  const fresh = registry.open(launch(registry, NETWORK_BUILDER_PROTOTYPE_REF)).session;
  assert.equal(registry.builderView.currentRef().revision, 4);
  assert.equal(fresh.check().passed, false);
  assert.deepEqual(code.snapshot(), codeState);
  assert.equal(code.check().passed, true);
  for (const session of [writer, stale, second, complete, fresh, code]) session.close();
});

test('generic async controls cancel and reset a separate mock without crossing integrated attempts', async () => {
  const registry = createAcademyPrototypeLabRegistry();
  const code = registry.open(launch(registry, CODE_LAB_PROTOTYPE_REF)).session;
  const baseline = code.snapshot();
  const { session: mock } = createMockAsyncLabSession('isolated-async-mock');
  const attempt = mock.run('sample');
  assert.equal(mock.cancel(), true);
  const cancelled = await attempt.done;
  assert.equal(cancelled.outcome, 'cancelled');
  noCredit(cancelled);
  const pending = mock.run('sample');
  assert.equal(mock.reset(), 1);
  assert.equal((await pending.done).reason, 'reset');
  const success = await mock.run('sample').done;
  assert.equal(success.outcome, 'succeeded');
  noCredit(success);
  assert.deepEqual(code.snapshot(), baseline);
  code.close();
  mock.close();
});
