import type { Catalog, Course, CourseModule } from '../contracts/types.ts';
import {
  DEMO_ASSESSMENT, DEMO_ASSESSMENT_QUESTIONS, DEMO_CATALOG, DEMO_COURSE, DEMO_ENGINE, DEMO_MODULE,
  DEMO_SESSION_STORAGE_KEY,
} from '../demo/ipDemoModule.ts';
import { createModuleEngine, EMPTY_MODULE_SESSION } from './module.ts';
import { createProgressJournal, type JournalPort } from './progress-journal.ts';
import { objectRecord, onlyStrings, type ModuleStorageCodec } from './storage.ts';
import { STUDIO_V2_BANK } from './studio-legacy-bank.ts';

export const STUDIO_JOURNAL_FILENAME = 'netops-academy-progress-recovery.json';

const optionId = (index: number) => `choice-${index + 1}`;
const oldAssessment = {
  id: 'demo-assessment-net05', revision: 1, bankKey: 'demo-bank-net05',
  questionIds: STUDIO_V2_BANK.map(question => question.id), passingCorrect: 4,
};
const oldModule: CourseModule = {
  id: 'demo-module-net05-core', revision: 1, title: 'Studio v2 archive',
  lessons: [], prerequisiteModuleIds: [], assessment: oldAssessment,
};
const oldCourse: Course = {
  id: 'demo-course-net05', revision: 1, directionId: 'ip-addressing', title: 'Studio v2 archive', modules: [oldModule],
};
const oldCatalog: Catalog = { schemaVersion: 1, courses: [oldCourse], practices: [], assessments: [oldAssessment] };
const oldEngine = createModuleEngine(oldCatalog, oldCourse, oldModule, {
  kind: 'module',
  bank: {
    key: oldAssessment.bankKey,
    items: STUDIO_V2_BANK.map(question => ({
      id: question.id, optionIds: question.options.map((_item, i) => optionId(i)), correctOptionId: optionId(question.correctIndex),
    })),
  },
});
const activeBankSignature = DEMO_ASSESSMENT_QUESTIONS.map(({ id, prompt, options, correctIndex }) => ({ id, prompt, options, correctIndex }));
const demoBankRevisionReused = DEMO_ASSESSMENT.id === oldAssessment.id && DEMO_ASSESSMENT.revision === oldAssessment.revision &&
  (JSON.stringify(activeBankSignature) !== JSON.stringify(STUDIO_V2_BANK) ||
   DEMO_ASSESSMENT.bankKey !== oldAssessment.bankKey || DEMO_ASSESSMENT.passingCorrect !== oldAssessment.passingCorrect ||
   JSON.stringify(DEMO_ASSESSMENT.questionIds) !== JSON.stringify(oldAssessment.questionIds));

const studioEngine = createModuleEngine(DEMO_CATALOG, DEMO_COURSE, DEMO_MODULE, {
  kind: 'module', bank: { key: DEMO_ASSESSMENT.bankKey, items: [...DEMO_ENGINE.questions.values()] },
});

const legacyFields = ['readLessonIds', 'completedObjectiveIds', 'assessmentAnswers', 'assessmentSubmitted', 'isSimulatedPreset'];
const legacyLessons = new Set(['demo-net05-l1', 'demo-net05-l2', 'demo-net05-l3', 'demo-net05-l4']);
const legacyObjectives = new Set(['obj-subnet-split', 'obj-gateway-mismatch', 'obj-route-lpm']);
const legacyCodec: ModuleStorageCodec = {
  key: DEMO_SESSION_STORAGE_KEY,
  versionKey: oldEngine.versionKey,
  decode(raw) {
    const input: unknown = JSON.parse(raw);
    if (!objectRecord(input) || Object.keys(input).length !== legacyFields.length ||
        !legacyFields.every(k => Object.hasOwn(input, k)) || !onlyStrings(input.readLessonIds) ||
        !input.readLessonIds.every(id => legacyLessons.has(id)) || !onlyStrings(input.completedObjectiveIds) ||
        !input.completedObjectiveIds.every(id => legacyObjectives.has(id)) || !objectRecord(input.assessmentAnswers) ||
        typeof input.assessmentSubmitted !== 'boolean' || typeof input.isSimulatedPreset !== 'boolean') {
      throw new Error('Unsupported Studio v2 progress shape');
    }
    const draft: Record<string, string> = {};
    for (const [id, index] of Object.entries(input.assessmentAnswers)) {
      const question = STUDIO_V2_BANK.find(item => item.id === id);
      if (!question || typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= question.options.length) {
        throw new Error('Unsupported Studio v2 assessment draft');
      }
      draft[id] = optionId(index);
    }
    if (input.assessmentSubmitted && Object.keys(draft).length !== STUDIO_V2_BANK.length) {
      throw new Error('Unrecognized Studio v2 submission');
    }
    // A false preset flag is not proof: the historical reducer erased it on any real edit.
    // Old marks, objectives, scores, and explicitly submitted attempts always stay archive-only.
    return input.assessmentSubmitted || input.isSimulatedPreset
      ? EMPTY_MODULE_SESSION : { ...EMPTY_MODULE_SESSION, assessmentAnswers: draft };
  },
  encode() { throw new Error('Studio v2 storage is archival and read-only'); },
};

export function createStudioJournal(storage: JournalPort, config: { readonly nextId?: () => string } = {}) {
  // A future mistaken bank edit must not reinterpret even already materialized draft/evidence as this revision.
  const journal = createProgressJournal(storage, studioEngine, {
    nextId: config.nextId,
    legacy: [{ engine: oldEngine, codec: legacyCodec }],
  });
  const available = !demoBankRevisionReused;
  return {
    exportRecovery: journal.exportRecovery,
    load: () => available ? journal.load() : { available: false, reason: 'unreadable' } as const,
    dispatch: (action: Parameters<typeof journal.dispatch>[0]) =>
      available ? journal.dispatch(action) : { saved: false, reason: 'unreadable' } as const,
    hasLegacyArchive() {
      try { return storage.getItem(DEMO_SESSION_STORAGE_KEY) !== null; } catch { return false; }
    },
    watches(key: string | null) {
      return key === null || key === DEMO_SESSION_STORAGE_KEY || key.startsWith(journal.scope);
    },
    scope: journal.scope,
  };
}

/** Unmounted operator binding: the same reader and evidence policy as Studio, without active write methods. */
export function createBoundStudioQuarantine(storage: JournalPort) {
  if (demoBankRevisionReused) throw new Error('Unrecognized Studio recovery policy');
  const { scope, inspectQuarantine, restoreQuarantine } = createProgressJournal(storage, studioEngine, {
    legacy: [{ engine: oldEngine, codec: legacyCodec }],
  });
  return { scope, versionKey: studioEngine.versionKey, inspectQuarantine, restoreQuarantine };
}
