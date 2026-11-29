import { sameRef } from '../../../contracts/catalog.ts';
import { validLabId, validLabRef } from '../topology.ts';
import type { AsyncTopologyView } from './topology-owner.ts';
import type {
  AsyncCompletion, AsyncDataEnvelope, AsyncEvent, AsyncExperimentalCheckpoint, AsyncLabIdentity,
  AsyncLabTransport, AsyncOperationHandle, AsyncOperationScope, AsyncTerminal,
} from './contract.ts';

const maxDataFrames = 128;
const maxSequence = 1_000_000;
const clone = <T>(value: T): T => structuredClone(value);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const hasKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
function matchingRef(value: unknown, expected: AsyncLabIdentity['scenarioRef']): boolean {
  return isObject(value) && hasKeys(value, ['id', 'revision']) &&
    value.id === expected.id && value.revision === expected.revision;
}
function exactScope(value: unknown, expected: AsyncOperationScope): boolean {
  return isObject(value) && hasKeys(value, ['attemptId', 'scenarioRef', 'adapterRef', 'topologyRef', 'epoch', 'operationId']) &&
    value.attemptId === expected.attemptId && value.epoch === expected.epoch && value.operationId === expected.operationId &&
    matchingRef(value.scenarioRef, expected.scenarioRef) && matchingRef(value.adapterRef, expected.adapterRef) &&
    matchingRef(value.topologyRef, expected.topologyRef);
}
function validIdentity(value: AsyncLabIdentity): boolean {
  return validLabId(value.attemptId) && validLabRef(value.scenarioRef) &&
    validLabRef(value.adapterRef) && validLabRef(value.topologyRef);
}
const validCounter = (value: number, minimum: number) => Number.isSafeInteger(value) && value >= minimum && value <= maxSequence;
const plainText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 512 &&
  !/[\u0000-\u0008\u000B-\u001F\u007F]/.test(value);
function dataEnvelope(value: unknown): AsyncDataEnvelope | null {
  if (!isObject(value)) return null;
  if ((value.kind === 'stdout' || value.kind === 'stderr') &&
    hasKeys(value, ['kind', 'text']) && plainText(value.text)) return { kind: value.kind, text: value.text };
  if (value.kind === 'prompt' && hasKeys(value, ['kind', 'label']) && plainText(value.label)) {
    return { kind: 'prompt', label: value.label };
  }
  // Core, not transport, owns status and completion.
  return null;
}

interface Operation {
  readonly scope: AsyncOperationScope;
  readonly controller: AbortController;
  readonly events: AsyncEvent[];
  readonly resolve: (completion: AsyncCompletion) => void;
  lastOrdinal: number;
}

function checkpoint(scope: AsyncOperationScope): AsyncExperimentalCheckpoint {
  const ref = ({ id, revision }: AsyncLabIdentity['scenarioRef']) => ({ id, revision });
  return {
    schema: 1, kind: 'async-lab-experimental', execution: 'simulation', credit: 'none',
    scope: {
      attemptId: scope.attemptId,
      scenarioRef: ref(scope.scenarioRef),
      adapterRef: ref(scope.adapterRef),
      topologyRef: ref(scope.topologyRef),
      epoch: scope.epoch,
      operationId: scope.operationId,
    },
  };
}

/** Decode data for a known, exact operation; this neither resumes a runner nor vouches for a skill. */
export function readAsyncExperimentalCheckpoint(value: unknown, expected: AsyncOperationScope): AsyncExperimentalCheckpoint | null {
  if (!isObject(value) || !hasKeys(value, ['schema', 'kind', 'execution', 'credit', 'scope']) ||
    value.schema !== 1 || value.kind !== 'async-lab-experimental' || value.execution !== 'simulation' ||
    value.credit !== 'none' || !validIdentity(expected) || !validCounter(expected.epoch, 0) ||
    !validCounter(expected.operationId, 1) || !exactScope(value.scope, expected)) return null;
  return checkpoint(expected);
}

export function createAsyncLabSession<Action extends string>(
  identity: AsyncLabIdentity, topology: AsyncTopologyView, transport: AsyncLabTransport<Action>,
) {
  const exact = {
    attemptId: identity.attemptId,
    scenarioRef: { id: identity.scenarioRef.id, revision: identity.scenarioRef.revision },
    adapterRef: { id: identity.adapterRef.id, revision: identity.adapterRef.revision },
    topologyRef: { id: identity.topologyRef.id, revision: identity.topologyRef.revision },
  };
  if (!validIdentity(exact) || transport.mode !== 'simulation' ||
    !sameRef(exact.topologyRef, topology.currentRef())) throw new Error('Incompatible async lab identity');
  const actions = new Set(transport.actions);
  if (!actions.size || actions.size !== transport.actions.length || ![...actions].every(validLabId)) {
    throw new Error('Invalid async lab action IDs');
  }
  const start = transport.start.bind(transport);
  let epoch = 0, operationId = 0;
  let active: Operation | null = null, closed = false, staleTopology = false, resetting = false;
  let successScope: AsyncOperationScope | null = null;

  function finish(op: Operation, terminal: AsyncTerminal, abort = false) {
    if (active !== op || op.scope.epoch !== epoch) return;
    active = null; // Fence before abort listeners or transport promise callbacks run.
    const completion: AsyncCompletion = {
      kind: 'completion', credit: 'none', ...terminal, scope: clone(op.scope), sequence: op.events.length + 1,
    };
    op.events.push(completion);
    successScope = terminal.outcome === 'succeeded' ? clone(op.scope) : null;
    op.resolve(clone(completion));
    if (abort) op.controller.abort();
  }

  function onTopologyChange() {
    if (sameRef(exact.topologyRef, topology.currentRef())) return;
    staleTopology = true;
    successScope = null;
    if (active) finish(active, { outcome: 'failed', error: 'topology-conflict' }, true);
  }
  const unsubscribe = topology.subscribe(onTopologyChange);

  function usable() {
    if (closed) throw new Error('Async lab session is closed');
    if (resetting) throw new Error('Async lab reset is in progress');
    onTopologyChange();
    if (staleTopology) throw new Error('Async lab topology conflict');
  }

  function cancelActive(reason: 'requested' | 'reset' | 'closed'): boolean {
    const op = active;
    if (!op) return false;
    op.events.push({ kind: 'status', phase: 'cancelling', scope: clone(op.scope), sequence: op.events.length + 1 });
    finish(op, { outcome: 'cancelled', reason }, true);
    return true;
  }

  function run(action: Action): AsyncOperationHandle {
    usable();
    if (active) throw new Error('Async lab operation already running');
    if (!actions.has(action)) throw new Error('Unsupported async lab action');
    if (operationId >= maxSequence) throw new Error('Async lab operation limit reached');
    const scope: AsyncOperationScope = { ...clone(exact), epoch, operationId: ++operationId };
    let resolve!: Operation['resolve'];
    const done = new Promise<AsyncCompletion>(callback => { resolve = callback; });
    const op: Operation = {
      scope,
      controller: new AbortController(),
      events: [{ kind: 'status', phase: 'running', scope: clone(scope), sequence: 1 }],
      resolve, lastOrdinal: 0,
    };
    active = op;
    successScope = null;
    const publish = (frame: unknown) => {
      if (active !== op || op.scope.epoch !== epoch) return;
      onTopologyChange();
      if (active !== op) return;
      if (!isObject(frame) || !hasKeys(frame, ['scope', 'ordinal', 'payload']) || !exactScope(frame.scope, scope) ||
        typeof frame.ordinal !== 'number' || !Number.isSafeInteger(frame.ordinal) || frame.ordinal < 1 ||
        frame.ordinal > maxDataFrames) {
        finish(op, { outcome: 'failed', error: 'protocol-error' }, true);
        return;
      }
      if (frame.ordinal <= op.lastOrdinal) return; // Exact-scope duplicate or reordered older data.
      const payload = dataEnvelope(frame.payload);
      if (frame.ordinal !== op.lastOrdinal + 1 || !payload) {
        finish(op, { outcome: 'failed', error: 'protocol-error' }, true);
        return;
      }
      op.lastOrdinal = frame.ordinal;
      op.events.push({ ...payload, scope: clone(scope), sequence: op.events.length + 1 });
    };
    void Promise.resolve().then(() => {
      if (active !== op) return; // A same-tick cancel must never start the transport.
      return start(clone(scope), action, op.controller.signal, publish);
    }).then(
      () => {
        onTopologyChange();
        finish(op, { outcome: 'succeeded' });
      },
      () => {
        onTopologyChange();
        finish(op, { outcome: 'failed', error: 'transport-failure' });
      },
    );
    return { scope: clone(scope), done, events: () => clone(op.events) };
  }

  return {
    run,
    cancel: () => cancelActive('requested'),
    reset() {
      usable();
      if (epoch >= maxSequence) throw new Error('Async lab reset limit reached');
      resetting = true;
      try {
        cancelActive('reset');
        successScope = null;
        epoch += 1;
        return epoch;
      } finally {
        resetting = false;
      }
    },
    close() {
      if (closed) return;
      closed = true;
      unsubscribe();
      successScope = null;
      cancelActive('closed');
    },
    checkpoint(): AsyncExperimentalCheckpoint | null {
      if (closed) return null;
      onTopologyChange();
      return !staleTopology && successScope ? checkpoint(successScope) : null;
    },
  };
}
