import { sameRef, type ContractRef } from '../../contracts/index.ts';
import { createLabReturnContext, type LabNavigation } from './return-context.ts';
import { validateLabTopology, validLabId, validLabRef } from './topology.ts';
import { LAB_CAPABILITIES, LAB_KINDS, type LabAdapter, type LabAdapterInfo, type LabCapability,
  type LabScenario, type LabSession, type LabSnapshot, type LabState } from './types.ts';

export interface LabLaunch {
  readonly scenario: ContractRef;
  readonly attemptId: string;
  readonly clientCapabilities: readonly LabCapability[];
  readonly navigation: LabNavigation;
  readonly snapshot?: unknown;
}

const registered = Symbol('compiled lab registration');
interface LabRegistration {
  readonly [registered]: true;
  readonly scenario: LabScenario;
  readonly adapter: LabAdapterInfo;
  open(launch: LabLaunch): LabSession;
}

const knownCapabilities = new Set<string>(LAB_CAPABILITIES);
const knownKinds = new Set<string>(LAB_KINDS);
const validCaps = (caps: readonly LabCapability[]) =>
  new Set(caps).size === caps.length && caps.every(cap => knownCapabilities.has(cap));
const reference = ({ id, revision }: ContractRef) => ({ id, revision });
const referenceKey = ({ id, revision }: ContractRef) => `${id}@${revision}`;
const clone = <T>(v: T): T => structuredClone(v);
const maxResetIndex = 1_000_000;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function matchRef(value: unknown, expected: ContractRef): boolean {
  return record(value) && value.id === expected.id && value.revision === expected.revision;
}
function isJsonState(value: unknown): boolean {
  if (!record(value)) return false;
  let budget = 4096;
  function visit(item: unknown, depth: number): boolean {
    if (--budget < 0 || depth > 12) return false;
    if (item === null || typeof item === 'boolean') return true;
    if (typeof item === 'number') return Number.isFinite(item);
    if (typeof item === 'string') return item.length <= 1024;
    if (Array.isArray(item)) return item.length <= budget && Object.keys(item).length === item.length &&
      item.every(child => visit(child, depth + 1));
    return record(item) && Object.entries(item).every(([key, child]) =>
      key.length <= 100 && key !== '__proto__' && key !== 'constructor' && key !== 'prototype' && visit(child, depth + 1));
  }
  return visit(value, 0);
}

/** Pair declarative scenario data with a reviewed, locally compiled adapter. No executable scenario input. */
export function defineLabScenario<S extends LabState, A>(definition: LabScenario, implementation: LabAdapter<S, A>): LabRegistration {
  const scenario = clone(definition);
  const adapter = clone(implementation.info);
  const { initial, parseAction, decodeState, apply, achieved } = implementation;
  if (!validLabRef(scenario) || !validLabRef(scenario.practiceRef) || !validLabRef(adapter) ||
    !knownKinds.has(scenario.kind) || scenario.kind !== adapter.kind || adapter.execution !== 'simulation' ||
    !scenario.title.trim() ||
    !validCaps(scenario.needs) || !validCaps(adapter.capabilities) ||
    !scenario.needs.every(cap => adapter.capabilities.includes(cap)) ||
    !['typed-actions', 'check-goals', 'snapshot'].every(cap => scenario.needs.includes(cap as LabCapability))) {
    throw new Error('Invalid lab scenario, adapter or required capabilities');
  }
  validateLabTopology(scenario.topology);
  const allowedGoals = new Set(scenario.goals.map(goal => goal.id));
  if (!allowedGoals.size || allowedGoals.size !== scenario.goals.length ||
    !scenario.goals.every(goal => validLabId(goal.id) && goal.label.trim())) throw new Error('Invalid lab goals');

  function safeState(input: unknown): S {
    if (!isJsonState(input)) throw new Error('Invalid lab snapshot state');
    const state = decodeState(clone(input), clone(scenario));
    if (state === undefined || !isJsonState(state)) throw new Error('Invalid lab snapshot state');
    return clone(state);
  }

  return Object.freeze({
    [registered]: true as const,
    get scenario() { return clone(scenario); },
    get adapter() { return clone(adapter); },
    open(launch: LabLaunch): LabSession {
      if (!sameRef(launch.scenario, scenario) || !validLabId(launch.attemptId)) throw new Error('Invalid lab launch identity');
      if (!validCaps(launch.clientCapabilities) || !scenario.needs.every(cap => launch.clientCapabilities.includes(cap))) {
        throw new Error('Unsupported lab capabilities');
      }
      const attemptId = launch.attemptId;
      const returnContext = createLabReturnContext(launch.navigation);
      const capabilities = Object.freeze(adapter.capabilities.filter(cap => launch.clientCapabilities.includes(cap)));
      let resetIndex = 0, closed = false;
      let state: S;
      if (launch.snapshot !== undefined) {
        const saved = launch.snapshot;
        if (!record(saved) || saved.schema !== 1 || saved.attemptId !== attemptId ||
          !Number.isSafeInteger(saved.resetIndex) || (saved.resetIndex as number) < 0 ||
          (saved.resetIndex as number) > maxResetIndex ||
          !matchRef(saved.scenarioRef, scenario) || !matchRef(saved.adapterRef, adapter) ||
          !matchRef(saved.topologyRef, scenario.topology)) throw new Error('Incompatible lab snapshot');
        resetIndex = saved.resetIndex as number;
        state = safeState(saved.state);
      } else state = safeState(initial(clone(scenario)));

      const assertOpen = () => { if (closed) throw new Error('Lab session is closed'); };
      const identities = () => ({
        attemptId, resetIndex,
        scenarioRef: reference(scenario),
        adapterRef: reference(adapter),
        topologyRef: reference(scenario.topology),
      });
      const snapshot = (): LabSnapshot => {
        assertOpen();
        return { schema: 1, ...identities(), state: clone(state) };
      };
      return {
        capabilities,
        returnContext,
        snapshot,
        dispatch(input) {
          assertOpen();
          const action = parseAction(input, clone(scenario));
          if (action === undefined) throw new Error('Unsupported lab action');
          // Commit only a validated candidate. Adapter/event failures leave state untouched.
          state = safeState(apply(clone(state), action, clone(scenario)));
          return snapshot();
        },
        check() {
          assertOpen();
          const found = achieved(clone(state), clone(scenario));
          const ids = new Set(found);
          if (ids.size !== found.length || !found.every(id => allowedGoals.has(id))) {
            throw new Error('Adapter returned invalid lab goals');
          }
          const goalIds = scenario.goals.map(goal => goal.id).filter(id => ids.has(id));
          return {
            kind: 'lab-observation', execution: 'simulation', credit: 'none', ...identities(),
            practiceRef: reference(scenario.practiceRef),
            passed: goalIds.length === allowedGoals.size,
            goalIds,
          };
        },
        reset() {
          assertOpen();
          if (resetIndex >= maxResetIndex) throw new Error('Lab reset limit reached');
          state = safeState(initial(clone(scenario)));
          resetIndex += 1;
          return snapshot();
        },
        close() { closed = true; },
      };
    },
  });
}

export function createLabRegistry(entries: readonly LabRegistration[]) {
  const index = new Map<string, LabRegistration>();
  for (const entry of entries) {
    const key = referenceKey(entry.scenario);
    if (entry[registered] !== true || index.has(key)) throw new Error('Invalid or duplicate lab registry entry');
    index.set(key, entry);
  }
  return {
    list: () => [...index.values()].map(entry => ({ scenario: entry.scenario, adapter: entry.adapter })),
    open(launch: LabLaunch): LabSession {
      if (!validLabRef(launch.scenario)) throw new Error('Invalid lab scenario identity');
      const entry = index.get(referenceKey(launch.scenario));
      if (!entry) throw new Error('Unknown lab scenario version');
      return entry.open(launch);
    },
  };
}
