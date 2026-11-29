import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabState,
} from '../../core/index.ts';

interface AccessState extends LabState {
  readonly vlans: readonly number[];
  readonly accessVlan: number | null;
  readonly adminUp: boolean;
}

type AccessAction =
  | { readonly type: 'create-vlan'; readonly vlan: number }
  | { readonly type: 'set-access-vlan'; readonly portId: 'access-one'; readonly vlan: number }
  | { readonly type: 'set-admin-state'; readonly portId: 'access-one'; readonly up: boolean };

const lab = {
  id: 'network-cli-access-vlan-prototype', revision: 1, kind: 'network-cli',
  title: 'Учебная access VLAN на условном порту',
  practiceRef: { id: 'network-cli-access-vlan-fixture', revision: 1 },
  needs: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  topology: {
    id: 'network-cli-access-vlan-topology', revision: 1,
    nodes: [
      { id: 'training-switch', kind: 'device', label: 'Учебный коммутатор',
        ports: [{ id: 'access-one', label: 'Access 1' }] },
      { id: 'training-host', kind: 'host', label: 'Учебный хост',
        ports: [{ id: 'nic-one', label: 'NIC 1' }] },
    ],
    links: [{
      id: 'training-link',
      endpoints: [{ nodeId: 'training-switch', portId: 'access-one' }, { nodeId: 'training-host', portId: 'nic-one' }],
    }],
  },
  goals: [
    { id: 'vlan-ten-exists', label: 'VLAN 10 создана' },
    { id: 'access-vlan-ten', label: 'Условный access-порт назначен в VLAN 10' },
    { id: 'access-admin-up', label: 'Условный порт административно включён' },
  ],
} as const satisfies LabScenario;

export const NETWORK_CLI_PROTOTYPE_REF = Object.freeze({ id: lab.id, revision: lab.revision });
const isRecord = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input);
const exact = (input: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(input).length === keys.length && keys.every(key => Object.hasOwn(input, key));
const isVlan = (input: unknown): input is number =>
  typeof input === 'number' && Number.isInteger(input) && input >= 1 && input <= 4094;

const adapter: LabAdapter<AccessState, AccessAction> = {
  info: {
    id: 'network-cli-access-vlan-model', revision: 1, kind: 'network-cli', execution: 'simulation',
    capabilities: ['topology', 'typed-actions', 'check-goals', 'snapshot'],
  },
  initial() { return { vlans: [1], accessVlan: null, adminUp: false }; },
  parseAction(input) {
    if (!isRecord(input)) return;
    if (input.type === 'create-vlan' && exact(input, ['type', 'vlan']) && isVlan(input.vlan)) {
      return { type: 'create-vlan', vlan: input.vlan };
    }
    if (input.portId !== 'access-one') return;
    if (input.type === 'set-access-vlan' && exact(input, ['type', 'portId', 'vlan']) && isVlan(input.vlan)) {
      return { type: 'set-access-vlan', portId: input.portId, vlan: input.vlan };
    }
    if (input.type === 'set-admin-state' && exact(input, ['type', 'portId', 'up']) && typeof input.up === 'boolean') {
      return { type: 'set-admin-state', portId: input.portId, up: input.up };
    }
  },
  decodeState(input) {
    if (!isRecord(input) || !exact(input, ['vlans', 'accessVlan', 'adminUp']) ||
      !Array.isArray(input.vlans) || input.vlans.length > 128 || !input.vlans.every(isVlan) ||
      new Set(input.vlans).size !== input.vlans.length || !input.vlans.includes(1) ||
      typeof input.adminUp !== 'boolean' ||
      input.accessVlan !== null && (!isVlan(input.accessVlan) || !input.vlans.includes(input.accessVlan))) return;
    return { vlans: [...input.vlans].sort((a, b) => a - b), accessVlan: input.accessVlan, adminUp: input.adminUp };
  },
  apply(state, action) {
    switch (action.type) {
      case 'create-vlan':
        if (state.vlans.includes(action.vlan)) return state;
        if (state.vlans.length >= 128) throw new Error('Prototype VLAN capacity exceeded');
        return { ...state, vlans: [...state.vlans, action.vlan] };
      case 'set-access-vlan':
        if (!state.vlans.includes(action.vlan)) throw new Error('Create the requested training VLAN before assigning it');
        return { ...state, accessVlan: action.vlan };
      case 'set-admin-state':
        return { ...state, adminUp: action.up };
    }
  },
  achieved(state) {
    return [
      ...(state.vlans.includes(10) ? ['vlan-ten-exists'] : []),
      ...(state.accessVlan === 10 ? ['access-vlan-ten'] : []),
      ...(state.adminUp ? ['access-admin-up'] : []),
    ];
  },
};

/** Safe local fixture, not a terminal, live topology, or published course. */
export function createNetworkCliPrototypeRegistry() {
  return createLabRegistry([defineLabScenario(lab, adapter)]);
}

export { createNetworkCliTrunkRegistry, NETWORK_CLI_TRUNK_REF } from './trunk.ts';
