import { sameRef } from '../../../contracts/catalog.ts';
import {
  createLabRegistry, defineLabScenario, endpointKey, type LabAdapter, type LabEndpoint, type LabScenario,
  type LabState, type LabTopology,
} from '../../core/index.ts';

const SOURCE = { nodeId: 'fixture-host', portId: 'fixture-nic' } as const;
const INGRESS = { nodeId: 'fixture-router', portId: 'fixture-ingress' } as const;
const FRAME = 'ipv4-fixture';
const HEADERS = {
  ethernet: { source: '02:00:00:00:01:10', destination: '02:00:00:00:01:01' },
  ipv4: { source: '192.0.2.10', destination: '198.51.100.20' },
} as const;
const STEPS = {
  'one-send': { ordinal: 1, endpoint: SOURCE, phase: 'send' },
  'two-receive': { ordinal: 2, endpoint: INGRESS, phase: 'receive' },
  'three-compare': { ordinal: 3, endpoint: INGRESS, phase: 'compare-ingress-headers' },
} as const;
type Step = keyof typeof STEPS;
const knownStep = (input: unknown): input is Step => typeof input === 'string' && Object.hasOwn(STEPS, input);
const capabilities = ['topology', 'typed-actions', 'check-goals', 'snapshot', 'packet-trace'] as const;
const scenario = {
  id: 'packet-lab-ingress-prototype', revision: 1, kind: 'packet-lab',
  title: 'Один синтетический кадр: MAC шлюза и IP назначения',
  practiceRef: { id: 'packet-lab-ingress-fixture', revision: 1 },
  needs: capabilities,
  topology: {
    id: 'packet-lab-ingress-topology', revision: 1,
    nodes: [
      { id: SOURCE.nodeId, kind: 'host', label: 'Учебный ПК', ports: [{ id: SOURCE.portId, label: 'NIC' }] },
      { id: INGRESS.nodeId, kind: 'device', label: 'Учебный шлюз', ports: [{ id: INGRESS.portId, label: 'Вход' }] },
    ],
    links: [{ id: 'fixture-segment', endpoints: [SOURCE, INGRESS] }],
  },
  goals: [{ id: 'separate-destinations', label: 'Различить MAC шлюза и IP конечного получателя' }],
} as const satisfies LabScenario;

export const PACKET_LAB_PROTOTYPE_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });
const isRecord = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input);
const exact = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
function matchesEndpoint(value: unknown, expected: LabEndpoint): boolean {
  return isRecord(value) && exact(value, ['nodeId', 'portId']) &&
    value.nodeId === expected.nodeId && value.portId === expected.portId;
}

/** Pure projection of one prewritten ingress frame, never a capture or a forwarding engine. */
export function readPacketLabObservation(topology: LabTopology, packet: unknown, step: unknown, port: unknown) {
  if (packet !== FRAME || !knownStep(step)) throw new Error('Unknown fixture packet or step');
  if (!sameRef(topology, scenario.topology)) throw new Error('Incompatible fixture topology');
  const entry = STEPS[step];
  const hasPort = (endpoint: LabEndpoint) => topology.nodes
    .find(node => node.id === endpoint.nodeId)?.ports.some(port => port.id === endpoint.portId);
  const segment = topology.links.find(l => l.id === scenario.topology.links[0].id);
  if (!matchesEndpoint(port, entry.endpoint) || ![SOURCE, INGRESS].every(hasPort) ||
      !segment || segment.endpoints.length !== 2 ||
      ![SOURCE, INGRESS].every(expected => segment.endpoints.some(end => endpointKey(end) === endpointKey(expected)))) {
    throw new Error('Unknown or unmapped fixture port');
  }
  return structuredClone({ packetId: FRAME, step, ...entry, ...HEADERS });
}

/** Only named observation points and exact addresses from this exercise are selectable. */
export type PacketLabTraceFilter =
  | { readonly kind: 'observation-point'; readonly value: 'sender-nic' | 'gateway-ingress' }
  | { readonly kind: 'ethernet-destination'; readonly value: 'sender-mac' | 'gateway-mac' }
  | { readonly kind: 'ipv4-destination'; readonly value: 'sender-ipv4' | 'receiver-ipv4' };

function validTraceFilter(input: unknown): input is PacketLabTraceFilter {
  if (!isRecord(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null) ||
      Reflect.ownKeys(input).length !== 2 ||
      !['kind', 'value'].every(k => {
        const descriptor = Object.getOwnPropertyDescriptor(input, k);
        return descriptor !== undefined && 'value' in descriptor;
      })) return false;
  switch (input.kind) {
    case 'observation-point': return input.value === 'sender-nic' || input.value === 'gateway-ingress';
    case 'ethernet-destination': return input.value === 'sender-mac' || input.value === 'gateway-mac';
    case 'ipv4-destination': return input.value === 'sender-ipv4' || input.value === 'receiver-ipv4';
    default: return false;
  }
}

/** Read-only display filtering of the same compiled trace. Comparison rows are not additional packets. */
export function readPacketLabFilteredTrace(topology: LabTopology, filter: PacketLabTraceFilter) {
  if (!validTraceFilter(filter)) throw new Error('Unsupported fixture trace filter');
  const observations = Object.keys(STEPS).filter(knownStep)
    .map(step => readPacketLabObservation(topology, FRAME, step, STEPS[step].endpoint))
    .sort((a, b) => a.ordinal - b.ordinal);
  const rows = observations.filter(row => {
    switch (filter.kind) {
      case 'observation-point':
        return matchesEndpoint(row.endpoint, filter.value === 'sender-nic' ? SOURCE : INGRESS);
      case 'ethernet-destination':
        return row.ethernet.destination === (filter.value === 'sender-mac' ? HEADERS.ethernet.source : HEADERS.ethernet.destination);
      case 'ipv4-destination':
        return row.ipv4.destination === (filter.value === 'sender-ipv4' ? HEADERS.ipv4.source : HEADERS.ipv4.destination);
    }
  });
  return {
    rows,
    observationCount: rows.length,
    packetCount: new Set(rows.map(row => row.packetId)).size,
  };
}

type DestinationChoice = 'local-gateway' | 'final-receiver';
const choice = (input: unknown): input is DestinationChoice => input === 'local-gateway' || input === 'final-receiver';
interface PacketState extends LabState {
  readonly step: Step;
  readonly macChoice: DestinationChoice | null;
  readonly ipChoice: DestinationChoice | null;
}
type PacketAction = { readonly type: 'show'; readonly step: Step } |
  { readonly type: 'answer'; readonly macChoice: DestinationChoice; readonly ipChoice: DestinationChoice };

const adapter: LabAdapter<PacketState, PacketAction> = {
  info: { id: 'packet-lab-ingress-model', revision: 1, kind: 'packet-lab', execution: 'simulation', capabilities },
  initial: () => ({ step: 'one-send', macChoice: null, ipChoice: null }),
  parseAction(input, lab) {
    if (!isRecord(input)) return;
    if (input.type === 'answer' && exact(input, ['type', 'macChoice', 'ipChoice']) &&
        choice(input.macChoice) && choice(input.ipChoice)) {
      return { type: 'answer', macChoice: input.macChoice, ipChoice: input.ipChoice };
    }
    if (input.type === 'show' && exact(input, ['type', 'packetId', 'step', 'port']) && knownStep(input.step)) {
      readPacketLabObservation(lab.topology, input.packetId, input.step, input.port);
      return { type: 'show', step: input.step };
    }
  },
  decodeState(input) {
    if (!isRecord(input) || !exact(input, ['step', 'macChoice', 'ipChoice']) || !knownStep(input.step)) return;
    if (input.macChoice === null && input.ipChoice === null) return { step: input.step, macChoice: null, ipChoice: null };
    if (choice(input.macChoice) && choice(input.ipChoice)) {
      return { step: input.step, macChoice: input.macChoice, ipChoice: input.ipChoice };
    }
  },
  apply(state, action) {
    return action.type === 'show' ? { ...state, step: action.step } : {
      ...state, macChoice: action.macChoice, ipChoice: action.ipChoice,
    };
  },
  achieved: state => state.macChoice === 'local-gateway' && state.ipChoice === 'final-receiver'
    ? ['separate-destinations'] : [],
};

/** Separate local registry. Neither Studio nor the Academy catalogue imports it. */
export function createPacketLabPrototypeRegistry() {
  return createLabRegistry([defineLabScenario(scenario, adapter)]);
}
