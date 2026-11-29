import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import { CODE_LAB_PROTOTYPE_REF, createCodeLabPrototypeRegistry, getCodeLabPrototypeFixture } from '../src/laboratories/engines/code-lab/index.ts';

const registry = createCodeLabPrototypeRegistry();
const launch = {
  scenario: CODE_LAB_PROTOTYPE_REF, attemptId: 'code-fixture-one',
  clientCapabilities: registry.list()[0].scenario.needs,
  navigation: { spec: { firstLesson: 'lesson-one', defaultNode: 'learning',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['learning']), roleIds: new Set() } },
};
const select = ruleId => ({ type: 'select-rule', ruleId });

test('Code Lab has three actual data/output pairs and no execution or published catalog attachment', () => {
  const [{ scenario, adapter }] = registry.list();
  assert.equal(scenario.kind, 'code-lab');
  assert.equal(adapter.execution, 'simulation');
  assert.deepEqual(scenario.topology.nodes, []);
  assert.deepEqual(scenario.needs, ['typed-actions', 'check-goals', 'snapshot']);
  const fixture = getCodeLabPrototypeFixture();
  assert.deepEqual(fixture.examples.map(({input,output})=>[input,output]),[
    [['net','sw'],[3,2]], [[' router ',' L2'],[6,2]], [['','a b','   '],[0,3,0]],
  ]);
  assert.deepEqual(fixture.rules.map(r=>r.id), ['raw-length','trimmed-length','ignore-spaces']);
  const session = registry.open({...launch,clientCapabilities:[...launch.clientCapabilities,'console','code-observation']});
  assert.equal(session.capabilities.includes('console'), false);
  assert.equal(session.capabilities.includes('code-observation'), false);
  assert.deepEqual(session.snapshot().state, {selectedRule:null});
  assert.equal(session.check().credit, 'none');
  assert.deepEqual(EMPTY_CATALOG.practices, []);
});

test('Code Lab observation order is immaterial and current rule alone must explain all cases', () => {
  const a = registry.open(launch);
  const b = registry.open({...launch,attemptId:'code-fixture-two'});
  const backwards = getCodeLabPrototypeFixture();
  backwards.examples.reverse();
  backwards.examples[0].output[0]=12345;
  assert.deepEqual(getCodeLabPrototypeFixture().examples.map(x=>x.id),
    ['regular','outer-spaces','inner-or-empty']);
  assert.deepEqual(getCodeLabPrototypeFixture().examples[2].output,[0,3,0]);
  for(const id of ['raw-length','ignore-spaces']) {
    assert.deepEqual(a.dispatch(select(id)).state,{selectedRule:id});
    assert.equal(a.check().passed,false);
  }
  a.dispatch(select('trimmed-length'));
  b.dispatch(select('trimmed-length'));
  assert.equal(a.check().passed, true);
  assert.deepEqual(a.snapshot().state,b.snapshot().state);
  assert.deepEqual(a.check().goalIds,['rule-matches-examples']);
  assert.equal('completedObjectiveIds' in a.check(),false);
  a.dispatch(select('ignore-spaces'));
  assert.equal(a.check().passed,false);
  assert.equal(b.check().passed,true);
});

test('Code Lab rejects input payloads and non-data selectors without changing state', () => {
  const session=registry.open(launch), before=session.snapshot();
  const accessor={type:'select-rule',get ruleId(){throw Error('accessed non-data selector');}};
  for(const input of [1, 'trimmed-length', ['trimmed-length'], accessor, {type:'run',ruleId:'raw-length'},
    select('other-rule'), select(null), {...select('raw-length'),code:'placeholder'},
    {...select('raw-length'),command:'placeholder'}, {...select('raw-length'),url:'placeholder'}]) {
    assert.throws(()=>session.dispatch(input),/Unsupported lab action/);
    assert.deepEqual(session.snapshot(),before);
  }
});

test('Code Lab restores only exact compatible snapshots, resets and closes normally', () => {
  const session=registry.open(launch);
  const saved=session.dispatch(select('trimmed-length'));
  assert.equal(registry.open({...launch,snapshot:saved}).check().passed,true);
  assert.throws(()=>registry.open({...launch,attemptId:'code-foreign',snapshot:saved}),/Incompatible lab snapshot/);
  for(const k of ['scenarioRef','adapterRef','topologyRef']) {
    assert.throws(()=>registry.open({...launch,snapshot:{...saved,[k]:{...saved[k],revision:2}}}),/Incompatible lab snapshot/);
  }
  for(const state of [{selectedRule:'bogus'}, {selectedRule:null,observedOutput:[]}]) {
    assert.throws(()=>registry.open({...launch,snapshot:{...saved,state}}),/Invalid lab snapshot state/);
  }
  const reset=session.reset();
  assert.equal(reset.resetIndex,1);
  assert.deepEqual(reset.state,{selectedRule:null});
  assert.equal(session.check().passed,false);
  session.close();
  assert.throws(()=>session.dispatch(select('trimmed-length')),/closed/);
});
