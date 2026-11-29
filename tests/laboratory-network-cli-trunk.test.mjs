import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createNetworkCliTrunkRegistry, NETWORK_CLI_TRUNK_REF,
  createNetworkCliPrototypeRegistry, NETWORK_CLI_PROTOTYPE_REF,
} from '../src/laboratories/engines/network-cli/index.ts';

const registry = createNetworkCliTrunkRegistry();
const [{ scenario, adapter }] = registry.list();
const navigation = { spec: {
  firstLesson: 'lesson-one', defaultNode: 'switching', lessonIds: new Set(['lesson-one']),
  nodeIds: new Set(['switching']), roleIds: new Set(),
} };
const launch = { scenario: NETWORK_CLI_TRUNK_REF, attemptId: 'trunk-attempt-one', navigation, clientCapabilities: scenario.needs };
const access = { type: 'set-access-vlan', switchId: 'switch-east', vlan: 10 };
const allowTen = { type: 'set-trunk-allow', switchId: 'switch-east', vlan: 10, allowed: true };
const excludeEast = { ...allowTen, vlan: 20, allowed: false };
const excludeWest = { ...excludeEast, switchId: 'switch-west' };
const solve = [access, allowTen, excludeEast, excludeWest];

test('trunk fixture is explicit, kept separate from the original registry, and is not a console or a course', () => {
  const session = registry.open(launch);
  assert.equal(scenario.topology.nodes.length, 4);
  assert.equal(scenario.topology.links.length, 3);
  assert.equal(adapter.execution, 'simulation');
  assert.equal(session.capabilities.includes('console'), false);
  assert.deepEqual(createNetworkCliPrototypeRegistry().list().map(({ scenario }) =>
    ({ id: scenario.id, revision: scenario.revision })), [NETWORK_CLI_PROTOTYPE_REF]);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.deepEqual(session.check().goalIds, []);
});

test('one-sided allow, matching access and VLAN isolation are independent current-state goals', () => {
  const session = registry.open(launch);
  session.dispatch(access);
  assert.deepEqual(session.check().goalIds, ['access-pair-vlan-ten']);
  session.dispatch(allowTen);
  assert.deepEqual(session.check().goalIds, ['access-pair-vlan-ten', 'trunk-pair-vlan-ten']);
  session.dispatch(excludeEast);
  assert.equal(session.check().passed, false);
  session.dispatch(excludeWest);
  assert.equal(session.check().passed, true);
  const alternative = registry.open({ ...launch, attemptId: 'trunk-attempt-two' });
  [...solve].reverse().forEach(action => alternative.dispatch(action));
  assert.deepEqual(alternative.snapshot().state, session.snapshot().state);
  assert.equal(alternative.check().credit, 'none');
  session.dispatch({ ...allowTen, allowed: false });
  assert.equal(session.check().passed, false);
});

test('trunk typed fixture never executes strings, runs accessors or commits invalid state', () => {
  const session = registry.open(launch);
  const initial = session.snapshot();
  const malformed = { ...access };
  Object.defineProperty(malformed, 'vlan', { enumerable: true, get() { throw new Error('unexpected accessor'); } });
  for (const action of ['switchport trunk allowed vlan 10', { ...access, vlan: 4095 },
    { ...allowTen, allowed: 'true' }, { ...allowTen, switchId: 'remote' }, { ...access, command: 'show vlan' }, malformed]) {
    assert.throws(() => session.dispatch(action), /Unsupported lab action/);
    assert.deepEqual(session.snapshot(), initial);
  }
  solve.forEach(action => session.dispatch(action));
  const snapshot = JSON.parse(JSON.stringify(session.snapshot()));
  assert.equal(registry.open({ ...launch, snapshot }).check().passed, true);
  assert.throws(() => registry.open({ ...launch, attemptId: 'trunk-foreign', snapshot }), /Incompatible/);
  snapshot.state.east.trunkAllowed = [10, 10];
  assert.throws(() => registry.open({ ...launch, snapshot }), /Invalid lab snapshot state/);
  assert.deepEqual(session.reset().state, initial.state);
});
