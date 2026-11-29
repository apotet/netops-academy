import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_CATALOG, EMPTY_PROGRESS, moduleStatus, validateCatalog } from '../src/contracts/index.ts';

// Fixtures only. No fixture is imported by the app or published as content.
const ref = id => ({ id, revision: 1 });
const directions = new Set(['fixture-direction']);
const lesson = { ...ref('fixture-lesson'), contentKey: 'fixture-content' };
const practice = { ...ref('fixture-practice'), runner: 'cli', scenarioKey: 'fixture-shell', objectives: ['one', 'two'] };
const assessment = {
  ...ref('fixture-test'), bankKey: 'fixture-bank', questionIds: ['q-one', 'q-two', 'q-three', 'q-four', 'q-five'],
  passingCorrect: 4,
};
const module = {
  ...ref('fixture-module'), title: 'Test fixture', lessons: [lesson], prerequisiteModuleIds: [],
  practice: ref(practice.id), assessment: ref(assessment.id),
};
const course = { ...ref('fixture-course'), title: 'Test fixture', directionId: 'fixture-direction', modules: [module] };
const catalog = { schemaVersion: 1, courses: [course], practices: [practice], assessments: [assessment] };
const evidence = {
  course: ref(course.id), module: ref(module.id), completedLessons: [ref(lesson.id)],
  practice: { practice: ref(practice.id), completedObjectiveIds: practice.objectives },
  assessment: {
    assessment: ref(assessment.id), evaluatedQuestionIds: assessment.questionIds,
    correctQuestionIds: assessment.questionIds.slice(0, 4),
  },
};

test('default catalog and progress are empty and validate without a placeholder', () => {
  validateCatalog(EMPTY_CATALOG, directions);
  assert.deepEqual(EMPTY_CATALOG.courses, []);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.deepEqual(EMPTY_CATALOG.assessments, []);
  assert.deepEqual(EMPTY_PROGRESS, { schemaVersion: 1, modules: [] });
  assert.equal(moduleStatus(catalog, course, module), 'not-started');
});

test('catalog accepts consistent references and rejects stale or circular ones', () => {
  validateCatalog(catalog, directions);
  assert.throws(() => validateCatalog({ ...catalog, practices: [{ ...practice, revision: 2 }] }, directions), /stale practice/);
  const B = { ...module, id: 'other-module', prerequisiteModuleIds: [module.id] };
  const A = { ...module, prerequisiteModuleIds: [B.id] };
  assert.throws(() => validateCatalog({ ...catalog, courses: [{ ...course, modules: [A, B] }] }, directions), /prerequisite cycle/);
  assert.throws(() => validateCatalog(catalog, new Set()), /missing title or direction/);
  assert.throws(() => validateCatalog({ ...catalog, courses: [course, course] }, directions), /duplicate id/);
});

test('assessments require five distinct questions and an achievable threshold', () => {
  const validate = a => validateCatalog({ ...catalog, assessments: [a] }, directions);
  assert.throws(() => validate({ ...assessment, questionIds: ['q-one', 'q-two', 'q-three', 'q-four'] }), /at least five/);
  assert.throws(() => validate({ ...assessment, questionIds: [...assessment.questionIds, 'q-one'] }), /duplicate ids/);
  assert.throws(() => validate({ ...assessment, passingCorrect: 6 }), /invalid passing threshold/);
});

test('progress completes only from matching lesson, practice and full assessment evidence', () => {
  const status = record => moduleStatus(catalog, course, module, record);
  assert.equal(status(evidence), 'completed');
  assert.equal(status({ ...evidence, module: { ...evidence.module, revision: 2 } }), 'not-started');
  assert.equal(status({ ...evidence, completedLessons: [] }), 'in-progress');
  assert.equal(status({ ...evidence, practice: { ...evidence.practice, completedObjectiveIds: ['one', 'one'] } }), 'in-progress');
  assert.equal(status({ ...evidence, assessment: { ...evidence.assessment, evaluatedQuestionIds: assessment.questionIds.slice(0, 4) } }), 'in-progress');
  assert.equal(status({ ...evidence, assessment: { ...evidence.assessment, correctQuestionIds: ['q-one', 'q-two', 'q-three'] } }), 'in-progress');
});
