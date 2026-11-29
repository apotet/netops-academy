import { createAsyncTopologyOwner } from './topology-owner.ts';
import { createAsyncLabSession } from './session.ts';
import type { AsyncLabTransport } from './contract.ts';
import type { LabTopology } from '../types.ts';
import { validLabId } from '../topology.ts';

const topologyFixture = {
  id: 'lab-async-fixture-topology', revision: 1, links: [],
  nodes: [{ id: 'fixture-station', kind: 'workspace', label: 'Условный узел', ports: [] }],
} as const satisfies LabTopology;

type MockAction = 'sample' | 'sample-fault';
const transport: AsyncLabTransport<MockAction> = {
  mode: 'simulation', actions: ['sample', 'sample-fault'],
  async start(scope, action, signal, publish) {
    await Promise.resolve();
    if (signal.aborted) return;
    publish({ scope, ordinal: 1, payload: { kind: 'prompt', label: 'Образец' } });
    await Promise.resolve();
    if (signal.aborted) return;
    if (action === 'sample-fault') {
      publish({ scope, ordinal: 2, payload: { kind: 'stderr', text: 'Синтетическая ошибка' } });
      throw new Error('Synthetic fixture failure');
    }
    publish({ scope, ordinal: 2, payload: { kind: 'stdout', text: 'Синтетическое наблюдение' } });
  },
};

/**
 * An independent fixture must supply its own synthetic attempt ID.
 * Not imported by the app, sync public API or catalogue.
 */
export function createMockAsyncLabSession(attemptId: string) {
  if (!validLabId(attemptId)) throw new Error('Invalid async lab attempt ID');
  const { view, writer } = createAsyncTopologyOwner(topologyFixture, 'lab-async-fixture-owner');
  const session = createAsyncLabSession({
    attemptId,
    scenarioRef: { id: 'lab-async-fixture', revision: 1 },
    adapterRef: { id: 'lab-async-local-mock', revision: 1 },
    topologyRef: view.currentRef(),
  }, view, transport);
  return { session, view, writer };
}
