import type { ContractRef } from '../../../contracts/types.ts';
import type { LabTopology } from '../types.ts';
import { validateLabTopology, validLabId } from '../topology.ts';
import { sameRef } from '../../../contracts/catalog.ts';

export interface AsyncTopologyView {
  currentRef(): ContractRef;
  snapshot(): LabTopology;
  subscribe(listener: () => void): () => void;
}

export type TopologyReplaceFailure = 'revision-conflict' | 'invalid-topology';
export type TopologyReplace =
  | { readonly ok: true; readonly revision: ContractRef }
  | { readonly ok: false; readonly reason: TopologyReplaceFailure };

/** Hold the private writer at the one application-designated topology owner.
 * ownerId documents ownership; it is not a credential and cannot mint another writer.
 */
export function createAsyncTopologyOwner(initial: LabTopology, ownerId: string) {
  if (!validLabId(ownerId)) throw new Error('Invalid topology owner ID');
  let current = structuredClone(initial);
  validateLabTopology(current);
  const currentRef = (): ContractRef => ({ id: current.id, revision: current.revision });
  const observers = new Set<() => void>();
  const view: AsyncTopologyView = Object.freeze({
    currentRef,
    snapshot: () => structuredClone(current),
    subscribe(listener: () => void) {
      observers.add(listener);
      return () => { observers.delete(listener); };
    },
  });
  const writer = Object.freeze({
    ownerId,
    replace(expected: ContractRef, next: LabTopology): TopologyReplace {
      if (!sameRef(expected, current)) return { ok: false, reason: 'revision-conflict' };
      let candidate: LabTopology;
      try {
        candidate = structuredClone(next);
        validateLabTopology(candidate);
        if (candidate.id !== current.id || candidate.revision !== current.revision + 1) {
          return { ok: false, reason: 'invalid-topology' };
        }
      } catch {
        return { ok: false, reason: 'invalid-topology' };
      }
      current = candidate;
      const revision = currentRef();
      for (const listener of [...observers]) {
        // Notification failures do not invalidate a committed graph or other subscribers.
        try { listener(); } catch { /* isolate consumer */ }
      }
      return { ok: true, revision };
    },
  });
  return { view, writer };
}
