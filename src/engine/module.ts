import { sameRef, type Catalog, type ContractRef, type ModuleProgress } from '../contracts/index.ts';
import { moduleStatus } from '../contracts/progress.ts';

export const COURSE_FINAL_POLICY = Object.freeze({
  questionCount: 20,
  passingCorrect: 16,
  timeLimit: null,
} as const);

export interface AssessmentItem {
  readonly id: string;
  readonly optionIds: readonly string[];
  readonly correctOptionId: string;
}

export interface AssessmentBank {
  readonly key: string;
  readonly items: readonly AssessmentItem[];
}

export interface ModuleSession {
  readonly readLessonIds: readonly string[];
  readonly completedObjectiveIds: readonly string[];
  readonly assessmentAnswers: Readonly<Record<string, string>>;
  readonly assessmentSubmitted: boolean;
  readonly isSimulatedPreset: boolean;
}

export const EMPTY_MODULE_SESSION: ModuleSession = Object.freeze({
  readLessonIds: Object.freeze([]),
  completedObjectiveIds: Object.freeze([]),
  assessmentAnswers: Object.freeze({}),
  assessmentSubmitted: false,
  isSimulatedPreset: false,
});

export type ModuleAction =
  | { type: 'toggle-lesson'; id: string }
  | { type: 'complete-objective'; id: string }
  | { type: 'reset-objectives' }
  | { type: 'answer'; id: string; optionId: string }
  | { type: 'submit' }
  | { type: 'reset-assessment' }
  | { type: 'reset-all' }
  | { type: 'apply-demo-preset'; session: ModuleSession };

const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const goodId = (v: unknown): v is string => typeof v === 'string' && idPattern.test(v);
const validRef = (v: ContractRef) => goodId(v.id) && Number.isSafeInteger(v.revision) && v.revision > 0;
const ref = ({ id, revision }: ContractRef): ContractRef => ({ id, revision });

export function createModuleEngine(
  catalog: Catalog,
  courseRef: ContractRef,
  moduleRef: ContractRef,
  config: { readonly kind: 'module' | 'demo' | 'course-final'; readonly bank?: AssessmentBank },
) {
  if (!validRef(courseRef) || !validRef(moduleRef)) throw new Error('Invalid Academy course or module identity');
  const resolvedCourse = catalog.courses.find(item => sameRef(item, courseRef));
  const resolvedModule = resolvedCourse?.modules.find(item => sameRef(item, moduleRef));
  if (!resolvedCourse || !resolvedModule) throw new Error('Academy module version not registered');
  const course = resolvedCourse, module = resolvedModule;
  const lessons = new Map(module.lessons.map(item => [item.id, ref(item)]));
  if (lessons.size !== module.lessons.length || module.lessons.some(item => !validRef(item))) {
    throw new Error('Invalid Academy lesson identity');
  }
  const practice = module.practice && catalog.practices.find(item => sameRef(item, module.practice!));
  const assessment = module.assessment && catalog.assessments.find(item => sameRef(item, module.assessment!));
  if (module.practice && !practice || module.assessment && !assessment) throw new Error('Unresolved Academy activity');
  const objectives = new Set(practice?.objectives ?? []);
  if (practice && (!validRef(practice) || objectives.size !== practice.objectives.length || !objectives.size ||
    ![...objectives].every(goodId))) throw new Error('Invalid Academy practice objective');
  if (config.kind === 'course-final' && !assessment) {
    throw new Error('Academy course final requires a registered assessment');
  }
  const bank = config.bank;
  const questions = new Map(bank?.items.map(item => [item.id, item]) ?? []);
  if (assessment) {
    if (!validRef(assessment) || !bank || bank.key !== assessment.bankKey || questions.size !== bank.items.length ||
      questions.size !== assessment.questionIds.length || new Set(assessment.questionIds).size !== questions.size ||
      !assessment.questionIds.every(id => questions.has(id)) ||
      !Number.isSafeInteger(assessment.passingCorrect) || assessment.passingCorrect <= 0 ||
      assessment.passingCorrect > questions.size || questions.size < 5 ||
      config.kind === 'course-final' && (questions.size !== COURSE_FINAL_POLICY.questionCount ||
        assessment.passingCorrect !== COURSE_FINAL_POLICY.passingCorrect)) {
      throw new Error('Invalid Academy assessment bank or completion policy');
    }
    for (const item of questions.values()) {
      if (!goodId(item.id) || item.optionIds.length < 2 || new Set(item.optionIds).size !== item.optionIds.length ||
        !item.optionIds.every(goodId) || !item.optionIds.includes(item.correctOptionId)) {
        throw new Error('Invalid Academy assessment options');
      }
    }
  } else if (bank) {
    throw new Error('Academy assessment bank without a registered assessment');
  }

  function normalize(value: ModuleSession): ModuleSession {
    const ids = (values: readonly string[], allowed: ReadonlySet<string> | ReadonlyMap<string, unknown>) =>
      [...new Set(values.filter(id => allowed.has(id)))];
    const assessmentAnswers = Object.fromEntries(Object.entries(value.assessmentAnswers)
      .filter(([question, option]) => questions.get(question)?.optionIds.includes(option)));
    return {
      readLessonIds: ids(value.readLessonIds, lessons),
      completedObjectiveIds: ids(value.completedObjectiveIds, objectives),
      assessmentAnswers,
      assessmentSubmitted: !!assessment && value.assessmentSubmitted && Object.keys(assessmentAnswers).length === questions.size,
      isSimulatedPreset: config.kind === 'demo' && value.isSimulatedPreset,
    };
  }

  function reduce(state: ModuleSession, action: ModuleAction): ModuleSession {
    const changed = (fields: Partial<ModuleSession>) => ({ ...state, isSimulatedPreset: false, ...fields });
    switch (action.type) {
      case 'toggle-lesson': {
        if (!lessons.has(action.id)) return state;
        return changed({
          readLessonIds: state.readLessonIds.includes(action.id)
            ? state.readLessonIds.filter(id => id !== action.id)
            : [...state.readLessonIds, action.id],
        });
      }
      case 'complete-objective':
        return objectives.has(action.id) && !state.completedObjectiveIds.includes(action.id)
          ? changed({ completedObjectiveIds: [...state.completedObjectiveIds, action.id] }) : state;
      case 'reset-objectives':
        return changed({ completedObjectiveIds: [] });
      case 'answer':
        return !state.assessmentSubmitted && questions.get(action.id)?.optionIds.includes(action.optionId)
          ? changed({ assessmentAnswers: { ...state.assessmentAnswers, [action.id]: action.optionId } }) : state;
      case 'submit':
        return assessment && !state.assessmentSubmitted && Object.keys(state.assessmentAnswers).length === questions.size &&
          Object.entries(state.assessmentAnswers).every(([id, option]) => questions.get(id)?.optionIds.includes(option))
          ? changed({ assessmentSubmitted: true }) : state;
      case 'reset-assessment':
        return changed({ assessmentAnswers: {}, assessmentSubmitted: false });
      case 'reset-all':
        return EMPTY_MODULE_SESSION;
      case 'apply-demo-preset':
        return config.kind === 'demo' ? normalize({ ...action.session, isSimulatedPreset: true }) : state;
    }
  }

  function evaluate(value: ModuleSession) {
    const state = normalize(value);
    const evaluatedQuestionIds = state.assessmentSubmitted ? Object.keys(state.assessmentAnswers) : [];
    const correctQuestionIds = evaluatedQuestionIds.filter(id => state.assessmentAnswers[id] === questions.get(id)?.correctOptionId);
    const progress: ModuleProgress = {
      course: ref(course),
      module: ref(module),
      completedLessons: state.readLessonIds.map(id => lessons.get(id)!),
      ...(practice && {
        practice: { practice: ref(practice), completedObjectiveIds: state.completedObjectiveIds },
      }),
      ...(assessment && {
        assessment: { assessment: ref(assessment), evaluatedQuestionIds, correctQuestionIds },
      }),
    };
    return {
      progress,
      contractStatus: moduleStatus(catalog, course, module, progress),
      correctCount: correctQuestionIds.length,
      assessmentPassed: !!assessment && state.assessmentSubmitted && correctQuestionIds.length >= assessment.passingCorrect,
    };
  }

  /** Course, module and activity revisions isolate rollback, including edits that bump just a lesson. */
  const versionKey = [
    config.kind,
    `${course.id}.${course.revision}`, `${module.id}.${module.revision}`,
    ...[...lessons.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      .map(item => `l.${item.id}.${item.revision}`),
    ...(practice ? [`p.${practice.id}.${practice.revision}`] : []),
    ...(assessment ? [`a.${assessment.id}.${assessment.revision}`] : []),
  ].join('/');
  return {
    course, module, lessons, practice, assessment, questions, versionKey, kind: config.kind,
    normalize, reduce, evaluate,
  };
}

export type ModuleEngine = ReturnType<typeof createModuleEngine>;

/** Only carry forward explicitly matching activity revisions. Prior records stay untouched for rollback. */
export function carryForward(next: ModuleEngine, previous: ModuleEngine, value: ModuleSession): ModuleSession {
  if (next.course.id !== previous.course.id || next.module.id !== previous.module.id || next.kind !== previous.kind) {
    throw new Error('Unrelated Academy module cannot supply progress');
  }
  const state = previous.normalize(value);
  const matchingAssessment = !!next.assessment && !!previous.assessment && sameRef(next.assessment, previous.assessment);
  return next.normalize({
    readLessonIds: state.readLessonIds.filter(id => {
      const a = next.lessons.get(id), b = previous.lessons.get(id);
      return !!a && !!b && sameRef(a, b);
    }),
    completedObjectiveIds: next.practice && previous.practice && sameRef(next.practice, previous.practice)
      ? state.completedObjectiveIds : [],
    assessmentAnswers: matchingAssessment ? state.assessmentAnswers : {},
    assessmentSubmitted: matchingAssessment && state.assessmentSubmitted,
    isSimulatedPreset: state.isSimulatedPreset,
  });
}
