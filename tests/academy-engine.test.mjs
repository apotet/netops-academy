import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_FINAL_POLICY, EMPTY_MODULE_SESSION, createModuleEngine } from '../src/engine/module.ts';
import { createModuleSessionStore, progressKey } from '../src/engine/storage.ts';
import {
  DEMO_ASSESSMENT_QUESTIONS, DEMO_ENGINE, DEMO_LESSONS, DEMO_PRACTICE_OBJECTIVES,
  DEMO_SESSION_STORAGE_KEY, createDemoSessionStore, demoOptionId, fromDemoEngineSession,
} from '../src/demo/ipDemoModule.ts';
import { navigateAcademy, readAcademyRoute, returnAcademy, writeAcademyRoute } from '../src/engine/navigation.ts';

function storage() {
  const data = new Map();
  let readable = true, writable = true;
  return {
    data,
    setRead(value) { readable = value; },
    setWrite(value) { writable = value; },
    getItem(key) {
      if (!readable) throw Error('read failure');
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      if (!writable) throw Error('quota');
      data.set(key, value);
    },
  };
}

const ref = (id, revision = 1) => ({ id, revision });
function fixture({ count = 20, passing = 16, lessonRev = 1, practiceRev = 1, assessmentRev = 1, courseRev = 1 } = {}) {
  const bank = {
    key: 'test-bank',
    items: Array.from({ length: count }, (_, index) => ({
      id: `q-${index + 1}`, optionIds: ['a', 'b'], correctOptionId: 'a',
    })),
  };
  const practice = { ...ref('p', practiceRev), runner: 'simulator', scenarioKey: 'scenario', objectives: ['goal'] };
  const assessment = {
    ...ref('assessment', assessmentRev), bankKey: bank.key,
    questionIds: bank.items.map(q => q.id), passingCorrect: passing,
  };
  const module = {
    ...ref('module'), title: 'fixture', prerequisiteModuleIds: [],
    lessons: [
      { ...ref('lesson-a', lessonRev), contentKey: 'fixture-a' },
      { ...ref('lesson-b'), contentKey: 'fixture-b' },
    ],
    practice: ref(practice.id, practiceRev), assessment: ref(assessment.id, assessmentRev),
  };
  const course = { ...ref('course', courseRev), directionId: 'test', title: 'fixture', modules: [module] };
  const catalog = { schemaVersion: 1, courses: [course], practices: [practice], assessments: [assessment] };
  return { bank, module, course, catalog };
}
const engine = options => {
  const { bank, course, module, catalog } = fixture(options);
  return createModuleEngine(catalog, course, module, { kind: 'course-final', bank });
};

function answerAll(e, correct) {
  return [...e.questions.keys()].reduce((s, id, i) =>
    e.reduce(s, { type: 'answer', id, optionId: i < correct ? 'a' : 'b' }), EMPTY_MODULE_SESSION);
}

test('future final assessment is 20 questions, 16 correct, no timer; demo retains its five', () => {
  assert.deepEqual(COURSE_FINAL_POLICY, { questionCount: 20, passingCorrect: 16, timeLimit: null });
  assert.throws(() => engine({ count: 5, passing: 4 }), /assessment bank or completion policy/);
  assert.throws(() => engine({ passing: 15 }), /assessment bank or completion policy/);
  const missing = fixture();
  const { assessment: ignored, ...moduleWithoutFinal } = missing.module;
  const course = { ...missing.course, modules: [moduleWithoutFinal] };
  const catalog = { ...missing.catalog, courses: [course], assessments: [] };
  assert.throws(() => createModuleEngine(catalog, course, moduleWithoutFinal, { kind: 'course-final' }),
    /requires a registered assessment/);
  assert.equal(createModuleEngine(catalog, course, moduleWithoutFinal, { kind: 'module' }).assessment, undefined);
  assert.equal(DEMO_ENGINE.questions.size, 5);
  assert.equal(DEMO_ENGINE.assessment.passingCorrect, 4);
  const e = engine();
  const incomplete = e.reduce(EMPTY_MODULE_SESSION, { type: 'answer', id: 'q-1', optionId: 'a' });
  assert.equal(e.reduce(incomplete, { type: 'submit' }), incomplete);
  assert.equal(e.reduce(incomplete, { type: 'answer', id: 'q-2', optionId: 'wrong' }), incomplete);
  assert.equal(e.reduce(incomplete, { type: 'answer', id: 'unknown', optionId: 'a' }), incomplete);
  const pass = e.reduce(answerAll(e, 16), { type: 'submit' });
  const fail = e.reduce(answerAll(e, 15), { type: 'submit' });
  assert.equal(e.evaluate(pass).assessmentPassed, true);
  assert.equal(e.evaluate(fail).assessmentPassed, false);
  assert.equal(e.reduce(pass, { type: 'answer', id: 'q-20', optionId: 'a' }), pass);
  assert.equal(e.reduce(pass, { type: 'apply-demo-preset', session: EMPTY_MODULE_SESSION }), pass);
});

test('versioned persistence preserves completed practice and assessment drafts through refresh', () => {
  const store = storage();
  const e = engine();
  const a = createModuleSessionStore(store, e);
  assert.deepEqual(a.load(), { available: true, session: EMPTY_MODULE_SESSION });
  assert.equal(a.dispatch({ type: 'toggle-lesson', id: 'lesson-a' }).saved, true);
  const other = createModuleSessionStore(store, e);
  assert.equal(other.dispatch({ type: 'complete-objective', id: 'goal' }).saved, true);
  a.dispatch({ type: 'answer', id: 'q-1', optionId: 'a' });
  const refresh = createModuleSessionStore(store, e).load();
  assert.deepEqual(refresh.session.readLessonIds, ['lesson-a']);
  assert.deepEqual(refresh.session.completedObjectiveIds, ['goal']);
  assert.deepEqual(refresh.session.assessmentAnswers, { 'q-1': 'a' });
  assert.equal(refresh.session.assessmentSubmitted, false);
  a.dispatch({ type: 'reset-assessment' });
  const reset = a.load().session;
  assert.deepEqual(reset.assessmentAnswers, {});
  assert.deepEqual(reset.readLessonIds, ['lesson-a']);
  assert.deepEqual(reset.completedObjectiveIds, ['goal']);
});

test('failed read or write never clobbers the stored session or reports successful progress', () => {
  const memory = storage();
  const e = engine();
  const s = createModuleSessionStore(memory, e);
  s.dispatch({ type: 'toggle-lesson', id: 'lesson-a' });
  const before = memory.data.get(progressKey(e));
  memory.setWrite(false);
  const quota = s.dispatch({ type: 'toggle-lesson', id: 'lesson-b' });
  assert.equal(quota.saved, false);
  assert.equal(quota.reason, 'write-failed');
  assert.deepEqual(quota.session.readLessonIds, ['lesson-a']);
  assert.equal(memory.data.get(progressKey(e)), before);
  memory.setWrite(true);
  memory.setRead(false);
  assert.deepEqual(s.dispatch({ type: 'reset-all' }), { saved: false, reason: 'unreadable' });
  assert.equal(memory.data.get(progressKey(e)), before);

  memory.setRead(true);
  memory.data.set(progressKey(e), '{incomplete');
  assert.deepEqual(s.load(), { available: false, reason: 'unreadable' });
  assert.deepEqual(s.dispatch({ type: 'toggle-lesson', id: 'lesson-b' }), { saved: false, reason: 'unreadable' });
  assert.equal(memory.data.get(progressKey(e)), '{incomplete');
});

test('upgrade carries only identical activity revisions, preserves independent rollback records', () => {
  const memory = storage();
  const old = engine();
  const oldStore = createModuleSessionStore(memory, old);
  for (const id of ['lesson-a', 'lesson-b']) oldStore.dispatch({ type: 'toggle-lesson', id });
  oldStore.dispatch({ type: 'complete-objective', id: 'goal' });
  oldStore.dispatch({ type: 'answer', id: 'q-1', optionId: 'a' });
  const oldRecord = memory.data.get(oldStore.key);

  // Even without a module/course revision bump, a changed lesson revision isolates the record.
  const next = engine({ lessonRev: 2, assessmentRev: 2 });
  const nextStore = createModuleSessionStore(memory, next, { predecessor: { engine: old } });
  assert.notEqual(nextStore.key, oldStore.key);
  assert.deepEqual(nextStore.load().session, {
    ...EMPTY_MODULE_SESSION, readLessonIds: ['lesson-b'], completedObjectiveIds: ['goal'],
  });
  assert.equal(memory.data.has(nextStore.key), false, 'opening an upgrade alone never writes');
  nextStore.dispatch({ type: 'toggle-lesson', id: 'lesson-a' });
  assert.equal(memory.data.get(oldStore.key), oldRecord);
  const rollback = createModuleSessionStore(memory, old).load().session;
  assert.deepEqual(rollback.assessmentAnswers, { 'q-1': 'a' });
  assert.deepEqual(rollback.readLessonIds, ['lesson-a', 'lesson-b']);
  assert.deepEqual(nextStore.load().session.readLessonIds, ['lesson-b', 'lesson-a']);
});

test('unchanged demo uses exactly the already deployed storage key and wire format in both directions', () => {
  const memory = storage();
  const first = DEMO_LESSONS[0].id, second = DEMO_LESSONS[1].id;
  const practice = DEMO_PRACTICE_OBJECTIVES[0].id;
  const { id: q1, correctIndex: index } = DEMO_ASSESSMENT_QUESTIONS[0];
  const legacy = {
    readLessonIds: [first],
    completedObjectiveIds: [practice],
    assessmentAnswers: { [q1]: index },
    assessmentSubmitted: false, isSimulatedPreset: false,
  };
  const initial = JSON.stringify(legacy);
  memory.setItem(DEMO_SESSION_STORAGE_KEY, initial);
  const next = createDemoSessionStore(memory);
  assert.deepEqual(fromDemoEngineSession(next.load().session), legacy);
  assert.equal(memory.getItem(DEMO_SESSION_STORAGE_KEY), initial);
  next.dispatch({ type: 'toggle-lesson', id: second });
  const rollback = JSON.parse(memory.getItem(DEMO_SESSION_STORAGE_KEY));
  assert.deepEqual(rollback, { ...legacy, readLessonIds: [first, second] });
  assert.equal(rollback.assessmentAnswers[q1], index);
  // The exact predecessor can save with its original plain schema; the new build sees that edit.
  memory.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify({ ...rollback, assessmentAnswers: {} }));
  assert.deepEqual(next.load().session.assessmentAnswers, {});
  assert.equal(memory.data.size, 1);
  assert.equal(demoOptionId(q1, -1), undefined);
  assert.equal(demoOptionId('unknown', 0), undefined);
});

const navigation = {
  firstLesson: 'l-one', defaultNode: 'ip', lessonIds: new Set(['l-one', 'l-two']),
  nodeIds: new Set(['ip', 'vlan']), roleIds: new Set(['network']),
};

function parsed(url) { const u = new URL(url, 'https://example.test'); return readAcademyRoute(u.hash, u.search, navigation); }
test('direct links preserve existing rollback-compatible fragments and safe lesson/map context', () => {
  const origin = parsed('/netops-academy/?keep=ok&node=vlan&role=network#map');
  const lesson = navigateAcademy(origin, 'textbook', navigation, { rememberOrigin: true, lessonId: 'l-two' });
  const practice = navigateAcademy(lesson, 'practice', navigation, { rememberOrigin: true });
  const url = writeAcademyRoute(new URL('https://example.test/netops-academy/?keep=ok#map'), practice, navigation);
  assert.ok(url.includes('keep=ok') && url.includes('lesson=l-two'));
  assert.equal(new URL(url, 'https://example.test').hash, '#practice');
  const refreshed = parsed(url);
  assert.deepEqual(refreshed, practice);
  const backToLesson = returnAcademy(refreshed, navigation);
  assert.deepEqual(backToLesson, lesson);
  assert.deepEqual(returnAcademy(backToLesson, navigation), origin);
  assert.equal(parsed('/netops-academy/#overview').surface, 'overview');
  assert.equal(returnAcademy(parsed('/netops-academy/#practice'), navigation).surface, 'textbook');
});

test('unregistered and external-looking deep links safely fall back, never redirect outside Academy', () => {
  const route = parsed('/netops-academy/?lesson=javascript%3Aalert(1)&node=bad&role=bad&from=https%3A%2F%2Fexample.org&from=map.l-one.ip.&from=map.unknown.ip.#textbook');
  assert.deepEqual(route, { surface: 'textbook', lessonId: 'l-one', nodeId: 'ip', roleId: null,
    origins: [{ surface: 'map', lessonId: 'l-one', nodeId: 'ip', roleId: null }] });
  assert.equal(parsed('/netops-academy/?from=map.l-one.ip.#//example.org').surface, 'overview');
  const url = writeAcademyRoute(new URL('https://example.test/netops-academy/'), returnAcademy(route, navigation), navigation);
  assert.equal(url, '/netops-academy/#map');
});
