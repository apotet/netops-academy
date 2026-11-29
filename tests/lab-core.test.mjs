import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LAB_KINDS, MOCK_LAB_SCENARIO, createLabRegistry, createMockLabRegistry, defineLabScenario, validateLabTopology,
} from '../src/laboratories/core/index.ts';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';

const spec = {
  firstLesson: 'lesson-a', defaultNode: 'ip-addressing', lessonIds: new Set(['lesson-a', 'lesson-b']),
  nodeIds: new Set(['ip-addressing', 'switching']), roleIds: new Set(['network-engineer']),
};
const origin = { surface: 'textbook', lessonId: 'lesson-b', nodeId: 'switching', roleId: 'network-engineer' };
const launch = {
  scenario: { id: MOCK_LAB_SCENARIO.id, revision: MOCK_LAB_SCENARIO.revision },
  attemptId: 'attempt-one', clientCapabilities: MOCK_LAB_SCENARIO.needs, navigation: { spec, origin },
};
const port = (nodeId, up = true) => ({ type: 'set-port', nodeId, portId: 'one', up });
const upSwitch = port('switch'), upStation = port('station');

test('all six engine interfaces are named; only mock can be opened, and public catalog stays empty', () => {
  assert.deepEqual(LAB_KINDS, ['network-cli', 'linux-lab', 'packet-lab', 'network-builder', 'code-lab', 'cloud-lab']);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  const registry = createMockLabRegistry();
  const entries = registry.list();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].adapter.execution, 'simulation');
  assert.throws(() => registry.open({ ...launch, scenario: { ...launch.scenario, revision: 2 } }), /Unknown lab scenario version/);
  assert.throws(() => registry.open({ ...launch, scenario: { ...launch.scenario, id: 'linux-lab' } }), /Unknown lab scenario version/);
  assert.throws(() => registry.open({ ...launch, clientCapabilities: ['topology', 'typed-actions', 'check-goals'] }), /Unsupported lab capabilities/);
  assert.throws(() => registry.open({ ...launch, clientCapabilities: [...launch.clientCapabilities, 'host-execution'] }), /Unsupported lab capabilities/);
  assert.throws(() => registry.open({ ...launch, clientCapabilities: [...launch.clientCapabilities, 'topology'] }), /Unsupported lab capabilities/);
  const session = registry.open({ ...launch, clientCapabilities: [...launch.clientCapabilities, 'console'] });
  assert.deepEqual(session.capabilities, launch.clientCapabilities);
  assert.equal(session.capabilities.includes('console'), false);
  entries[0].scenario.topology.nodes[0].ports.length = 0;
  assert.equal(registry.list()[0].scenario.topology.nodes[0].ports.length, 1);
});

test('state, not action order, determines reproducible experimental observations with no credit', () => {
  const registry = createMockLabRegistry();
  const session = registry.open(launch);
  const reverse = registry.open(launch);
  assert.equal(session.check().passed, false);
  session.dispatch(upSwitch);
  assert.equal(session.check().passed, false);
  session.dispatch(upStation);
  reverse.dispatch(upStation);
  reverse.dispatch(upSwitch);
  const done = session.check();
  assert.deepEqual(done, reverse.check());
  assert.deepEqual(done.goalIds, ['both-ports-enabled']);
  assert.equal(done.passed, true);
  assert.equal(done.kind, 'lab-observation');
  assert.equal(done.execution, 'simulation');
  assert.equal(done.credit, 'none');
  assert.equal('completedObjectiveIds' in done, false);
  assert.equal('practice' in done, false);
  session.dispatch(port('station', false));
  assert.equal(session.check().passed, false, 'past actions are not sufficient evidence');
  assert.equal(done.passed, true, 'earlier observation cannot mutate with runner');
});

test('mock rejects raw input and invalid locators without modifying the model', () => {
  const session = createMockLabRegistry().open(launch);
  const start = session.snapshot();
  for (const input of ['arbitrary command', null, {}, port('other'), { ...upSwitch, up: 'true' }, { ...upSwitch, extra: 'ignored?' }]) {
    assert.throws(() => session.dispatch(input), /Unsupported lab action/);
    assert.deepEqual(session.snapshot(), start);
  }
  start.state.enabledPorts.push('switch/one');
  assert.deepEqual(session.snapshot().state.enabledPorts, []);
});

test('reset, lifecycle close and exact snapshot restoration are isolated', () => {
  const registry = createMockLabRegistry();
  const session = registry.open(launch);
  session.dispatch(upSwitch);
  const original = session.dispatch(upStation);
  const restored = registry.open({ ...launch, snapshot: JSON.parse(JSON.stringify(original)) });
  assert.deepEqual(restored.snapshot(), original);
  assert.equal(restored.check().passed, true);
  const afterReset = restored.reset();
  assert.equal(afterReset.attemptId, launch.attemptId);
  assert.equal(afterReset.resetIndex, 1);
  assert.equal(restored.check().passed, false);
  assert.equal(session.check().passed, true);
  assert.equal(session.check().resetIndex, 0);
  restored.close();
  restored.close();
  for (const run of [restored.check, restored.snapshot, restored.reset, () => restored.dispatch(upSwitch)]) {
    assert.throws(run, /Lab session is closed/);
  }
});

test('snapshot validates exact revisions, attempt, epoch, schema, and input shape', () => {
  const registry = createMockLabRegistry();
  const s = registry.open(launch).snapshot();
  for (const bad of [
    { ...s, schema: 2 }, { ...s, attemptId: 'attempt-two' }, { ...s, resetIndex: -1 },
    { ...s, scenarioRef: { ...s.scenarioRef, revision: 2 } },
    { ...s, adapterRef: { ...s.adapterRef, revision: 2 } },
    { ...s, topologyRef: { ...s.topologyRef, revision: 2 } },
  ]) assert.throws(() => registry.open({ ...launch, snapshot: bad }), /Incompatible lab snapshot/);
  for (const bad of [{}, { enabledPorts: ['invalid/one'] }, { enabledPorts: ['switch/one', 'switch/one'] },
    { enabledPorts: [], extra: true }, { enabledPorts: new Date() }]) {
    assert.throws(() => registry.open({ ...launch, snapshot: { ...s, state: bad } }), /Invalid lab snapshot state/);
  }
});

test('exact textbook return is allowlisted, not recovered from an arbitrary URL or snapshot', () => {
  const registry = createMockLabRegistry();
  const good = registry.open(launch);
  assert.deepEqual(good.returnContext, { frame: origin, safeLanding: 'textbook' });
  assert.equal('returnContext' in good.snapshot(), false);
  for (const input of [null, 'https://other.invalid/', { ...origin, lessonId: 'unknown' }, { ...origin, surface: 'progress' }]) {
    const direct = registry.open({ ...launch, navigation: { spec, origin: input } });
    assert.deepEqual(direct.returnContext, {
      safeLanding: 'practice',
      frame: { surface: 'practice', lessonId: 'lesson-a', nodeId: 'ip-addressing', roleId: null },
    });
  }
});

test('common topology rejects dangling/duplicate identities and exact registration versions are unique', () => {
  const t = MOCK_LAB_SCENARIO.topology;
  validateLabTopology(t);
  assert.throws(() => validateLabTopology({ ...t, nodes: [...t.nodes, t.nodes[0]] }), /node ID/);
  assert.throws(() => validateLabTopology({ ...t, nodes: [t.nodes[0]] }), /endpoints/);
  assert.throws(() => validateLabTopology({ ...t, links: [...t.links, { ...t.links[0], id: 'link-two' }] }), /Duplicate lab link endpoints/);

  const info = {
    id: 'adapter', revision: 1, execution: 'simulation', kind: 'network-cli',
    capabilities: MOCK_LAB_SCENARIO.needs,
  };
  const localAdapter = {
    info, initial: () => ({}), decodeState: () => ({}), parseAction: () => ({}), apply: state => state, achieved: () => [],
  };
  const entry = defineLabScenario(MOCK_LAB_SCENARIO, localAdapter);
  assert.throws(() => createLabRegistry([entry, entry]), /duplicate lab registry entry/);
  assert.throws(() => defineLabScenario(MOCK_LAB_SCENARIO, { ...localAdapter, info: { ...info, execution: 'real' } }), /Invalid lab scenario/);
  assert.throws(() => defineLabScenario(MOCK_LAB_SCENARIO, { ...localAdapter, info: { ...info, capabilities: [] } }), /Invalid lab scenario/);
});

test('public mock declaration cannot mutate the meaning of the same scenario revision', () => {
  const original = createMockLabRegistry().list();
  assert.throws(() => { MOCK_LAB_SCENARIO.title = 'mutated'; }, TypeError);
  assert.throws(() => { MOCK_LAB_SCENARIO.topology.nodes[0].ports[0].id = 'different'; }, TypeError);
  assert.throws(() => MOCK_LAB_SCENARIO.goals.push({id:'extra',label:'Extra'}), TypeError);
  assert.deepEqual(createMockLabRegistry().list(), original);
});
