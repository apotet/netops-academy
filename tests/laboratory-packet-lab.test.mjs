import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createPacketLabPrototypeRegistry, PACKET_LAB_PROTOTYPE_REF, readPacketLabObservation,
} from '../src/laboratories/engines/packet-lab/index.ts';

const registry = createPacketLabPrototypeRegistry();
const [{ scenario, adapter }] = registry.list();
const nav = { spec: {
  firstLesson: 'lesson-one', defaultNode: 'osi-tcpip',
  lessonIds: new Set(['lesson-one']), nodeIds: new Set(['osi-tcpip']), roleIds: new Set(),
} };
const launch = {
  scenario: PACKET_LAB_PROTOTYPE_REF, attemptId: 'packet-fixture-one', navigation: nav, clientCapabilities: scenario.needs,
};
const source = { nodeId: 'fixture-host', portId: 'fixture-nic' };
const ingress = { nodeId: 'fixture-router', portId: 'fixture-ingress' };
const steps = [['one-send', source], ['two-receive', ingress], ['three-compare', ingress]];
const show = ([step, port]) => ({ type: 'show', step, port, packetId: 'ipv4-fixture' });
const good = { type: 'answer', macChoice: 'local-gateway', ipChoice: 'final-receiver' };

test('isolated registry advertises only the implemented synthetic trace, no course or console', () => {
  assert.equal(registry.list().length, 1);
  assert.equal(adapter.execution, 'simulation');
  assert.equal(scenario.topology.nodes.length, 2);
  assert.equal(scenario.topology.links.length, 1);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.throws(() => registry.open({ ...launch, clientCapabilities: scenario.needs.filter(c => c !== 'packet-trace') }),
    /Unsupported lab capabilities/);
  const s = registry.open({ ...launch, clientCapabilities: [...launch.clientCapabilities, 'console'] });
  assert.deepEqual(s.capabilities, launch.clientCapabilities);
  assert.equal(s.snapshot().state.step, 'one-send');
});

test('three compiled observations show the same frame and distinguish L2 from L3 in any order', () => {
  const data = steps.map(([step, port]) => readPacketLabObservation(scenario.topology, 'ipv4-fixture', step, port));
  assert.deepEqual(data.map(o => o.ordinal), [1, 2, 3]);
  assert.deepEqual(data.map(o => o.phase), ['send', 'receive', 'compare-ingress-headers']);
  for (const obs of data) {
    assert.equal(obs.ethernet.destination, '02:00:00:00:01:01');
    assert.equal(obs.ipv4.destination, '198.51.100.20');
    assert.equal('ipv4' in obs.ethernet, false);
    assert.equal('ethernet' in obs.ipv4, false);
  }
  for (const [step, port] of [...steps].reverse()) {
    assert.deepEqual(readPacketLabObservation(scenario.topology, 'ipv4-fixture', step, port),
      data[steps.findIndex(a => a[0] === step)]);
  }
  data[0].ethernet.destination = 'modified';
  assert.equal(readPacketLabObservation(scenario.topology, 'ipv4-fixture', ...steps[0]).ethernet.destination,
    '02:00:00:00:01:01');
  const a = registry.open(launch), b = registry.open({ ...launch, attemptId: 'packet-fixture-two' });
  for (const selected of steps) a.dispatch(show(selected));
  for (const selected of [steps[1], steps[0], steps[2]]) b.dispatch(show(selected));
  assert.deepEqual(a.snapshot().state, b.snapshot().state);
});

test('no unknown packet, step or port can change state or select an arbitrary observation', () => {
  const session = registry.open(launch);
  const baseline = session.snapshot();
  const event = show(steps[1]);
  for (const bad of [
    { ...event, packetId: 'unknown' }, { ...event, port: source }, { ...event, step: 'unknown' },
    { ...event, port: { ...ingress, portId: 'unknown' } }, { ...event, script: 'not-a-source' }, 'show headers',
  ]) assert.throws(() => session.dispatch(bad), /Unknown|Unsupported/);
  assert.deepEqual(session.snapshot(), baseline);
  const { topology } = scenario;
  assert.throws(() => readPacketLabObservation({ ...topology, links: [] }, 'ipv4-fixture', ...steps[1]), /unmapped/);
  assert.throws(() => readPacketLabObservation({ ...topology, revision: 2 }, 'ipv4-fixture', ...steps[1]), /Incompatible/);
});

test('only right destinations pass without credit; reset and restore enforce all exact refs', () => {
  const session = registry.open(launch);
  session.dispatch(show(steps[2]));
  session.dispatch({ ...good, macChoice: 'final-receiver' });
  assert.equal(session.check().passed, false);
  session.dispatch({ ...good, ipChoice: 'local-gateway' });
  assert.equal(session.check().passed, false);
  session.dispatch(good);
  const observed = session.check();
  assert.equal(observed.passed, true);
  assert.equal(observed.credit, 'none');
  assert.deepEqual(observed.goalIds, ['separate-destinations']);
  assert.equal('completedObjectiveIds' in observed, false);
  const saved = JSON.parse(JSON.stringify(session.snapshot()));
  assert.deepEqual(registry.open({ ...launch, snapshot: saved }).check(), observed);
  for (const ref of ['scenarioRef', 'topologyRef', 'adapterRef']) {
    assert.throws(() => registry.open({ ...launch, snapshot: { ...saved, [ref]: { ...saved[ref], revision: 2 } } }),
      /Incompatible lab snapshot/);
  }
  assert.throws(() => registry.open({ ...launch, attemptId: 'distinct-attempt', snapshot: saved }), /Incompatible lab snapshot/);
  assert.throws(() => registry.open({ ...launch, snapshot: { ...saved, state: { ...saved.state, headers: {} } } }),
    /Invalid lab snapshot state/);
  assert.equal(session.reset().resetIndex, 1);
  assert.deepEqual(session.snapshot().state, { step: 'one-send', macChoice: null, ipChoice: null });
  assert.equal(session.check().passed, false);
});
