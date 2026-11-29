import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createPacketLabPrototypeRegistry, PACKET_LAB_PROTOTYPE_REF,
  readPacketLabFilteredTrace, readPacketLabObservation,
} from '../src/laboratories/engines/packet-lab/index.ts';

const registry = createPacketLabPrototypeRegistry();
const [{ scenario }] = registry.list();
const launch = {
  scenario: PACKET_LAB_PROTOTYPE_REF, attemptId: 'packet-filter-fixture', clientCapabilities: scenario.needs,
  navigation: { spec: { firstLesson: 'lesson-one', defaultNode: 'osi-tcpip',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['osi-tcpip']), roleIds: new Set() } },
};
const filtered = (kind, value) => readPacketLabFilteredTrace(scenario.topology, { kind, value });

test('fixture filters distinguish observing the same IPv4 frame from counting multiple packets', () => {
  for (const [where, expected] of [['sender-nic', [1]], ['gateway-ingress', [2, 3]]]) {
    const result = filtered('observation-point', where);
    assert.deepEqual(result.rows.map(row => row.ordinal), expected);
    assert.equal(result.observationCount, expected.length);
    assert.equal(result.packetCount, 1);
    for (const row of result.rows) {
      assert.deepEqual(row, readPacketLabObservation(scenario.topology, row.packetId, row.step, row.endpoint));
    }
  }
  const byGatewayMac = filtered('ethernet-destination', 'gateway-mac');
  const byReceiverIp = filtered('ipv4-destination', 'receiver-ipv4');
  assert.deepEqual(byGatewayMac, byReceiverIp);
  assert.equal(byGatewayMac.observationCount, 3);
  assert.equal(byGatewayMac.packetCount, 1);
  assert(byGatewayMac.rows.every(row => row.ethernet.destination === '02:00:00:00:01:01' &&
    row.ipv4.destination === '198.51.100.20'));
});

test('source is a valid fixture address but not a destination; zero results are distinct from invalid filters', () => {
  const empty = { rows: [], observationCount: 0, packetCount: 0 };
  assert.deepEqual(filtered('ethernet-destination', 'sender-mac'), empty);
  assert.deepEqual(filtered('ipv4-destination', 'sender-ipv4'), empty);
  for (const filter of [
    'any', null, { kind: 'source', value: 'sender-ipv4' }, { kind: 'observation-point', value: 'external' },
    { kind: 'ipv4-destination', value: '198.51.100.20' }, { kind: 'ipv4-destination', value: 'gateway-mac' },
    { kind: 'ethernet-destination', value: 'gateway-mac', expression: 'placeholder' },
    { kind: 'ethernet-destination', get value() { throw Error('used a non-data selector'); } },
  ]) {
    assert.throws(() => readPacketLabFilteredTrace(scenario.topology, filter), /Unsupported fixture trace filter/);
  }
  const filter = { kind: 'ipv4-destination', value: 'sender-ipv4' };
  assert.throws(() => readPacketLabFilteredTrace({ ...scenario.topology, revision: 2 }, filter), /Incompatible fixture topology/);
  assert.throws(() => readPacketLabFilteredTrace({ ...scenario.topology, links: [] }, filter), /unmapped fixture port/);
});

test('read-only projection never changes Studio-compatible state, evidence, or shared fixture data', () => {
  const session = registry.open(launch);
  const initial = session.snapshot();
  const projection = filtered('ipv4-destination', 'receiver-ipv4');
  projection.rows[0].ipv4.destination = 'changed copy';
  assert.deepEqual(session.snapshot(), initial);
  assert.equal(session.check().credit, 'none');
  assert.equal(session.check().passed, false);
  assert.equal(filtered('ipv4-destination', 'receiver-ipv4').rows[0].ipv4.destination, '198.51.100.20');
  session.dispatch({ type: 'answer', macChoice: 'local-gateway', ipChoice: 'final-receiver' });
  const saved = session.snapshot();
  filtered('observation-point', 'gateway-ingress');
  assert.deepEqual(registry.open({ ...launch, snapshot: saved }).snapshot(), saved);
  assert.deepEqual(session.snapshot(), saved);
  assert.equal(session.check().passed, true);
  assert.equal(session.check().credit, 'none');
});
