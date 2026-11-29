import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_CATALOG, EMPTY_PROGRESS, validateCatalog } from '../src/contracts/index.ts';
import {
  CLEAN_DEMO_SESSION,
  DEMO_ASSESSMENT_QUESTIONS,
  DEMO_CATALOG,
  DEMO_LESSONS,
  DEMO_PRACTICE_OBJECTIVES,
  evaluateDemoMastery,
} from '../src/demo/ipDemoModule.ts';

test('demo module validates against Stage 1 contracts without altering EMPTY_CATALOG', () => {
  assert.equal(EMPTY_CATALOG.courses.length, 0);
  assert.equal(EMPTY_PROGRESS.modules.length, 0);
  validateCatalog(DEMO_CATALOG, new Set(['ip-addressing']));
});

test('demo mastery transitions honestly from unstarted to verified only with full evidence', () => {
  assert.equal(evaluateDemoMastery(CLEAN_DEMO_SESSION).honestStage, 'Не начато');

  const studied = evaluateDemoMastery({
    ...CLEAN_DEMO_SESSION,
    readLessonIds: [DEMO_LESSONS[0].id],
  });
  assert.equal(studied.honestStage, 'Изучено');
  assert.equal(studied.contractStatus, 'in-progress');

  const practiced = evaluateDemoMastery({
    ...CLEAN_DEMO_SESSION,
    readLessonIds: DEMO_LESSONS.map((l) => l.id),
    completedObjectiveIds: [DEMO_PRACTICE_OBJECTIVES[0].id],
  });
  assert.equal(practiced.honestStage, 'Практика');
  assert.equal(practiced.contractStatus, 'in-progress');

  const allCorrect = Object.fromEntries(
    DEMO_ASSESSMENT_QUESTIONS.map((q) => [q.id, q.correctIndex]),
  );
  const verified = evaluateDemoMastery({
    ...CLEAN_DEMO_SESSION,
    readLessonIds: DEMO_LESSONS.map((l) => l.id),
    completedObjectiveIds: DEMO_PRACTICE_OBJECTIVES.map((o) => o.id),
    assessmentAnswers: allCorrect,
    assessmentSubmitted: true,
  });
  assert.equal(verified.honestStage, 'Подтверждено');
  assert.equal(verified.contractStatus, 'completed');
});
