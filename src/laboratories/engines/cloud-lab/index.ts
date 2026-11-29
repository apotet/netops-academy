import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabLaunch, type LabScenario, type LabSession, type LabState,
} from '../../core/index.ts';

const resources = ['application-service', 'diagnostic-widget'] as const;
const segments = ['application-segment', 'diagnostics-segment'] as const;
export type CloudLabResource = (typeof resources)[number];
export type CloudLabSegment = (typeof segments)[number];
export interface CloudLabPlacementAction {
  readonly type: 'place-resource';
  readonly resourceId: CloudLabResource;
  readonly segmentId: CloudLabSegment;
  readonly expectedPlacementRevision: number;
  readonly expectedResetIndex: number;
}
type Placements = Readonly<Record<CloudLabResource, CloudLabSegment | null>>;
interface PlacementState extends LabState {
  readonly placements: Placements;
  readonly placementRevision: number;
}

const scenario = {
  id: 'cloud-lab-placement-prototype', revision: 1, kind: 'cloud-lab',
  title: 'Разместить вымышленные ресурсы по назначению',
  practiceRef: { id: 'cloud-lab-placement-fixture', revision: 1 },
  needs: ['topology', 'typed-actions', 'check-goals', 'snapshot', 'cloud-model'],
  topology: {
    id: 'cloud-lab-placement-topology', revision: 1,
    nodes: [
      { id: resources[0], kind: 'service', label: 'Учебный прикладной сервис', ports: [] },
      { id: resources[1], kind: 'service', label: 'Учебный диагностический виджет', ports: [] },
      { id: segments[0], kind: 'segment', label: 'Сегмент прикладных сервисов', ports: [] },
      { id: segments[1], kind: 'segment', label: 'Сегмент диагностики', ports: [] },
    ],
    links: [],
  },
  goals: [
    { id: 'application-in-application-segment', label: 'Сервис размещён в прикладном сегменте' },
    { id: 'widget-in-diagnostics-segment', label: 'Виджет размещён в сегменте диагностики' },
  ],
} as const satisfies LabScenario;

export const CLOUD_LAB_PROTOTYPE_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(k => {
      const descriptor = Object.getOwnPropertyDescriptor(value, k);
      return descriptor !== undefined && 'value' in descriptor;
    });
}

const version = (value: unknown): value is number => typeof value === 'number' &&
  Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const knownSegment = (value: unknown): value is CloudLabSegment => segments.some(segment => segment === value);
const knownResource = (value: unknown): value is CloudLabResource => resources.some(resource => resource === value);

function parsePlacement(input: unknown): CloudLabPlacementAction | undefined {
  if (!exact(input, ['type', 'resourceId', 'segmentId', 'expectedPlacementRevision', 'expectedResetIndex']) ||
      input.type !== 'place-resource' || !knownResource(input.resourceId) || !knownSegment(input.segmentId) ||
      !version(input.expectedPlacementRevision) || !version(input.expectedResetIndex)) return;
  return {
    type: 'place-resource', resourceId: input.resourceId, segmentId: input.segmentId,
    expectedPlacementRevision: input.expectedPlacementRevision, expectedResetIndex: input.expectedResetIndex,
  };
}

const adapter: LabAdapter<PlacementState, CloudLabPlacementAction> = {
  info: {
    id: 'cloud-lab-placement-model', revision: 1, kind: 'cloud-lab', execution: 'simulation',
    capabilities: ['topology', 'typed-actions', 'check-goals', 'snapshot', 'cloud-model'],
  },
  initial: () => ({ placementRevision: 0, placements: { [resources[0]]: null, [resources[1]]: null } }),
  parseAction: parsePlacement,
  decodeState(input) {
    if (!exact(input, ['placementRevision', 'placements']) || !version(input.placementRevision) ||
        !exact(input.placements, resources)) return;
    const app = input.placements[resources[0]], widget = input.placements[resources[1]];
    if (app !== null && !knownSegment(app) || widget !== null && !knownSegment(widget)) return;
    const occupied = Number(app !== null) + Number(widget !== null);
    if (input.placementRevision < occupied || (occupied === 0 && input.placementRevision !== 0)) return;
    return { placementRevision: input.placementRevision, placements: { [resources[0]]: app, [resources[1]]: widget } };
  },
  apply(state, action) {
    if (action.expectedPlacementRevision !== state.placementRevision) throw new Error('Stale cloud placement revision');
    if (state.placements[action.resourceId] === action.segmentId) return state;
    const next = state.placementRevision + 1;
    if (!version(next)) throw new Error('Cloud placement revision capacity exceeded');
    return { placementRevision: next, placements: { ...state.placements, [action.resourceId]: action.segmentId } };
  },
  achieved({ placements }) {
    return [
      ...(placements[resources[0]] === segments[0] ? ['application-in-application-segment'] : []),
      ...(placements[resources[1]] === segments[1] ? ['widget-in-diagnostics-segment'] : []),
    ];
  },
};

/** The circuit is local and static: moving a model resource never changes the shared graph. */
export function createCloudLabPrototypeRegistry() {
  const registry = createLabRegistry([defineLabScenario(scenario, adapter)]);
  return {
    list: registry.list,
    open(launch: LabLaunch): LabSession {
      const session = registry.open(launch);
      return {
        ...session,
        dispatch(input) {
          const current = session.snapshot();
          const action = parsePlacement(input);
          if (!action) throw new Error('Unsupported lab action');
          // The frozen Core exposes the attempt epoch on its snapshot, not to the adapter.
          if (action.expectedResetIndex !== current.resetIndex) throw new Error('Stale cloud placement reset index');
          return session.dispatch(action);
        },
      };
    },
  };
}

export {
  CLOUD_LAB_ACCESS_FLOWS, CLOUD_LAB_ACCESS_REF, createCloudLabAccessRegistry,
  type CloudLabAccessAction, type CloudLabAccessDecision, type CloudLabAccessFlowId,
} from './access.ts';
