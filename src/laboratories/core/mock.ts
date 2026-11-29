import { createLabRegistry, defineLabScenario } from './registry.ts';
import { endpointKey } from './topology.ts';
import type { LabAdapter, LabEndpoint, LabScenario, LabState } from './types.ts';

interface MockState extends LabState { readonly enabledPorts: readonly string[] }
interface SetPort extends LabEndpoint { readonly type: 'set-port'; readonly up: boolean }
const clonePorts = (scenario: LabScenario) => new Set(scenario.topology.nodes.flatMap(node =>
  node.ports.map(port => endpointKey({ nodeId: node.id, portId: port.id }))));

// This declaration represents a fixed revision even for non-TypeScript callers.
function freezeFixture<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeFixture(child);
    Object.freeze(value);
  }
  return value;
}

export const MOCK_LAB_SCENARIO = freezeFixture({
  id: 'lab-core-two-ports', revision: 1, kind: 'network-cli',
  title: 'Проверка контракта на двух условных портах',
  practiceRef: { id: 'lab-core-fixture', revision: 1 },
  needs: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  topology: {
    id: 'lab-core-two-nodes', revision: 1,
    nodes: [
      { id: 'switch', kind: 'device', label: 'Узел A', ports: [{ id: 'one', label: 'Порт A' }] },
      { id: 'station', kind: 'host', label: 'Узел B', ports: [{ id: 'one', label: 'Порт B' }] },
    ],
    links: [{ id: 'link-one', endpoints: [{ nodeId: 'switch', portId: 'one' }, { nodeId: 'station', portId: 'one' }] }],
  },
  goals: [{ id: 'both-ports-enabled', label: 'Оба конца условного линка включены' }],
} as const satisfies LabScenario);

const mockAdapter: LabAdapter<MockState, SetPort> = {
  info: {
    id: 'lab-core-port-mock', revision: 1, kind: 'network-cli', execution: 'simulation',
    capabilities: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  },
  initial: () => ({ enabledPorts: [] }),
  parseAction(input, scenario) {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return;
    const v = input as Record<string, unknown>;
    if (Object.keys(v).length !== 4 || v.type !== 'set-port' || typeof v.nodeId !== 'string' ||
      typeof v.portId !== 'string' || typeof v.up !== 'boolean') return;
    const endpoint = { nodeId: v.nodeId, portId: v.portId };
    if (!clonePorts(scenario).has(endpointKey(endpoint))) return;
    return { ...endpoint, type: 'set-port', up: v.up };
  },
  decodeState(input, scenario) {
    if (typeof input !== 'object' || input === null || Array.isArray(input) ||
      Object.keys(input).length !== 1 || !('enabledPorts' in input) || !Array.isArray(input.enabledPorts)) return;
    const active = input.enabledPorts;
    const allowed = clonePorts(scenario);
    if (new Set(active).size !== active.length || !active.every(key => typeof key === 'string' && allowed.has(key))) return;
    return { enabledPorts: [...active].sort() };
  },
  apply(state, action) {
    const next = new Set(state.enabledPorts);
    const key = endpointKey(action);
    if (action.up) next.add(key);
    else next.delete(key);
    return { enabledPorts: [...next].sort() };
  },
  achieved(state, scenario) {
    const link = scenario.topology.links[0];
    return link?.endpoints.every(endpoint => state.enabledPorts.includes(endpointKey(endpoint))) ? ['both-ports-enabled'] : [];
  },
};

/** Explicit test/demo entry point only; the application and catalogue do not invoke it. */
export function createMockLabRegistry() {
  return createLabRegistry([defineLabScenario(MOCK_LAB_SCENARIO, mockAdapter)]);
}
