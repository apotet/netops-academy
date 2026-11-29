import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabState,
} from '../../core/index.ts';

/** RFC 5737 example addresses, never passed to a networking surface. */
const endpoint = { address: [192, 0, 2, 18], gateway: [192, 0, 2, 33] } as const;
const packed = ([a, b, c, d]: readonly [number, number, number, number]) =>
  ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
const sameSubnet = (prefix: number) => {
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (packed(endpoint.address) & mask) === (packed(endpoint.gateway) & mask);
};

interface LinuxState extends LabState {
  readonly interfaceId: 'eth-zero';
  readonly address: '192.0.2.18';
  readonly gateway: '192.0.2.33';
  readonly prefix: number;
  readonly adminUp: boolean;
}
type LinuxAction =
  | { readonly type: 'set-prefix'; readonly interfaceId: 'eth-zero'; readonly prefix: number }
  | { readonly type: 'set-admin-state'; readonly interfaceId: 'eth-zero'; readonly up: boolean };

const lab = {
  id: 'linux-lab-ip-prefix-prototype', revision: 1, kind: 'linux-lab',
  title: 'Учебный адрес и локальная подсеть шлюза',
  practiceRef: { id: 'linux-lab-ip-prefix-fixture', revision: 1 },
  needs: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  topology: {
    id: 'linux-lab-ip-prefix-topology', revision: 1,
    nodes: [
      { id: 'training-linux', kind: 'host', label: 'Учебный Linux',
        ports: [{ id: 'eth-zero', label: 'eth0' }] },
      { id: 'training-gateway', kind: 'device', label: 'Учебный шлюз',
        ports: [{ id: 'gateway-port', label: 'LAN' }] },
    ],
    links: [{
      id: 'training-link',
      endpoints: [{ nodeId: 'training-linux', portId: 'eth-zero' }, { nodeId: 'training-gateway', portId: 'gateway-port' }],
    }],
  },
  goals: [
    { id: 'prefix-matches-plan', label: 'У хоста назначен плановый префикс /26' },
    { id: 'gateway-same-subnet', label: 'Адрес шлюза находится в той же локальной подсети' },
    { id: 'interface-admin-up', label: 'Условный интерфейс административно включён' },
  ],
} as const satisfies LabScenario;

export const LINUX_LAB_PROTOTYPE_REF = Object.freeze({ id: lab.id, revision: lab.revision });
const isRecord = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input);
const exact = (input: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(input).length === keys.length && keys.every(key => Object.hasOwn(input, key));
const isPrefix = (input: unknown): input is number =>
  typeof input === 'number' && Number.isInteger(input) && input >= 24 && input <= 30;

const adapter: LabAdapter<LinuxState, LinuxAction> = {
  info: {
    id: 'linux-lab-ip-prefix-model', revision: 1, kind: 'linux-lab', execution: 'simulation',
    capabilities: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  },
  initial() { return { interfaceId: 'eth-zero', address: '192.0.2.18', gateway: '192.0.2.33', prefix: 27, adminUp: false }; },
  parseAction(input) {
    if (!isRecord(input) || input.interfaceId !== 'eth-zero') return;
    if (input.type === 'set-prefix' && exact(input, ['type', 'interfaceId', 'prefix']) && isPrefix(input.prefix)) {
      return { type: 'set-prefix', interfaceId: input.interfaceId, prefix: input.prefix };
    }
    if (input.type === 'set-admin-state' && exact(input, ['type', 'interfaceId', 'up']) && typeof input.up === 'boolean') {
      return { type: 'set-admin-state', interfaceId: input.interfaceId, up: input.up };
    }
  },
  decodeState(input) {
    if (!isRecord(input) || !exact(input, ['interfaceId', 'address', 'gateway', 'prefix', 'adminUp']) ||
      input.interfaceId !== 'eth-zero' || input.address !== '192.0.2.18' || input.gateway !== '192.0.2.33' ||
      !isPrefix(input.prefix) || typeof input.adminUp !== 'boolean') return;
    return { interfaceId: input.interfaceId, address: input.address, gateway: input.gateway, prefix: input.prefix, adminUp: input.adminUp };
  },
  apply(state, action) {
    return action.type === 'set-prefix' ? { ...state, prefix: action.prefix } : { ...state, adminUp: action.up };
  },
  achieved(state) {
    return [
      ...(state.prefix === 26 ? ['prefix-matches-plan'] : []),
      ...(sameSubnet(state.prefix) ? ['gateway-same-subnet'] : []),
      ...(state.adminUp ? ['interface-admin-up'] : []),
    ];
  },
};

/** Models local configuration only, not Linux, a terminal or live reachability. */
export function createLinuxLabPrototypeRegistry() {
  return createLabRegistry([defineLabScenario(lab, adapter)]);
}

export { createLinuxLabPermissionsRegistry, LINUX_LAB_PERMISSIONS_REF } from './permissions.ts';
