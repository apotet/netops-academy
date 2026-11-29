import { sameRef } from '../../contracts/catalog.ts';
import type { ContractRef } from '../../contracts/types.ts';
import { validLabId, validLabRef } from './topology.ts';
import type { LabObservation, LabScenario, LabSnapshot } from './types.ts';

export interface PracticeAttempt {
  readonly attemptId: string;
  readonly resetIndex: number;
  readonly scenario: ContractRef;
  readonly practice: ContractRef;
  readonly adapter: ContractRef;
  readonly topology: ContractRef;
}

export interface PracticeReceipt extends PracticeAttempt {
  readonly schema: 1;
  readonly kind: 'practice-receipt';
  readonly execution: 'simulation';
  readonly outcome: 'passed';
  readonly credit: 'none';
  readonly goalIds: readonly string[];
}

export interface PracticeInspection {
  readonly attempt: PracticeAttempt;
  readonly receipt?: PracticeReceipt;
}

export const exactPracticeRef = ({ id, revision }: ContractRef): ContractRef => ({ id, revision });

/** Called only with a fresh snapshot/observation of a registry-owned, non-restored session. */
export function inspectPracticeOutcome(
  scenario: LabScenario, adapter: ContractRef, snapshot: LabSnapshot, result: LabObservation,
): PracticeInspection {
  if (snapshot.schema !== 1 || !validLabId(snapshot.attemptId) ||
      !Number.isSafeInteger(snapshot.resetIndex) || snapshot.resetIndex < 0 ||
      ![scenario, scenario.practiceRef, scenario.topology, adapter].every(validLabRef) ||
      result.kind !== 'lab-observation' || result.execution !== 'simulation' || result.credit !== 'none' ||
      result.attemptId !== snapshot.attemptId || result.resetIndex !== snapshot.resetIndex ||
      !sameRef(scenario, snapshot.scenarioRef) || !sameRef(scenario, result.scenarioRef) ||
      !sameRef(adapter, snapshot.adapterRef) || !sameRef(adapter, result.adapterRef) ||
      !sameRef(scenario.topology, snapshot.topologyRef) || !sameRef(scenario.topology, result.topologyRef) ||
      !sameRef(scenario.practiceRef, result.practiceRef)) throw new Error('Incompatible practice observation');
  const expected = scenario.goals.map(goal => goal.id);
  const unique = new Set(result.goalIds);
  if (result.goalIds.length !== unique.size || !result.goalIds.every(id => expected.includes(id)) ||
      result.passed !== (expected.length > 0 && expected.length === unique.size)) throw new Error('Unverified practice outcome');
  const attempt = {
    attemptId: snapshot.attemptId, resetIndex: snapshot.resetIndex,
    scenario: exactPracticeRef(scenario), practice: exactPracticeRef(scenario.practiceRef),
    adapter: exactPracticeRef(adapter), topology: exactPracticeRef(scenario.topology),
  };
  return result.passed ? { attempt, receipt: {
    ...attempt, schema: 1, kind: 'practice-receipt', execution: 'simulation', outcome: 'passed',
    credit: 'none', goalIds: expected,
  } } : { attempt };
}
