import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createModuleEngine } from '../src/engine/module.ts';
import { createModuleSessionStore, progressKey } from '../src/engine/storage.ts';
import { createProgressJournal } from '../src/engine/progress-journal.ts';

const ref = (id, revision = 1) => ({ id, revision });
function engine(revision, activityRevision = 1) {
  const lessons = ['alpha', 'beta', 'gamma'].map(id => ({ ...ref(id, activityRevision), contentKey: id }));
  const practice = { ...ref('lab', activityRevision), runner: 'simulator', scenarioKey: 'lab', objectives: ['goal'] };
  const bank = { key: 'sample', items: Array.from({length: 5}, (_, index) =>
    ({ id: 'question-' + (index + 1), optionIds: ['a', 'b'], correctOptionId: 'a' })) };
  const assessment = {
    ...ref('test', activityRevision), bankKey: bank.key, passingCorrect: 4, questionIds: bank.items.map(q => q.id),
  };
  const module = { ...ref('module', revision), title: 'Module', prerequisiteModuleIds: [], lessons, practice, assessment };
  const course = { ...ref('sample', revision), title: 'Sample', directionId: 'net', modules: [module] };
  return createModuleEngine({ schemaVersion: 1, courses: [course], practices: [practice], assessments: [assessment] },
    course, module, { kind: 'module', bank });
}
function storage() {
  const bytes = new Map();
  let fail = false;
  return {
    bytes, setFail(value) { fail = value; },
    get length() { return bytes.size; },
    key(index) { return [...bytes.keys()][index] ?? null; },
    getItem(key) { return bytes.get(key) ?? null; },
    setItem(key, value) { if (fail) throw Error('test quota'); bytes.set(key, value); },
  };
}
function scenario() {
  const s = storage();
  let counter = 0;
  const make = (revision, activity = 1, extra) => createProgressJournal(s, engine(revision, activity),
    { nextId: () => 'event-' + ++counter, ...extra });
  return { s, make };
}
const toggle = (j, id) => assert.ok(j.dispatch({ type: 'toggle-lesson', id }).saved);
const read = j => { const r = j.load(); assert.ok(r.available); return r.session; };
const ids = j => [...read(j).readLessonIds].sort();

test('A→C and A→B→C both preserve evidence independent of intermediate visits and F5', () => {
  for (const visitB of [false,true]) {
    const { s, make } = scenario();
    const a = make(1);
    toggle(a,'alpha');
    if (visitB) assert.deepEqual(ids(make(2)), ['alpha']);
    toggle(make(3),'beta');
    const before = [...s.bytes];
    for (let reload=0;reload<3;reload++) assert.deepEqual(ids(make(3)), ['alpha','beta']);
    assert.deepEqual([...s.bytes],before, 'reads never rewrite the journal');
  }
});

test('C→A→C keeps work on all compatible releases; rollback does not rewrite C records', () => {
  const { s, make } = scenario();
  toggle(make(3),'gamma');
  const pre = [...s.bytes];
  toggle(make(1),'alpha');
  assert.deepEqual(ids(make(3)),['alpha','gamma']);
  assert.deepEqual(ids(make(1)),['alpha','gamma']);
  for (const [k,v] of pre) assert.equal(s.getItem(k),v);
});

test('module resets and explicit lesson removals cannot be resurrected in either direction', () => {
  for (const resetOn of [1,3]) {
    const { make } = scenario();
    toggle(make(3),'alpha');
    assert.ok(make(resetOn).dispatch({ type: 'reset-all' }).saved);
    assert.deepEqual(ids(make(1)),[]);
    assert.deepEqual(ids(make(3)),[]);
    toggle(make(1),'beta');
    assert.deepEqual(ids(make(3)),['beta']);
    toggle(make(1),'beta');
    assert.deepEqual(ids(make(3)),[]);
    assert.equal(make(3).history().events.length, 4, 'resets are retained with prior history');
  }
});

test('incompatible revisions remain in history and are not current proof or draft answers', () => {
  const { make } = scenario();
  const a = make(1);
  toggle(a,'alpha');
  a.dispatch({ type: 'complete-objective', id:'goal' });
  for (let i=1;i<=5;i++) a.dispatch({type:'answer', id:'question-'+i, optionId:'a'});
  assert.ok(a.dispatch({type:'submit'}).saved);
  const before = make(2,2);
  assert.deepEqual(ids(before),[]);
  assert.equal(read(before).assessmentSubmitted,false);
  assert.deepEqual(read(before).assessmentAnswers,{});
  assert.deepEqual(read(before).completedObjectiveIds,[]);
  assert.equal(before.history().events.length,8);
  const c = make(2,2,{ compatibility: [
    {kind:'lesson',from:ref('alpha'),to:ref('alpha',2)},
    {kind:'practice',from:ref('lab'),to:ref('lab',2)},
  ] });
  assert.deepEqual(ids(c),['alpha']);
  assert.deepEqual(read(c).completedObjectiveIds,['goal']);
  assert.equal(read(c).assessmentSubmitted,false,'a new bank revision needs fresh evidence');
  assert.ok(c.dispatch({type:'reset-assessment'}).saved);
  assert.ok(c.dispatch({type:'reset-objectives'}).saved);
  assert.equal(read(a).assessmentSubmitted,false);
  assert.deepEqual(read(a).assessmentAnswers,{});
  assert.deepEqual(read(a).completedObjectiveIds,[]);
});

test('a legacy snapshot imports exactly once, chooses newest provided snapshot, never clears legacy bytes', () => {
  const { s, make } = scenario();
  const [a,b] = [engine(1),engine(2)];
  createModuleSessionStore(s,a).dispatch({type:'toggle-lesson',id:'alpha'});
  const old = s.getItem(progressKey(a));
  // B was skipped: A remains discoverable in the declared predecessor list.
  const c = make(3,1,{legacy:[{engine:b},{engine:a}]});
  assert.deepEqual(ids(c),['alpha']);
  assert.equal(s.length,1);
  assert.ok(c.migrate().saved);
  assert.equal(s.length,2);
  const merged = [...s.bytes];
  assert.ok(c.migrate().saved);
  assert.deepEqual([...s.bytes],merged);
  assert.deepEqual(ids(make(3)),['alpha']);
  assert.equal(s.getItem(progressKey(a)),old);
  assert.ok(c.dispatch({ type:'reset-all' }).saved);
  assert.ok(c.migrate().saved);
  assert.deepEqual(ids(make(1)),[]);
  assert.equal(s.getItem(progressKey(a)),old);
  // A newer existing blank snapshot is meaningful; don't union old read flags back into it.
  const t = storage();
  createModuleSessionStore(t,a).dispatch({type:'toggle-lesson',id:'alpha'});
  createModuleSessionStore(t,b).dispatch({type:'reset-assessment'});
  assert.deepEqual(ids(createProgressJournal(t,engine(3),{legacy:[{engine:b},{engine:a}]})),[]);
});

test('opaque records, invalid schemas, colliding event IDs and write failures never overwrite bytes', () => {
  const { s, make } = scenario();
  const c = make(3);
  toggle(c,'gamma');
  s.setItem(c.scope+'e:unknown',JSON.stringify({schema:2,payload:'unknown'}));
  const before = [...s.bytes];
  assert.equal(c.load().available,false);
  assert.equal(c.dispatch({type:'reset-all'}).saved,false);
  assert.deepEqual([...s.bytes],before);
  s.bytes.delete(c.scope+'e:unknown');
  s.setFail(true);
  assert.deepEqual(c.dispatch({type:'toggle-lesson',id:'alpha'}).session.readLessonIds,['gamma']);
  s.setFail(false);
  const dup = createProgressJournal(s,engine(3),{nextId:()=> 'event-1'});
  assert.equal(dup.dispatch({type:'reset-all'}).saved,false);
  assert.deepEqual(ids(make(1)),['gamma']);
});

test('when writes have equal ordinals, reset wins without deleting either event; later work survives', () => {
  const { s, make } = scenario();
  const c = make(3);
  s.setItem(c.scope+'e:clear',JSON.stringify({schema:1,id:'clear',ordinal:1,action:{kind:'clear-module'}}));
  s.setItem(c.scope+'e:late',JSON.stringify({schema:1,id:'late',ordinal:1,action:{kind:'lesson',ref:ref('alpha'),done:true}}));
  assert.deepEqual(ids(c),[]);
  assert.equal(c.history().events.length,2);
  toggle(make(1),'beta');
  assert.deepEqual(ids(make(3)),['beta']);
});
