import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createLinuxLabPermissionsRegistry, LINUX_LAB_PERMISSIONS_REF,
  createLinuxLabPrototypeRegistry, LINUX_LAB_PROTOTYPE_REF,
} from '../src/laboratories/engines/linux-lab/index.ts';

const registry = createLinuxLabPermissionsRegistry();
const [{ scenario, adapter }] = registry.list();
const navigation = { spec: {
  firstLesson: 'lesson-one', defaultNode: 'linux', lessonIds: new Set(['lesson-one']),
  nodeIds: new Set(['linux']), roleIds: new Set(),
} };
const launch = { scenario: LINUX_LAB_PERMISSIONS_REF, attemptId: 'permission-attempt-one', navigation, clientCapabilities: scenario.needs };
const mode = { type: 'set-mode', fileId: 'practice-note', mode: '0640' };
const group = { type: 'set-group', fileId: 'practice-note', group: 'review' };
const owner = { type: 'set-owner', fileId: 'practice-note', owner: 'reviewer' };

test('virtual file fixture is separate from the address registry and advertises no terminal', () => {
  const session = registry.open(launch);
  assert.equal(adapter.execution, 'simulation');
  assert.equal(session.capabilities.includes('console'), false);
  assert.deepEqual(createLinuxLabPrototypeRegistry().list().map(({ scenario }) =>
    ({ id: scenario.id, revision: scenario.revision })), [LINUX_LAB_PROTOTYPE_REF]);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.deepEqual(session.check().goalIds, ['learner-owns-note', 'reviewers-read-only']);
  assert.equal(session.check().passed, false);
});

test('fixed owner/group/others precedence and least-access state drive the goals', () => {
  const a = registry.open(launch);
  a.dispatch(mode);
  assert.deepEqual(a.check().goalIds, ['learner-owns-note', 'others-no-access']);
  a.dispatch(group);
  const b = registry.open({ ...launch, attemptId: 'permission-attempt-two' });
  b.dispatch(group); b.dispatch(mode);
  assert.deepEqual(a.snapshot().state, b.snapshot().state);
  assert.equal(a.check().passed, true);
  assert.equal(a.check().credit, 'none');
  a.dispatch({ ...mode, mode: '0660' });
  assert.deepEqual(a.check().goalIds, ['learner-owns-note', 'others-no-access']);
  a.dispatch(mode); a.dispatch(owner);
  assert.deepEqual(a.check().goalIds, ['others-no-access']);
  a.dispatch({ ...owner, owner: 'learner' });
  assert.equal(a.check().passed, true);
});

test('virtual fixture rejects host-like actions, accessors and corrupted identity before mutation', () => {
  const session = registry.open(launch);
  const initial = session.snapshot();
  const malformed = { ...mode };
  Object.defineProperty(malformed, 'mode', { enumerable: true, get() { throw new Error('unexpected accessor'); } });
  for (const action of ['chmod 640 practice-note', { ...mode, fileId: '../practice-note' },
    { ...mode, mode: '0777' }, { ...mode, mode: 640 }, { ...group, group: 'root' }, { ...mode, path: '/tmp/note' }, malformed]) {
    assert.throws(() => session.dispatch(action), /Unsupported lab action/);
    assert.deepEqual(session.snapshot(), initial);
  }
  session.dispatch(mode); session.dispatch(group);
  const snapshot = JSON.parse(JSON.stringify(session.snapshot()));
  assert.equal(registry.open({ ...launch, snapshot }).check().passed, true);
  assert.throws(() => registry.open({ ...launch, attemptId: 'permissions-foreign', snapshot }), /Incompatible/);
  snapshot.state.owner = 'root';
  assert.throws(() => registry.open({ ...launch, snapshot }), /Invalid lab snapshot state/);
  assert.deepEqual(session.reset().state, initial.state);
});
