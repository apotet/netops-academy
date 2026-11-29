import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createStudioJournal } from '../src/engine/studio-journal.ts';
import { STUDIO_V2_BANK } from '../src/engine/studio-legacy-bank.ts';
import { DEMO_ASSESSMENT_QUESTIONS, DEMO_SESSION_STORAGE_KEY, PRESET_DEMO_SESSION } from '../src/demo/ipDemoModule.ts';

const wire = DEMO_SESSION_STORAGE_KEY;
const v2 = { ...PRESET_DEMO_SESSION, isSimulatedPreset: false, assessmentAnswers: { 'demo-q1': 0 } };
const setup = raw => {
  const data = new Map(raw === undefined ? [] : [[wire,raw]]);
  let counter = 0, denied = false;
  const journal = createStudioJournal({
    get length() { return data.size; },
    getItem: key => data.get(key) ?? null,
    key: i => [...data.keys()][i] ?? null,
    setItem(key,value) {
      assert.notEqual(key,wire,'legacy must not be written as a side effect');
      if (denied) throw new Error('no write');
      data.set(key,value);
    },
  },{nextId: () => 'event-' + ++counter});
  return {data,journal,deny: () => {denied = true;}};
};
const bytes = item => JSON.stringify(item, null, 3)+'\r\n ';
const exactBank = DEMO_ASSESSMENT_QUESTIONS.map(({id,prompt,options,correctIndex})=>({id,prompt,options,correctIndex}));

test('historical numeric positions are pinned exactly; a false preset flag cannot convey old achievements', () => {
  assert.deepEqual(STUDIO_V2_BANK,exactBank);
  const raw = bytes(v2), {data,journal}=setup(raw);
  const first=journal.load();
  assert.equal(first.available,true);
  assert.deepEqual(first.session.readLessonIds,[]);
  assert.deepEqual(first.session.completedObjectiveIds,[]);
  assert.equal(first.session.assessmentSubmitted,false);
  assert.deepEqual(first.session.assessmentAnswers,{'demo-q1':'choice-1'});
  assert.deepEqual([...data],[[wire,raw]],'opening is read-only');
  const real=journal.dispatch({type:'toggle-lesson',id:'demo-net05-l4'});
  assert.equal(real.saved,true);
  assert.deepEqual(real.session.readLessonIds,['demo-net05-l4']);
  assert.equal(data.get(wire),raw);
  assert.equal([...data.keys()].filter(k=>k.includes(':b:')).length,1);
  const salt=journal.dispatch({type:'reset-all'});
  assert.deepEqual(salt.session.assessmentAnswers,{});
  assert.deepEqual(journal.load().session.readLessonIds,[]);
  assert.equal(data.get(wire),raw);
});

test('explicitly submitted legacy attempts and preset never become a journal draft or mastery', () => {
  const full=Object.fromEntries(exactBank.map(q=>[q.id,q.correctIndex]));
  for(const shape of [{...v2,assessmentAnswers:full,assessmentSubmitted:true},{...v2,isSimulatedPreset:true}]) {
    const {journal,data}=setup(bytes(shape));
    assert.deepEqual(journal.load().session.assessmentAnswers,{});
    const loaded=journal.dispatch({type:'submit'});
    assert.equal(loaded.effect,'no-op');
    assert.equal(loaded.session.assessmentSubmitted,false);
    assert.equal(data.size,1);
  }
});

test('unknown legacy shape and unsupported answer index close progress without losing export bytes',async () => {
  for (const input of [{...v2,futureReset:true},{...v2,assessmentAnswers:{'demo-q1':99}},{...v2,assessmentAnswers:{'unknown-q':0}}]) {
    const raw=bytes(input), {journal,data}=setup(raw);
    assert.deepEqual(journal.load(),{available:false,reason:'unreadable'});
    assert.deepEqual(journal.dispatch({type:'reset-all'}),{saved:false,reason:'unreadable'});
    const copy=await journal.exportRecovery();
    assert.equal(copy.ok,true);
    assert.deepEqual(copy.archive.rows,[[wire,raw]]);
    assert.deepEqual(copy.archive.diagnosis,{available:false,issue:'legacy',key:wire});
    assert.equal(copy.sha256,createHash('sha256').update(JSON.stringify(copy.archive)).digest('hex'));
    assert.deepEqual([...data],[[wire,raw]]);
  }
});

test('enabling preview by mistake in the engine, write denial or unknown future reset cannot mint credit', () => {
  const raw=bytes(v2),{journal,data,deny}=setup(raw);
  assert.equal(journal.dispatch({type:'apply-demo-preset',session:{}}).effect,'no-op');
  deny();
  assert.equal(journal.dispatch({type:'complete-objective',id:'obj-subnet-split'}).reason,'write-failed');
  assert.deepEqual([...data],[[wire,raw]]);
  const future=journal.scope+'e:future-reset', sentinel=' {"schema":2,"action":{"kind":"clear-future"}} ';
  data.set(future,sentinel);
  assert.deepEqual(journal.load(),{available:false,reason:'unreadable'});
  assert.deepEqual(journal.dispatch({type:'toggle-lesson',id:'demo-net05-l2'}),{saved:false,reason:'unreadable'});
  assert.deepEqual([...data],[[wire,raw],[future,sentinel]]);
});
