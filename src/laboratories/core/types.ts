import type { ContractRef } from '../../contracts/types.ts';
import type { AcademyFrame } from '../../engine/navigation.ts';

export const LAB_KINDS = ['network-cli', 'linux-lab', 'packet-lab', 'network-builder', 'code-lab', 'cloud-lab'] as const;
export type LabKind = (typeof LAB_KINDS)[number];

export const LAB_CAPABILITIES = [
  'topology', 'typed-actions', 'check-goals', 'snapshot', 'console', 'packet-trace', 'build-topology',
  'code-observation', 'cloud-model',
] as const;
export type LabCapability = (typeof LAB_CAPABILITIES)[number];

export interface LabPort {
  readonly id: string;
  readonly label: string;
}
export interface LabNode {
  readonly id: string;
  readonly kind: 'device' | 'host' | 'service' | 'segment' | 'workspace';
  readonly label: string;
  readonly ports: readonly LabPort[];
}
export interface LabEndpoint {
  readonly nodeId: string;
  readonly portId: string;
}
export interface LabLink {
  readonly id: string;
  readonly endpoints: readonly [LabEndpoint, LabEndpoint];
}

/** Shared identity and adjacency only. No hosts, addresses, APIs, credentials or execution handles. */
export interface LabTopology extends ContractRef {
  readonly nodes: readonly LabNode[];
  readonly links: readonly LabLink[];
}

export interface LabGoal {
  readonly id: string;
  readonly label: string;
}

export interface LabScenario extends ContractRef {
  readonly kind: LabKind;
  readonly title: string;
  readonly practiceRef: ContractRef;
  readonly needs: readonly LabCapability[];
  readonly topology: LabTopology;
  readonly goals: readonly LabGoal[];
}

export interface LabAdapterInfo extends ContractRef {
  readonly kind: LabKind;
  readonly execution: 'simulation';
  readonly capabilities: readonly LabCapability[];
}

export type LabJson = null | boolean | number | string | readonly LabJson[] | LabState;
export interface LabState { readonly [key: string]: LabJson }

export interface LabAdapter<S extends LabState, A> {
  readonly info: LabAdapterInfo;
  initial(scenario: LabScenario): S;
  parseAction(input: unknown, scenario: LabScenario): A | undefined;
  decodeState(input: unknown, scenario: LabScenario): S | undefined;
  apply(state: S, action: A, scenario: LabScenario): S;
  achieved(state: S, scenario: LabScenario): readonly string[];
}

export type LabReturnContext = { readonly frame: AcademyFrame; readonly safeLanding: 'practice' | 'textbook' };

export interface LabSnapshot {
  readonly schema: 1;
  readonly attemptId: string;
  readonly resetIndex: number;
  readonly scenarioRef: ContractRef;
  readonly adapterRef: ContractRef;
  readonly topologyRef: ContractRef;
  readonly state: LabState;
}

/** Deliberately not assignable to Academy PracticeEvidence; cannot confirm a skill. */
export interface LabObservation {
  readonly kind: 'lab-observation';
  readonly execution: 'simulation';
  readonly credit: 'none';
  readonly attemptId: string;
  readonly resetIndex: number;
  readonly scenarioRef: ContractRef;
  readonly adapterRef: ContractRef;
  readonly topologyRef: ContractRef;
  readonly practiceRef: ContractRef;
  readonly passed: boolean;
  readonly goalIds: readonly string[];
}

export interface LabSession {
  readonly capabilities: readonly LabCapability[];
  readonly returnContext: LabReturnContext;
  snapshot(): LabSnapshot;
  dispatch(input: unknown): LabSnapshot;
  check(): LabObservation;
  reset(): LabSnapshot;
  close(): void;
}
