import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createLinuxLabPrototypeRegistry, LINUX_LAB_PROTOTYPE_REF,
} from '../src/laboratories/engines/linux-lab/index.ts';

const navigation = {
  spec: {
    firstLesson: 'lesson-one', defaultNode: 'linux-net',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['linux-net']), roleIds: new Set(),
  },
};
const registry = createLinuxLabPrototypeRegistry();
const launch = {
  scenario: LINUX_LAB_PROTOTYPE_REF, attemptId: 'linux-fixture-one', navigation,
  clientCapabilities: registry.list()[0].scenario.needs,
};
const prefix = { type: 'set-prefix', interfaceId: 'eth-zero', prefix: 26 };
const enable = { type: 'set-admin-state', interfaceId: 'eth-zero', up: true };

test('Linux public model is a bounded fixture, not a shell, host or catalogue runner', () => {
  const [{ scenario, adapter }] = registry.list();
  assert.equal(adapter.kind, 'linux-lab');
  assert.equal(adapter.execution, 'simulation');
  assert.equal(scenario.topology.links.length, 1);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  const session = registry.open({ ...launch, clientCapabilities: [...launch.clientCapabilities, 'console'] });
  assert.equal(session.capabilities.includes('console'), false);
  assert.deepEqual(session.snapshot().state,
    { interfaceId: 'eth-zero', address: '192.0.2.18', gateway: '192.0.2.33', prefix: 27, adminUp: false });
  assert.equal(session.check().passed, false);
});

test('Linux distinguishes arithmetic membership from the exact plan and administrative state', () => {
  const session = registry.open(launch);
  session.dispatch({ ...prefix, prefix: 25 });
  assert.deepEqual(session.check().goalIds, ['gateway-same-subnet']);
  session.dispatch(enable);
  assert.equal(session.check().passed, false, 'same subnet alone is not exact plan evidence');
  session.dispatch(prefix);
  const check = session.check();
  assert.deepEqual(check.goalIds, ['prefix-matches-plan', 'gateway-same-subnet', 'interface-admin-up']);
  assert.equal(check.credit, 'none');
  assert.equal(check.passed, true);
  const reverse = registry.open({ ...launch, attemptId: 'linux-fixture-two' });
  reverse.dispatch(prefix); reverse.dispatch(enable);
  assert.deepEqual(reverse.snapshot().state, session.snapshot().state);
  assert.deepEqual(reverse.check().goalIds, check.goalIds);
  session.dispatch({ ...prefix, prefix: 27 });
  assert.deepEqual(session.check().goalIds, ['interface-admin-up']);
});

test('Linux rejects commands, out-of-bounds prefixes and edits outside the known interface', () => {
  const session = registry.open(launch);
  const start = session.snapshot();
  for (const command of ['ip addr', 'ping', { ...prefix, prefix: 23 }, { ...prefix, prefix: 31 },
    { ...prefix, prefix: '26' }, { ...prefix, interfaceId: 'eth-one' }, { ...enable, hostname: 'outside' }]) {
    assert.throws(() => session.dispatch(command), /Unsupported lab action/);
  }
  assert.deepEqual(session.snapshot(), start);
});

test('Linux exact snapshot restores without real execution and reset restores the starting mismatch', () => {
  const session = registry.open(launch);
  session.dispatch(prefix); session.dispatch(enable);
  const saved = JSON.parse(JSON.stringify(session.snapshot()));
  assert.equal(registry.open({ ...launch, snapshot: saved }).check().passed, true);
  assert.throws(() => registry.open({ ...launch, snapshot: { ...saved, topologyRef: { ...saved.topologyRef, revision: 2 } } }), /Incompatible lab snapshot/);
  assert.throws(() => registry.open({ ...launch, snapshot: { ...saved, state: { ...saved.state, gateway: '192.0.2.99' } } }), /Invalid lab snapshot state/);
  assert.throws(() => registry.open({ ...launch, attemptId: 'linux-foreign', snapshot: saved }), /Incompatible lab snapshot/);
  assert.equal(session.reset().resetIndex, 1);
  assert.equal(session.check().passed, false);
});
