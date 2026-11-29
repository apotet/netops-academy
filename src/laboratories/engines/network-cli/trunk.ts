import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabSnapshot, type LabState,
} from '../../core/index.ts';

const switchIds = ['switch-west', 'switch-east'] as const;
type SwitchId = typeof switchIds[number];
type Vlan = 10 | 20;
type PortState = { readonly access: Vlan; readonly trunkAllowed: readonly Vlan[] };
interface TrunkState extends LabState {
  readonly west: PortState;
  readonly east: PortState;
}
type TrunkAction =
  | { readonly type: 'set-access-vlan'; readonly switchId: SwitchId; readonly vlan: Vlan }
  | { readonly type: 'set-trunk-allow'; readonly switchId: SwitchId; readonly vlan: Vlan; readonly allowed: boolean };

const lab = {
  id: 'network-cli-trunk-path-prototype', revision: 1, kind: 'network-cli',
  title: 'Условный путь VLAN между двумя коммутаторами',
  practiceRef: { id: 'network-cli-trunk-path-fixture', revision: 1 },
  needs: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  topology: {
    id: 'network-cli-trunk-path-topology', revision: 1,
    nodes: [
      { id: 'host-west', kind: 'host', label: 'Хост A', ports: [{ id: 'nic', label: 'NIC' }] },
      { id: 'switch-west', kind: 'device', label: 'SW-A', ports: [{ id: 'access', label: 'Access' }, { id: 'trunk', label: 'Trunk' }] },
      { id: 'switch-east', kind: 'device', label: 'SW-B', ports: [{ id: 'access', label: 'Access' }, { id: 'trunk', label: 'Trunk' }] },
      { id: 'host-east', kind: 'host', label: 'Хост B', ports: [{ id: 'nic', label: 'NIC' }] },
    ],
    links: [
      { id: 'path-west', endpoints: [{ nodeId: 'host-west', portId: 'nic' }, { nodeId: 'switch-west', portId: 'access' }] },
      { id: 'path-trunk', endpoints: [{ nodeId: 'switch-west', portId: 'trunk' }, { nodeId: 'switch-east', portId: 'trunk' }] },
      { id: 'path-east', endpoints: [{ nodeId: 'switch-east', portId: 'access' }, { nodeId: 'host-east', portId: 'nic' }] },
    ],
  },
  goals: [
    { id: 'access-pair-vlan-ten', label: 'Оба учебных хоста назначены в VLAN 10' },
    { id: 'trunk-pair-vlan-ten', label: 'Оба конца trunk разрешают VLAN 10' },
    { id: 'trunk-no-vlan-twenty', label: 'Ни один конец trunk не разрешает VLAN 20 по этому плану' },
  ],
} as const satisfies LabScenario;

export const NETWORK_CLI_TRUNK_REF = Object.freeze({ id: lab.id, revision: lab.revision });
const exact = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype &&
  Reflect.ownKeys(value).length === keys.length &&
  keys.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
const isVlan = (value: unknown): value is Vlan => value === 10 || value === 20;
function decodePort(input: unknown): PortState | undefined {
  if (!exact(input, ['access', 'trunkAllowed']) || !isVlan(input.access) ||
    !Array.isArray(input.trunkAllowed) || input.trunkAllowed.length > 2 ||
    (input.trunkAllowed as unknown[]).some(vlan => !isVlan(vlan)) ||
    new Set(input.trunkAllowed).size !== input.trunkAllowed.length) return;
  const allowed = input.trunkAllowed as Vlan[];
  return { access: input.access, trunkAllowed: [...allowed].sort((a, b) => a - b) };
}

const adapter: LabAdapter<TrunkState, TrunkAction> = {
  info: {
    id: 'network-cli-trunk-path-model', revision: 1, kind: 'network-cli', execution: 'simulation',
    capabilities: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  },
  initial() {
    return { west: { access: 10, trunkAllowed: [10, 20] }, east: { access: 20, trunkAllowed: [20] } };
  },
  parseAction(input) {
    if (!exact(input, ['type', 'switchId', 'vlan']) && !exact(input, ['type', 'switchId', 'vlan', 'allowed'])) return;
    const { switchId, vlan } = input;
    if ((switchId !== 'switch-west' && switchId !== 'switch-east') || !isVlan(vlan)) return;
    if (input.type === 'set-access-vlan' && exact(input, ['type', 'switchId', 'vlan'])) {
      return { type: 'set-access-vlan', switchId, vlan };
    }
    if (input.type === 'set-trunk-allow' && exact(input, ['type', 'switchId', 'vlan', 'allowed']) &&
      typeof input.allowed === 'boolean') return { type: 'set-trunk-allow', switchId, vlan, allowed: input.allowed };
  },
  decodeState(input) {
    if (!exact(input, ['west', 'east'])) return;
    const west = decodePort(input.west), east = decodePort(input.east);
    if (west && east) return { west, east };
  },
  apply(state, action) {
    const side = action.switchId === 'switch-west' ? 'west' : 'east';
    const port = state[side];
    if (action.type === 'set-access-vlan') return { ...state, [side]: { ...port, access: action.vlan } };
    const keep = port.trunkAllowed.filter(vlan => vlan !== action.vlan);
    return { ...state, [side]: { ...port, trunkAllowed: action.allowed ? [...keep, action.vlan] : keep } };
  },
  achieved({ west, east }) {
    return [
      ...(west.access === 10 && east.access === 10 ? ['access-pair-vlan-ten'] : []),
      ...(west.trunkAllowed.includes(10) && east.trunkAllowed.includes(10) ? ['trunk-pair-vlan-ten'] : []),
      ...(!west.trunkAllowed.includes(20) && !east.trunkAllowed.includes(20) ? ['trunk-no-vlan-twenty'] : []),
    ];
  },
};

/** A fixed two-switch VLAN plan, not a terminal, packet simulator or reachability check. */
export function createNetworkCliTrunkRegistry() {
  return createLabRegistry([defineLabScenario(lab, adapter)]);
}

/** The terminal reads the same checked fixture state, not a duplicate set of port bindings. */
export function readNetworkCliTrunkState(snapshot: LabSnapshot) {
  if (snapshot.scenarioRef.id !== lab.id || snapshot.scenarioRef.revision !== lab.revision ||
      snapshot.adapterRef.id !== adapter.info.id || snapshot.adapterRef.revision !== adapter.info.revision ||
      snapshot.topologyRef.id !== lab.topology.id || snapshot.topologyRef.revision !== lab.topology.revision) return;
  return adapter.decodeState(snapshot.state, lab);
}
