import type { ContractRef } from '../../../contracts/types.ts';

export interface AsyncLabIdentity {
  readonly attemptId: string;
  readonly scenarioRef: ContractRef;
  readonly adapterRef: ContractRef;
  readonly topologyRef: ContractRef;
}

export interface AsyncOperationScope extends AsyncLabIdentity {
  readonly epoch: number;
  readonly operationId: number;
}

export type AsyncDataEnvelope =
  | { readonly kind: 'stdout'; readonly text: string }
  | { readonly kind: 'stderr'; readonly text: string }
  | { readonly kind: 'prompt'; readonly label: string };

export type AsyncTerminal =
  | { readonly outcome: 'succeeded' }
  | { readonly outcome: 'failed'; readonly error: 'transport-failure' | 'protocol-error' | 'topology-conflict' }
  | { readonly outcome: 'cancelled'; readonly reason: 'requested' | 'reset' | 'closed' };

export type AsyncEvent = {
  readonly scope: AsyncOperationScope;
  readonly sequence: number;
} & (
  | AsyncDataEnvelope
  | { readonly kind: 'status'; readonly phase: 'running' | 'cancelling' }
  | ({ readonly kind: 'completion'; readonly credit: 'none' } & AsyncTerminal)
);

export type AsyncCompletion = Extract<AsyncEvent, { kind: 'completion' }>;

export interface AsyncTransportFrame {
  readonly scope: AsyncOperationScope;
  /** Starts at 1 for each operation; only adapter-authored data uses this sequence. */
  readonly ordinal: number;
  readonly payload: AsyncDataEnvelope;
}

export interface AsyncLabTransport<Action extends string> {
  readonly mode: 'simulation';
  readonly actions: readonly Action[];
  /** No command, code, endpoint or credentials. Action is a compiled finite local discriminant. */
  start(scope: AsyncOperationScope, action: Action, signal: AbortSignal,
    publish: (frame: AsyncTransportFrame) => void): Promise<void>;
}

export interface AsyncOperationHandle {
  readonly scope: AsyncOperationScope;
  readonly done: Promise<AsyncCompletion>;
  events(): readonly AsyncEvent[];
}

export interface AsyncExperimentalCheckpoint {
  readonly schema: 1;
  readonly kind: 'async-lab-experimental';
  readonly execution: 'simulation';
  readonly credit: 'none';
  readonly scope: AsyncOperationScope;
}
