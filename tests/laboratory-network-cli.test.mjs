import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createNetworkCliPrototypeRegistry, NETWORK_CLI_PROTOTYPE_REF,
} from '../src/laboratories/engines/network-cli/index.ts';

const navigation = {
  spec: {
    firstLesson: 'lesson-one', defaultNode: 'switching',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['switching']), roleIds: new Set(),
  },
};
const registry = createNetworkCliPrototypeRegistry();
const launch = {
  scenario: NETWORK_CLI_PROTOTYPE_REF, attemptId: 'cli-fixture-one', navigation,
  clientCapabilities: registry.list()[0].scenario.needs,
};
const plant = { type: 'create-vlan', vlan: 10 };
const bind = { type: 'set-access-vlan', portId: 'access-one', vlan: 10 };
const enable = { type: 'set-admin-state', portId: 'access-one', up: true };

test('public CLI adapter joins the frozen registry without advertising a console or the catalogue', () => {
  const [{ scenario, adapter }] = registry.list();
  assert.equal(adapter.kind, 'network-cli');
  assert.equal(adapter.execution, 'simulation');
  assert.equal(scenario.topology.nodes.length, 2);
  assert.equal(scenario.topology.links.length, 1);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  const session = registry.open({ ...launch, clientCapabilities: [...launch.clientCapabilities, 'console'] });
  assert.equal(session.capabilities.includes('console'), false);
  assert.deepEqual(session.snapshot().state, { vlans: [1], accessVlan: null, adminUp: false });
  assert.equal(session.check().passed, false);
});

test('CLI goals follow final configuration, not action order or historical command presence', () => {
  const a = registry.open(launch);
  const b = registry.open({ ...launch, attemptId: 'cli-fixture-two' });
  for (const action of [plant, bind, enable, plant]) a.dispatch(action);
  for (const action of [enable, plant, bind]) b.dispatch(action);
  assert.deepEqual(a.snapshot().state, b.snapshot().state);
  assert.deepEqual(a.check().goalIds, ['vlan-ten-exists', 'access-vlan-ten', 'access-admin-up']);
  assert.deepEqual(b.check().goalIds, a.check().goalIds);
  assert.equal(a.check().passed, true);
  assert.equal(a.check().credit, 'none');
  assert.equal('completedObjectiveIds' in a.check(), false);
  a.dispatch({ ...enable, up: false });
  assert.equal(a.check().passed, false);
});

test('CLI rejects bad vocabulary, VLAN and dependency without changing state', () => {
  const session = registry.open(launch);
  const base = session.snapshot();
  assert.throws(() => session.dispatch(bind), /before assigning/);
  for (const input of ['show vlan', { ...plant, vlan: 0 }, { ...plant, vlan: 4095 },
    { ...plant, vlan: '10' }, { ...bind, portId: 'foreign-port' }, { ...enable, shell: true }]) {
    assert.throws(() => session.dispatch(input), /Unsupported lab action/);
  }
  assert.deepEqual(session.snapshot(), base);
});

test('CLI lifecycle rejects invalid/cross-attempt snapshots and reset clears the lab only', () => {
  const session = registry.open(launch);
  session.dispatch(plant); session.dispatch(bind); session.dispatch(enable);
  const saved = JSON.parse(JSON.stringify(session.snapshot()));
  assert.equal(registry.open({ ...launch, snapshot: saved }).check().passed, true);
  assert.throws(() => registry.open({ ...launch, attemptId: 'cli-foreign', snapshot: saved }), /Incompatible lab snapshot/);
  assert.throws(() => registry.open({ ...launch, snapshot: { ...saved, state: { ...saved.state, accessVlan: 90 } } }), /Invalid lab snapshot state/);
  const restarted = session.reset();
  assert.equal(restarted.resetIndex, 1);
  assert.equal(session.check().passed, false);
  assert.deepEqual(restarted.state, { vlans: [1], accessVlan: null, adminUp: false });
});
