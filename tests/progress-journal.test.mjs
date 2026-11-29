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

test('distinct import candidates survive the old pause-before-append race; newest empty seed also wins', () => {
  for (const newestEmpty of [false, true]) {
    const { s, make } = scenario();
    const a = engine(1), b = engine(2);
    createModuleSessionStore(s,a).dispatch({ type:'toggle-lesson', id:'alpha' });
    createModuleSessionStore(s,b).dispatch(newestEmpty ? { type:'reset-assessment' } : { type:'toggle-lesson', id:'beta' });
    const oldBytes = [...s.bytes];
    const newer = make(3,1,{ legacy:[{ engine:a },{ engine:b }] });
    let beforeOldAppend;
    const pauseBeforeAppend = {
      get length() { return s.length; },
      key: i => s.key(i),
      getItem: k => s.getItem(k),
      setItem(k,v) {
        assert.ok(k.startsWith(newer.scope+'b:'));
        assert.equal(s.getItem(k),null);
        beforeOldAppend = newer.migrate();
        s.setItem(k,v);
      },
    };
    const older = createProgressJournal(pauseBeforeAppend, b, { legacy:[{ engine:a }], nextId:()=> 'older' });
    const result = older.migrate();
    const expect = newestEmpty ? [] : ['beta'];
    assert.equal(beforeOldAppend.effect,'recorded');
    assert.equal(result.effect,'recorded', 'the older candidate is durable, not selected');
    assert.deepEqual(result.session.readLessonIds,expect);
    assert.deepEqual(ids(make(3)),expect, 'F5 without the historical registry still sees the winner');
    assert.equal(s.getItem(newer.scope+'baseline'),null);
    assert.equal([...s.bytes.keys()].filter(k=>k.startsWith(newer.scope+'b:')).length,2);
    for (const [k,v] of oldBytes) assert.equal(s.getItem(k),v);
    assert.equal(newer.migrate().effect,'no-op');
    assert.equal(newer.dispatch({type:'reset-all'}).effect,'recorded');
    assert.deepEqual(ids(make(1)),[]);
  }
});

test('dispatch receipt is freshly replayed after concurrent clear and concurrent absolute edits', () => {
  for (const { left, right, expected, expectedOrder } of [
    { left:{type:'toggle-lesson',id:'alpha'},right:{type:'reset-all'},expected:s=>s.readLessonIds,expectedOrder:[] },
    { left:{type:'answer',id:'question-1',optionId:'a'},right:{type:'answer',id:'question-1',optionId:'b'},
      expected:s=>s.assessmentAnswers,expectedOrder:{'question-1':'b'} },
    { left:{type:'toggle-lesson',id:'alpha'},right:{type:'toggle-lesson',id:'alpha'},
      expected:s=>s.readLessonIds,expectedOrder:['alpha'] },
  ]) {
    const { s, make } = scenario();
    const fast = make(1,1,{nextId:()=> 'zulu'});
    const slow = make(3,1,{nextId:()=>{
      assert.equal(fast.dispatch(right).effect,'recorded');
      return 'alpha';
    }});
    const result = slow.dispatch(left);
    assert.equal(result.effect,'recorded');
    assert.deepEqual(expected(result.session),expectedOrder);
    assert.deepEqual(result.session,read(make(3)));
    assert.deepEqual(slow.history().events.map(e=>[e.id,e.ordinal]),[['alpha',1],['zulu',1]]);
    assert.equal(s.length,2);
  }
});

test('old bare baseline stays readable and byte-identical; unsupported records fail closed with diagnostics', () => {
  const { s, make } = scenario();
  const old = engine(2);
  createModuleSessionStore(s,old).dispatch({type:'toggle-lesson',id:'beta'});
  const base = make(3,1,{legacy:[{engine:old}]});
  const key = base.scope+'baseline';
  const preserved = '{"schema":1,"evidence":[{"kind":"lesson","ref":{"id":"alpha","revision":1},"done":true}]}';
  s.setItem(key,preserved);
  assert.equal(base.migrate().effect,'no-op');
  assert.deepEqual(ids(base),['alpha']);
  assert.equal(s.getItem(key),preserved);
  for (const [brokenKey, broken, issue] of [
    [key, '{"schema":2,"opaque":"preserve"}','baseline'],
    [base.scope+'b:opaque', '{"schema":2,"opaque":"preserve"}','baseline'],
    [base.scope+'e:future', '{"schema":1,"id":"future","ordinal":1,"action":{"kind":"future"}}','journal'],
    [base.scope+'future-record', '{"schema":1,"payload":"opaque"}','journal'],
  ]) {
    s.setItem(brokenKey,broken);
    const bytes = [...s.bytes];
    assert.deepEqual(base.load(),{available:false,reason:'unreadable'});
    assert.deepEqual(base.diagnose(),{available:false, issue, key:brokenKey});
    assert.deepEqual(base.history(),{available:false});
    assert.deepEqual(base.migrate(),{saved:false,reason:'unreadable'});
    assert.deepEqual(base.dispatch({type:'reset-all'}),{saved:false,reason:'unreadable'});
    assert.deepEqual([...s.bytes],bytes);
    // Remove only this test's own fixture, never done by journal/recovery.
    if (brokenKey===key) s.setItem(key,preserved); else s.bytes.delete(brokenKey);
  }
});

test('damaged newest legacy is named and never silently replaced, even after an earlier rank was imported', () => {
  const { s, make } = scenario();
  const old = engine(1), recent = engine(2);
  createModuleSessionStore(s, old).dispatch({type:'toggle-lesson',id:'alpha'});
  const key = progressKey(recent), broken = '{"schema":7,"opaque":"untrusted"}';
  const full = make(3,1,{legacy:[{engine:old},{engine:recent}]});
  assert.equal(make(2,1,{legacy:[{engine:old}]}).migrate().effect,'recorded');
  s.setItem(key,broken);
  const before = [...s.bytes];
  assert.deepEqual(full.diagnose(),{available:false,issue:'legacy',key});
  assert.deepEqual(full.load(),{available:false,reason:'unreadable'});
  assert.deepEqual(full.migrate(),{saved:false,reason:'unreadable'});
  assert.deepEqual(full.dispatch({type:'toggle-lesson',id:'beta'}),{saved:false,reason:'unreadable'});
  assert.deepEqual([...s.bytes],before);
});

test('same-rank distinct legacy revisions are diagnosed and kept, not silently merged', () => {
  const { s, make } = scenario();
  const a = engine(1,1), b = engine(1,2);
  createModuleSessionStore(s,a).dispatch({type:'toggle-lesson',id:'alpha'});
  createModuleSessionStore(s,b).dispatch({type:'toggle-lesson',id:'beta'});
  const left=make(3,1,{legacy:[{engine:a}]});
  assert.equal(left.migrate().effect,'recorded');
  const before=[...s.bytes];
  const right=make(3,1,{legacy:[{engine:b}]});
  assert.deepEqual(right.diagnose(),{available:false,issue:'ambiguous-baseline',key:progressKey(b)});
  assert.deepEqual(right.migrate(),{saved:false,reason:'unreadable'});
  assert.deepEqual([...s.bytes],before);
});

test('an unavailable post-write read yields no fabricated session and must not be retried blindly', () => {
  const { s, make } = scenario();
  let blocked = false;
  const port = {
    get length() { if (blocked) throw Error('denied'); return s.length; },
    key: i => s.key(i),
    getItem: k => s.getItem(k),
    setItem(k,v) { s.setItem(k,v); blocked=true; },
  };
  const journal=createProgressJournal(port,engine(3),{nextId:()=> 'visible-after-recovery'});
  assert.deepEqual(journal.dispatch({type:'toggle-lesson',id:'alpha'}),{saved:false,reason:'unreadable'});
  assert.equal(s.length,1,'the write had succeeded before read was denied');
  blocked=false;
  assert.deepEqual(ids(journal),['alpha']);
  assert.deepEqual(ids(make(1)),['alpha']);
});

test('explicit effect distinguishes read-only no-op and retained facts; missing UUID closes writes', () => {
  const { s, make } = scenario();
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');
  try {
    Object.defineProperty(globalThis,'crypto',{configurable:true,value:{}});
    const journal=createProgressJournal(s,engine(3));
    assert.equal(journal.dispatch({type:'apply-demo-preset'}).effect,'no-op');
    assert.equal(journal.migrate().effect,'no-op');
    assert.deepEqual(journal.dispatch({type:'toggle-lesson',id:'alpha'}),{
      saved:false,reason:'write-failed',session:read(journal),
    });
    assert.equal(s.length,0);
    assert.equal(make(3).dispatch({type:'complete-objective',id:'goal'}).effect,'recorded');
    assert.equal(make(3).dispatch({type:'complete-objective',id:'goal'}).effect,'no-op');
    assert.equal(s.length,1);
  } finally {
    if (descriptor) Object.defineProperty(globalThis,'crypto',descriptor);
    else delete globalThis.crypto;
  }
});

test('draft and submitted exact assessment survive module upgrades and rollback, not an incompatible bank', () => {
  const { make } = scenario();
  const a=make(1), c=make(3), incompatible=make(4,2);
  assert.equal(a.dispatch({type:'answer',id:'question-1',optionId:'a'}).effect,'recorded');
  assert.deepEqual(read(c).assessmentAnswers,{'question-1':'a'});
  assert.equal(engine(3).evaluate(read(c)).assessmentPassed,false);
  for(let i=2;i<=5;i++) c.dispatch({type:'answer',id:'question-'+i,optionId:i===5?'b':'a'});
  const submitted=c.dispatch({type:'submit'});
  assert.equal(submitted.effect,'recorded');
  assert.equal(read(a).assessmentSubmitted,true);
  assert.deepEqual(read(a).assessmentAnswers,submitted.session.assessmentAnswers);
  assert.equal(engine(1).evaluate(read(a)).correctCount,4);
  assert.equal(engine(1).evaluate(read(a)).assessmentPassed,true);
  assert.deepEqual(read(incompatible).assessmentAnswers,{});
  assert.equal(read(incompatible).assessmentSubmitted,false);
  assert.equal(incompatible.history().events.length,6);
});
