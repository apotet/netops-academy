export const CONTRACT_SCHEMA_VERSION = 1 as const;
export type ContractId = string;

/** A reference is stable across title changes; incompatible changes get a new revision. */
export interface ContractRef {
  readonly id: ContractId;
  readonly revision: number;
}

export interface LessonRef extends ContractRef {
  /** The content owner resolves this reference after a lesson is accepted. */
  readonly contentKey: string;
}

export interface CourseModule extends ContractRef {
  readonly title: string;
  readonly prerequisiteModuleIds: readonly ContractId[];
  readonly lessons: readonly LessonRef[];
  readonly practice?: ContractRef;
  readonly assessment?: ContractRef;
}

export interface Course extends ContractRef {
  readonly directionId: ContractId;
  readonly title: string;
  readonly modules: readonly CourseModule[];
}

/** The runner is selected by the app, never loaded from a content-supplied URL. */
export interface Practice extends ContractRef {
  readonly runner: 'simulator' | 'cli';
  readonly scenarioKey: string;
  readonly objectives: readonly ContractId[];
}

export interface PracticeEvidence {
  readonly practice: ContractRef;
  readonly completedObjectiveIds: readonly ContractId[];
}

export interface Assessment extends ContractRef {
  readonly bankKey: string;
  readonly questionIds: readonly ContractId[];
  readonly passingCorrect: number;
}

export interface AssessmentEvidence {
  readonly assessment: ContractRef;
  readonly evaluatedQuestionIds: readonly ContractId[];
  readonly correctQuestionIds: readonly ContractId[];
}

export interface Catalog {
  readonly schemaVersion: typeof CONTRACT_SCHEMA_VERSION;
  readonly courses: readonly Course[];
  readonly practices: readonly Practice[];
  readonly assessments: readonly Assessment[];
}

export interface ModuleProgress {
  readonly course: ContractRef;
  readonly module: ContractRef;
  readonly completedLessons: readonly ContractRef[];
  readonly practice?: PracticeEvidence;
  readonly assessment?: AssessmentEvidence;
}

export interface ProgressSnapshot {
  readonly schemaVersion: typeof CONTRACT_SCHEMA_VERSION;
  readonly modules: readonly ModuleProgress[];
}

export type ModuleStatus = 'not-started' | 'in-progress' | 'completed';
