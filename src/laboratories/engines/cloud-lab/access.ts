import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabLaunch, type LabScenario, type LabSession, type LabState,
} from '../../core/index.ts';

/** An allow decision concerns initiation of a new exchange, never the response to an allowed flow. */
export const CLOUD_LAB_ACCESS_FLOWS = Object.freeze([
  Object.freeze({ id: 'web-to-service', sourceSegmentId: 'web-segment', destinationSegmentId: 'service-segment',
    label: 'Веб-сегмент → сервисный сегмент' } as const),
  Object.freeze({ id: 'operations-to-web', sourceSegmentId: 'operations-segment', destinationSegmentId: 'web-segment',
    label: 'Сегмент эксплуатации → веб-сегмент' } as const),
  Object.freeze({ id: 'service-to-web', sourceSegmentId: 'service-segment', destinationSegmentId: 'web-segment',
    label: 'Сервисный сегмент → веб-сегмент (новый обмен)' } as const),
  Object.freeze({ id: 'web-to-operations', sourceSegmentId: 'web-segment', destinationSegmentId: 'operations-segment',
    label: 'Веб-сегмент → сегмент эксплуатации' } as const),
] as const);

export type CloudLabAccessFlowId = (typeof CLOUD_LAB_ACCESS_FLOWS)[number]['id'];
export type CloudLabAccessDecision = 'allow' | 'deny';
export interface CloudLabAccessAction {
  readonly type: 'set-flow-access';
  readonly flowId: CloudLabAccessFlowId;
  readonly decision: CloudLabAccessDecision;
  readonly expectedAccessRevision: number;
  readonly expectedResetIndex: number;
}

type AccessFlows = Readonly<Record<CloudLabAccessFlowId, CloudLabAccessDecision>>;
interface AccessState extends LabState {
  readonly accessRevision: number;
  readonly flows: AccessFlows;
}

const flowIds: readonly CloudLabAccessFlowId[] = CLOUD_LAB_ACCESS_FLOWS.map(({ id }) => id);
const initialFlows: AccessFlows = Object.freeze({
  'web-to-service': 'deny',
  'operations-to-web': 'allow', // Deliberate initial exception; remove it rather than broadening access.
  'service-to-web': 'deny',
  'web-to-operations': 'deny',
});
const isDecision = (v: unknown): v is CloudLabAccessDecision => v === 'allow' || v === 'deny';
const isFlow = (v: unknown): v is CloudLabAccessFlowId => flowIds.some(flow => v === flow);
const isRevision = (v: unknown): v is number => typeof v === 'number' &&
  Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0);

function exact(input: unknown, keys: readonly string[]): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null &&
    (Object.getPrototypeOf(input) === Object.prototype || Object.getPrototypeOf(input) === null) &&
    Reflect.ownKeys(input).length === keys.length && keys.every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(input, key);
      return descriptor !== undefined && 'value' in descriptor;
    });
}

function parseAccess(input: unknown): CloudLabAccessAction | undefined {
  if (!exact(input, ['type', 'flowId', 'decision', 'expectedAccessRevision', 'expectedResetIndex']) ||
      input.type !== 'set-flow-access' || !isFlow(input.flowId) || !isDecision(input.decision) ||
      !isRevision(input.expectedAccessRevision) || !isRevision(input.expectedResetIndex)) return;
  return {
    type: 'set-flow-access', flowId: input.flowId, decision: input.decision,
    expectedAccessRevision: input.expectedAccessRevision, expectedResetIndex: input.expectedResetIndex,
  };
}

const scenario = {
  id: 'cloud-lab-segment-access-prototype', revision: 1, kind: 'cloud-lab',
  title: 'Разрешить только нужный обмен между учебными сегментами',
  practiceRef: { id: 'cloud-lab-segment-access-fixture', revision: 1 },
  needs: ['topology', 'typed-actions', 'check-goals', 'snapshot', 'cloud-model'],
  topology: {
    id: 'cloud-lab-segment-access-topology', revision: 1,
    nodes: [
      { id: 'web-segment', kind: 'segment', label: 'Учебный веб-сегмент', ports: [] },
      { id: 'service-segment', kind: 'segment', label: 'Учебный сервисный сегмент', ports: [] },
      { id: 'operations-segment', kind: 'segment', label: 'Учебный сегмент эксплуатации', ports: [] },
    ],
    links: [], // This fixed inventory is not a policy, routing table or shared mutable graph.
  },
  goals: [
    { id: 'web-can-initiate-service', label: 'Веб-сегмент может начать нужный обмен с сервисным' },
    { id: 'unrequested-flows-denied', label: 'Все остальные учебные направления заблокированы' },
  ],
} as const satisfies LabScenario;

export const CLOUD_LAB_ACCESS_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });

const model: LabAdapter<AccessState, CloudLabAccessAction> = {
  info: {
    id: 'cloud-lab-segment-access-model', revision: 1, kind: 'cloud-lab', execution: 'simulation',
    capabilities: scenario.needs,
  },
  initial: () => ({ accessRevision: 0, flows: { ...initialFlows } }),
  parseAction: parseAccess,
  decodeState(input) {
    if (!exact(input, ['accessRevision', 'flows']) || !isRevision(input.accessRevision) ||
        !exact(input.flows, flowIds)) return;
    const flows = input.flows;
    const validated: Record<CloudLabAccessFlowId, CloudLabAccessDecision> = { ...initialFlows };
    let changes = 0;
    for (const id of flowIds) {
      const current = flows[id];
      if (!isDecision(current)) return;
      validated[id] = current;
      if (current !== initialFlows[id]) changes++;
    }
    // Each committed edit toggles one direction, and a repeated decision is not a new revision.
    if (input.accessRevision < changes || input.accessRevision % 2 !== changes % 2) return;
    return { accessRevision: input.accessRevision, flows: validated };
  },
  apply(state, action) {
    if (action.expectedAccessRevision !== state.accessRevision) throw new Error('Stale cloud access revision');
    if (state.flows[action.flowId] === action.decision) return state;
    const next = state.accessRevision + 1;
    if (!isRevision(next)) throw new Error('Cloud access revision capacity exceeded');
    return { accessRevision: next, flows: { ...state.flows, [action.flowId]: action.decision } };
  },
  achieved({ flows }) {
    return [
      ...(flows['web-to-service'] === 'allow' ? ['web-can-initiate-service'] : []),
      ...(flowIds.every(id => id === 'web-to-service' || flows[id] === 'deny') ? ['unrequested-flows-denied'] : []),
    ];
  },
};

/** Isolated local simulation; no provider, real topology, placement, credentials, or progress store. */
export function createCloudLabAccessRegistry() {
  const registry = createLabRegistry([defineLabScenario(scenario, model)]);
  return {
    list: registry.list,
    open(launch: LabLaunch): LabSession {
      const session = registry.open(launch);
      return {
        ...session,
        dispatch(input) {
          const current = session.snapshot();
          const action = parseAccess(input);
          if (!action) throw new Error('Unsupported lab action');
          if (action.expectedResetIndex !== current.resetIndex) throw new Error('Stale cloud access reset index');
          return session.dispatch(action);
        },
      };
    },
  };
}
