import { sameRef } from './catalog.ts';
import { CONTRACT_SCHEMA_VERSION } from './types.ts';
import type { Catalog, Course, CourseModule, ModuleProgress, ModuleStatus, ProgressSnapshot } from './types.ts';

export const EMPTY_PROGRESS: ProgressSnapshot = Object.freeze({
  schemaVersion: CONTRACT_SCHEMA_VERSION,
  modules: Object.freeze([]),
});

function uniqueSubset(candidate: readonly string[], expected: readonly string[]) {
  return new Set(candidate).size === candidate.length && candidate.every(id => expected.includes(id));
}

/** Returns only what explicit, revision-matched evidence supports.
 * This is not storage, identity, sync, or proof of a real-world qualification.
 */
export function moduleStatus(
  catalog: Catalog,
  course: Course,
  module: CourseModule,
  progress?: ModuleProgress,
): ModuleStatus {
  if (!progress || !sameRef(progress.course, course) || !sameRef(progress.module, module)) return 'not-started';
  const knownLessons = new Set(progress.completedLessons
    .filter(ref => module.lessons.some(lesson => sameRef(ref, lesson))).map(ref => ref.id));
  let observed = knownLessons.size > 0;
  let complete = knownLessons.size === module.lessons.length;
  let activities = module.lessons.length;

  if (module.practice) {
    activities += 1;
    const expected = catalog.practices.find(p => sameRef(p, module.practice!));
    const actual = progress.practice;
    const matched = expected && actual && sameRef(actual.practice, expected)
      && uniqueSubset(actual.completedObjectiveIds, expected.objectives);
    observed ||= Boolean(matched && actual.completedObjectiveIds.length > 0);
    complete &&= Boolean(matched && actual.completedObjectiveIds.length === expected.objectives.length);
  }
  if (module.assessment) {
    activities += 1;
    const expected = catalog.assessments.find(a => sameRef(a, module.assessment!));
    const actual = progress.assessment;
    const matched = expected && actual && sameRef(actual.assessment, expected)
      && uniqueSubset(actual.evaluatedQuestionIds, expected.questionIds)
      && uniqueSubset(actual.correctQuestionIds, actual.evaluatedQuestionIds);
    observed ||= Boolean(matched && actual.evaluatedQuestionIds.length > 0);
    complete &&= Boolean(matched && actual.evaluatedQuestionIds.length === expected.questionIds.length
      && actual.correctQuestionIds.length >= expected.passingCorrect);
  }

  return complete && activities > 0 ? 'completed' : observed ? 'in-progress' : 'not-started';
}
