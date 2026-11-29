import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStudioPracticeJournal, STUDIO_PRACTICE_JOURNAL_SCOPE as scope } from '../src/engine/studio-practice-journal.ts';
import { createStudioJournal } from '../src/engine/studio-journal.ts';
import { createStudioResourceBridge } from '../src/engine/studio-resources.ts';
import { DEMO_CATALOG, DEMO_PRACTICE } from '../src/demo/ipDemoModule.ts';
import { STUDIO_DEMO_PRACTICE } from '../src/registry/current.ts';
import { inspectPracticeOutcome } from '../src/laboratories/core/practice-receipt.ts';
import {
  createAcademyPrototypeLabRegistry, NETWORK_BUILDER_PROTOTYPE_REF as builderRef, NETWORK_CLI_PROTOTYPE_REF as cliRef,
} from '../src/laboratories/engines/index.ts';

const navigation = { spec: {
  firstLesson: 'demo-net05-l1', defaultNode: 'switching', lessonIds: new Set(['demo-net05-l1']),
  nodeIds: new Set(['switching']), roleIds: new Set(),
} };
function fixture() {
  const registry = createAcademyPrototypeLabRegistry(), rows = new Map();
  let hook = (key, value) => rows.set(key, value);
  const storage = {
    get length() { return rows.size; }, key: i => [...rows.keys()][i] ?? null,
    getItem: key => rows.get(key) ?? null, setItem: (key, value) => hook(key, value),
  };
  const journal = () => createStudioPracticeJournal(storage, registry.inspectPractice);
  const open = (id = 'receipt-attempt', ref = cliRef, snapshot) => {
    const { scenario } = registry.list().find(({ scenario }) => scenario.id === ref.id);
    return registry.open({ attemptId: id, scenario: ref, expectedTopology: scenario.topology,
      clientCapabilities: scenario.needs, navigation, snapshot });
  };
  return { registry, rows, storage, journal, open, hook: fn => { hook = fn; } };
}
const solve = ({ session }) => {
  session.dispatch({ type: 'create-vlan', vlan: 10 });
  session.dispatch({ type: 'set-access-vlan', portId: 'access-one', vlan: 10 });
  session.dispatch({ type: 'set-admin-state', portId: 'access-one', up: true });
};

test('live registry admits exact successful typed work once; F5 history never modifies the regular journal', async () => {
  const f = fixture(), p = f.open();
  const studio = createStudioJournal(f.storage);
  const before = await studio.exportRecovery();
  assert.equal(before.ok, true);
  assert.deepEqual(f.journal().record(p), { ok: false, reason: 'incomplete' });
  solve(p);
  assert.deepEqual(f.journal().record(p), { ok: true, effect: 'recorded' });
  assert.deepEqual(f.journal().record(p), { ok: true, effect: 'no-op' });
  assert.equal(f.rows.size, 1);
  const recovered = f.journal().history(); // New receipt reader over the same persisted bytes.
  const { receipt } = f.registry.inspectPractice(p);
  assert.deepEqual(recovered, { available: true, receipts: [receipt] });
  assert.equal(receipt.outcome, 'passed');
  assert.equal(receipt.credit, 'none');
  assert.equal('completedObjectiveIds' in receipt, false);
  assert.notEqual(receipt.practice.id, DEMO_PRACTICE.id);
  assert.deepEqual(await studio.exportRecovery(), before);
  assert.deepEqual(studio.load().session.completedObjectiveIds, []);
  assert.equal(studio.load().session.assessmentSubmitted, false);
});

test('registry refuses other instances, copied handles, closed sessions, restored snapshots and bad refs or goals', () => {
  const f = fixture(), p = f.open();
  solve(p);
  for (const impostor of [{ ...p }, fixture().open(), f.open('receipt-attempt', cliRef, p.session.snapshot())]) {
    assert.deepEqual(f.journal().record(impostor), { ok: false, reason: 'invalid-attempt' });
  }
  const actual = p.session.check(), snapshot = p.session.snapshot();
  const { scenario, adapter } = f.registry.list().find(row => row.scenario.id === cliRef.id);
  assert.throws(() => f.open(undefined, { ...cliRef, revision: 90 }), /Unknown prototype scenario version/);
  for (const ref of ['scenarioRef', 'adapterRef', 'topologyRef', 'practiceRef']) {
    assert.throws(() => inspectPracticeOutcome(scenario, adapter, snapshot, {
      ...actual, [ref]: { ...actual[ref], revision: 90 },
    }), /Incompatible/);
  }
  assert.throws(() => inspectPracticeOutcome(scenario, adapter, snapshot, { ...actual, goalIds: ['bad-goal'] }), /Unverified/);
  assert.throws(() => inspectPracticeOutcome(scenario, adapter, snapshot, { ...actual, goalIds: [actual.goalIds[0], actual.goalIds[0]] }), /Unverified/);
  p.session.close();
  assert.deepEqual(f.journal().record(p), { ok: false, reason: 'invalid-attempt' });
});

test('reset wins over repeat or concurrent old-generation writes and a subsequent successful generation is independent', () => {
  const f = fixture(), p = f.open(), j = f.journal();
  solve(p);
  f.hook((key, value) => {
    f.rows.set(key, value);
    if (key.startsWith(scope + 'r:')) assert.equal(f.journal().reset(p).ok, true);
  });
  assert.deepEqual(j.record(p), { ok: false, reason: 'reset' });
  assert.deepEqual(j.record(p), { ok: false, reason: 'reset' });
  assert.deepEqual(j.history(), { available: true, receipts: [] });
  assert.deepEqual(j.reset(p), { ok: true, effect: 'no-op' });
  p.session.reset();
  solve(p);
  f.hook((key, value) => f.rows.set(key, value));
  assert.deepEqual(j.record(p), { ok: true, effect: 'recorded' });
  assert.equal(j.history().receipts[0].resetIndex, 1);
});

test('damaged records fail closed without overwrite; failed or unconfirmed persistence never reports success', () => {
  const f = fixture(), p = f.open(), j = f.journal();
  solve(p);
  f.hook(() => { throw Error('quota'); });
  assert.deepEqual(j.record(p), { ok: false, reason: 'write-failed' });
  assert.deepEqual(j.reset(p), { ok: false, reason: 'write-failed' });
  f.hook(() => {});
  assert.deepEqual(j.record(p), { ok: false, reason: 'unconfirmed' });
  assert.equal(f.rows.size, 0);
  f.hook((key, value) => f.rows.set(key, value));
  assert.equal(j.record(p).ok, true);
  const key = [...f.rows.keys()][0];
  f.rows.set(key, '<malformed>');
  assert.deepEqual(j.record(p), { ok: false, reason: 'unreadable' });
  assert.deepEqual(j.reset(p), { ok: false, reason: 'unreadable' });
  assert.deepEqual(j.history(), { available: false });
  assert.deepEqual([...f.rows.values()], ['<malformed>']);
});

test('builder reset fences the old topology and catalogue uses the same registered scenarios and compatible NET-05 ref', () => {
  const f = fixture(), j = f.journal();
  const a = f.open('builder-receipt', builderRef);
  assert.equal(a.session.edit('connect-host-a').ok, true);
  assert.deepEqual(j.record(a), { ok: false, reason: 'invalid-attempt' });
  const b = f.open('builder-receipt', builderRef);
  assert.equal(b.session.edit('connect-host-b').ok, true);
  const c = f.open('builder-receipt', builderRef);
  assert.equal(j.record(c).ok, true);
  assert.equal(j.history().receipts[0].topology.revision, 3);
  assert.equal(j.reset(c).ok, true);
  assert.equal(c.session.resetTopology().ok, true);
  assert.deepEqual(j.record(c), { ok: false, reason: 'invalid-attempt' });
  assert.deepEqual(j.history(), { available: true, receipts: [] });
  const labs = f.registry.catalog();
  assert.equal(labs.length, 6);
  assert.deepEqual(labs.flatMap(l => l.scenarios.map(s => s.id)).sort(), f.registry.list().map(e => e.scenario.id).sort());
  assert.equal(STUDIO_DEMO_PRACTICE, DEMO_CATALOG.practices[0]);
  const bridge = createStudioResourceBridge('/netops-academy/');
  const parsed = bridge.read(new URL(bridge.practiceHref(), 'https://example.test'));
  assert.deepEqual(parsed.route.target.activity, { id: DEMO_PRACTICE.id, revision: DEMO_PRACTICE.revision });
});
