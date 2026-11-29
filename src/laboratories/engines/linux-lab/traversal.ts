import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabState,
} from '../../core/index.ts';

/**
 * Fixed metadata visible to the learner, ordered ancestor → parent → file.
 * The flags are effective permissions for one fictional learner, not modes
 * or a function accepting paths. Directory search (x) is distinct from listing (r).
 */
export const LINUX_LAB_TRAVERSAL_ENTRIES = Object.freeze([
  Object.freeze({ id: 'workspace', label: 'Рабочая папка', kind: 'directory', read: false, search: true } as const),
  Object.freeze({ id: 'reports', label: 'Папка отчётов', kind: 'directory', read: true, search: false } as const),
  Object.freeze({ id: 'daily-report', label: 'Дневной отчёт', kind: 'file', read: true, search: null } as const),
] as const);

type EntryId = typeof LINUX_LAB_TRAVERSAL_ENTRIES[number]['id'];
interface TraversalState extends LabState { readonly selectedEntryId: EntryId | null }
type TraversalAction = { readonly type: 'identify-blocker'; readonly entryId: EntryId };

const goal = 'identify-traversal-blocker';
const scenario = {
  id: 'linux-lab-directory-traversal-prototype', revision: 1, kind: 'linux-lab',
  title: 'Читаемый файл: почему открытие не удаётся?',
  practiceRef: { id: 'linux-lab-directory-traversal-fixture', revision: 1 },
  needs: ['typed-actions', 'check-goals', 'snapshot'],
  topology: {
    id: 'linux-lab-directory-traversal-topology', revision: 1,
    nodes: [{ id: 'training-linux', kind: 'host', label: 'Учебный Linux', ports: [] }],
    links: [],
  },
  goals: [{ id: goal, label: 'Найти первый каталог без права прохода (x)' }],
} as const satisfies LabScenario;

export const LINUX_LAB_TRAVERSAL_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });

const isEntryId = (value: unknown): value is EntryId => LINUX_LAB_TRAVERSAL_ENTRIES.some(entry => entry.id === value);
function exactData(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
    });
}

const adapter: LabAdapter<TraversalState, TraversalAction> = {
  info: {
    id: 'linux-lab-directory-traversal-model', revision: 1, kind: 'linux-lab', execution: 'simulation',
    capabilities: ['typed-actions', 'check-goals', 'snapshot'],
  },
  initial() { return { selectedEntryId: null }; },
  parseAction(input) {
    if (exactData(input, ['type', 'entryId']) && input.type === 'identify-blocker' && isEntryId(input.entryId)) {
      return { type: 'identify-blocker', entryId: input.entryId };
    }
  },
  decodeState(input) {
    if (exactData(input, ['selectedEntryId']) && (input.selectedEntryId === null || isEntryId(input.selectedEntryId))) {
      return { selectedEntryId: input.selectedEntryId };
    }
  },
  apply(_state, action) { return { selectedEntryId: action.entryId }; },
  achieved(state) {
    const firstBlockedParent = LINUX_LAB_TRAVERSAL_ENTRIES.find(entry => entry.kind === 'directory' && !entry.search);
    return firstBlockedParent && state.selectedEntryId === firstBlockedParent.id ? [goal] : [];
  },
};

/** Diagnosis only; does not execute or change modes, files, groups, or host state. */
export function createLinuxLabTraversalRegistry() {
  return createLabRegistry([defineLabScenario(scenario, adapter)]);
}
