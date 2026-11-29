import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createLinuxLabTraversalRegistry, LINUX_LAB_TRAVERSAL_ENTRIES, LINUX_LAB_TRAVERSAL_REF,
} from '../src/laboratories/engines/linux-lab/traversal.ts';
import {
  createLinuxLabPrototypeRegistry, createLinuxLabPermissionsRegistry,
  LINUX_LAB_PROTOTYPE_REF, LINUX_LAB_PERMISSIONS_REF,
} from '../src/laboratories/engines/linux-lab/index.ts';

const registry = createLinuxLabTraversalRegistry();
const [{ scenario, adapter }] = registry.list();
const navigation = { spec: {
  firstLesson: 'lesson-one', defaultNode: 'linux', lessonIds: new Set(['lesson-one']),
  nodeIds: new Set(['linux']), roleIds: new Set(),
} };
const launch = { scenario: LINUX_LAB_TRAVERSAL_REF, attemptId: 'traversal-test', navigation, clientCapabilities: scenario.needs };
const choose = entryId => ({ type: 'identify-blocker', entryId });

test('exercise diagnoses directory search (x), not listing (r) or file read', () => {
  assert.deepEqual(LINUX_LAB_TRAVERSAL_ENTRIES.map(({ id, kind, read, search }) => [id, kind, read, search]), [
    ['workspace', 'directory', false, true],
    ['reports', 'directory', true, false],
    ['daily-report', 'file', true, null],
  ]);
  const session = registry.open(launch);
  assert.deepEqual(session.snapshot().state, { selectedEntryId: null });
  assert.deepEqual(session.check().goalIds, []);
  for (const choice of ['workspace', 'daily-report']) {
    assert.deepEqual(session.dispatch(choose(choice)).state, { selectedEntryId: choice });
    assert.equal(session.check().passed, false);
  }
  session.dispatch(choose('reports'));
  const result = session.check();
  assert.equal(result.passed, true);
  assert.deepEqual(result.goalIds, ['identify-traversal-blocker']);
  assert.equal(result.kind, 'lab-observation');
  assert.equal(result.execution, 'simulation');
  assert.equal(result.credit, 'none');
  session.dispatch(choose('daily-report'));
  assert.equal(session.check().passed, false, 'a new choice replaces the prior observation');
});

test('isolated registry, readonly fixture metadata, no console or catalog credit', () => {
  const a = registry.open(launch);
  const b = registry.open({ ...launch, attemptId: 'second-traversal-test' });
  a.dispatch(choose('reports'));
  assert(a.check().passed);
  assert.equal(b.check().passed, false);
  assert.deepEqual(b.snapshot().state, { selectedEntryId: null });
  assert.equal(adapter.execution, 'simulation');
  assert.deepEqual(a.capabilities, ['typed-actions', 'check-goals', 'snapshot']);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  const listRefs = source => source.list().map(({ scenario }) => ({ id: scenario.id, revision: scenario.revision }));
  assert.deepEqual(listRefs(createLinuxLabPrototypeRegistry()), [LINUX_LAB_PROTOTYPE_REF]);
  assert.deepEqual(listRefs(createLinuxLabPermissionsRegistry()), [LINUX_LAB_PERMISSIONS_REF]);
  assert(Object.isFrozen(LINUX_LAB_TRAVERSAL_ENTRIES) && LINUX_LAB_TRAVERSAL_ENTRIES.every(Object.isFrozen));
  assert.throws(() => { LINUX_LAB_TRAVERSAL_ENTRIES[1].search = true; }, TypeError);
});

test('invalid instructions do not mutate state or execute getters; reset clears the diagnosis', () => {
  const session = registry.open(launch);
  session.dispatch(choose('reports'));
  const selected = session.snapshot();
  const accessor = { type: 'identify-blocker', get entryId() { throw new Error('unexpected getter'); } };
  const inherited = Object.assign(Object.create({ extra: true }), choose('reports'));
  for (const action of ['cat reports', 'chmod 777 reports', { type: 'read-file', entryId: 'daily-report' },
    choose('../reports'), choose('/etc/passwd'), choose('unknown'), choose(null), { ...choose('reports'), path: '/tmp' },
    { ...choose('reports'), [Symbol('extra')]: true }, inherited, accessor]) {
    assert.throws(() => session.dispatch(action), /Unsupported lab action/);
    assert.deepEqual(session.snapshot(), selected);
  }
  assert.throws(() => registry.open({ ...launch, snapshot: {
    ...selected, state: { selectedEntryId: 'reports', read: true, search: true },
  } }), /Invalid lab snapshot state/);
  assert.throws(() => registry.open({ ...launch, snapshot: {
    ...selected, state: { selectedEntryId: '/etc/passwd' },
  } }), /Invalid lab snapshot state/);
  assert.throws(() => registry.open({ ...launch, attemptId: 'different-traversal', snapshot: selected }), /Incompatible lab snapshot/);
  assert.equal(registry.open({ ...launch, snapshot: selected }).check().passed, true, 'core in-memory snapshot round trip');
  assert.deepEqual(session.reset().state, { selectedEntryId: null });
  assert.equal(session.check().passed, false);
  assert.equal(session.check().credit, 'none');
});
