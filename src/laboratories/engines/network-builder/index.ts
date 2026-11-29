import { sameRef } from '../../../contracts/catalog.ts';
import type { ContractRef } from '../../../contracts/types.ts';
import {
  createLabRegistry, defineLabScenario, endpointKey, validateLabTopology,
  type LabAdapter, type LabLaunch, type LabLink, type LabScenario, type LabState, type LabTopology,
} from '../../core/index.ts';
import { createAsyncLabSession, createAsyncTopologyOwner, type AsyncLabTransport } from '../../core/async/index.ts';

const INITIAL = {
  id: 'builder-switch-segment-topology', revision: 1,
  nodes: [
    { id: 'fixture-host-a', kind: 'host', label: 'Учебный хост A', ports: [{ id: 'nic', label: 'NIC' }] },
    { id: 'fixture-host-b', kind: 'host', label: 'Учебный хост B', ports: [{ id: 'nic', label: 'NIC' }] },
    { id: 'fixture-switch', kind: 'device', label: 'Учебный коммутатор',
      ports: [{ id: 'access-a', label: 'Access A' }, { id: 'access-b', label: 'Access B' }] },
  ],
  links: [],
} as const satisfies LabTopology;

const LINKS = {
  'connect-host-a': {
    id: 'fixture-link-a',
    endpoints: [{ nodeId: 'fixture-host-a', portId: 'nic' }, { nodeId: 'fixture-switch', portId: 'access-a' }],
  },
  'connect-host-b': {
    id: 'fixture-link-b',
    endpoints: [{ nodeId: 'fixture-host-b', portId: 'nic' }, { nodeId: 'fixture-switch', portId: 'access-b' }],
  },
} as const satisfies Readonly<Record<string, LabLink>>;
type BuildAction = keyof typeof LINKS;
const capabilities = ['topology', 'typed-actions', 'check-goals', 'snapshot', 'build-topology'] as const;
const goal = { id: 'both-hosts-connected', label: 'Оба учебных хоста подключены к своим портам' };
const adapterInfo = {
  id: 'network-builder-switch-segment-model', revision: 1, kind: 'network-builder', execution: 'simulation', capabilities,
} as const;
export const NETWORK_BUILDER_PROTOTYPE_REF = Object.freeze({ id: 'network-builder-switch-segment-prototype', revision: 1 });
function makeScenario(topology: LabTopology) {
  return {
    ...NETWORK_BUILDER_PROTOTYPE_REF, kind: 'network-builder', title: 'Два условных хоста на одном коммутаторе',
    practiceRef: { id: 'network-builder-switch-segment-fixture', revision: 1 },
    needs: capabilities, topology, goals: [goal],
  } as const satisfies LabScenario;
}

const pair = (link: LabLink) => link.endpoints.map(endpointKey).sort().join(':');
const ordered = (links: readonly LabLink[]) => [...links].sort((a, b) => a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
const knownLinks = Object.values(LINKS);
const canonical = (topology: LabTopology) => ordered(topology.links).map(l => l.id + ':' + pair(l));
const complete = (topology: LabTopology) => topology.links.length === knownLinks.length &&
  knownLinks.every(link => topology.links.some(actual => actual.id === link.id && pair(actual) === pair(link)));

interface BuilderState extends LabState { readonly links: readonly string[] }
// Frozen synchronous registry validates launch, snapshot refs and goal evidence. No edits through it.
const readOnlyAdapter: LabAdapter<BuilderState, never> = {
  info: adapterInfo,
  initial: lab => ({ links: canonical(lab.topology) }),
  parseAction: () => undefined,
  decodeState(input, lab) {
    const keys = canonical(lab.topology);
    if (typeof input !== 'object' || input === null || Array.isArray(input) ||
        Object.keys(input).length !== 1 || !('links' in input)) return;
    const saved = input.links;
    if (!Array.isArray(saved) || saved.length !== keys.length || !keys.every((link, i) => link === saved[i])) return;
    return { links: keys };
  },
  apply: state => state,
  achieved: (_state, lab) => complete(lab.topology) ? [goal.id] : [],
};

interface Launch extends LabLaunch { readonly expectedTopology: ContractRef }
type EditResult =
  | { readonly ok: true; readonly revision: ContractRef }
  | { readonly ok: false; readonly reason: 'revision-conflict' | 'invalid-topology' | 'unsupported-operation' | 'no-change' };

/** One private writer per disposable fixture registry. Other consumers only receive a read-only view. */
export function createNetworkBuilderPrototypeRegistry() {
  const { view, writer } = createAsyncTopologyOwner(INITIAL, 'network-builder-fixture-owner');
  const coreRegistry = (topology: LabTopology) => createLabRegistry([defineLabScenario(makeScenario(topology), readOnlyAdapter)]);
  const observation: AsyncLabTransport<'observe'> = {
    mode: 'simulation', actions: ['observe'],
    async start(scope, _action, signal, publish) {
      await Promise.resolve();
      if (!signal.aborted) publish({
        scope, ordinal: 1, payload: { kind: 'stdout', text: 'Учебных соединений: ' + view.snapshot().links.length },
      });
    },
  };
  return Object.freeze({
    list: () => coreRegistry(view.snapshot()).list(),
    view,
    open(launch: Launch) {
      const topology = view.snapshot();
      if (!launch.expectedTopology || !sameRef(launch.expectedTopology, topology)) throw new Error('Builder topology conflict');
      const expected = { id: topology.id, revision: topology.revision };
      const session = coreRegistry(topology).open(launch);
      const asyncSession = createAsyncLabSession({
        attemptId: launch.attemptId, scenarioRef: NETWORK_BUILDER_PROTOTYPE_REF, adapterRef: adapterInfo, topologyRef: expected,
      }, view, observation);
      let closed = false;

      function stale() {
        if (closed) throw new Error('Builder session is closed');
        return !sameRef(expected, view.currentRef());
      }
      function requireFresh() {
        if (stale()) throw new Error('Builder topology conflict');
      }
      function replace(links: readonly LabLink[]): EditResult {
        const candidate = { ...topology, revision: expected.revision + 1, links: ordered(links) };
        // Frozen generic topology validates existence and pairs; additionally forbid sharing one
        // simulated port across two point-to-point cables in this specific fixture.
        const endpoints = candidate.links.flatMap(link => link.endpoints.map(endpointKey));
        if (new Set(endpoints).size !== endpoints.length) return { ok: false, reason: 'invalid-topology' };
        try { validateLabTopology(candidate); } catch { return { ok: false, reason: 'invalid-topology' }; }
        return writer.replace(expected, candidate);
      }

      return Object.freeze({
        capabilities: session.capabilities,
        returnContext: session.returnContext,
        snapshot() { requireFresh(); return session.snapshot(); },
        check() { requireFresh(); return session.check(); },
        edit(operation: BuildAction): EditResult {
          if (stale()) return { ok: false, reason: 'revision-conflict' };
          if (typeof operation !== 'string' || !Object.hasOwn(LINKS, operation)) {
            return { ok: false, reason: 'unsupported-operation' };
          }
          const link = LINKS[operation];
          if (topology.links.some(existing => existing.id === link.id || pair(existing) === pair(link))) {
            return { ok: false, reason: 'invalid-topology' };
          }
          return replace([...topology.links, link]);
        },
        resetTopology(): EditResult {
          if (stale()) return { ok: false, reason: 'revision-conflict' };
          if (!topology.links.length) return { ok: false, reason: 'no-change' };
          return replace([]);
        },
        observe() { requireFresh(); return asyncSession.run('observe'); },
        close() {
          if (closed) return;
          closed = true;
          asyncSession.close();
          session.close();
        },
      });
    },
  });
}
