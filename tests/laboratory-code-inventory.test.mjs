import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAcademyPrototypeLabRegistry, CODE_LAB_INVENTORY_REF, getCodeInventoryFixture } from '../src/laboratories/engines/index.ts';

const registry = createAcademyPrototypeLabRegistry();
const { scenario } = registry.list().find(f => f.scenario.id === CODE_LAB_INVENTORY_REF.id);
const launch = {
  scenario: CODE_LAB_INVENTORY_REF, expectedTopology: scenario.topology, attemptId: 'inventory-one',
  clientCapabilities: scenario.needs, navigation: { spec: { firstLesson: 'lesson-one', defaultNode: 'learning',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['learning']), roleIds: new Set() } },
};
const select = ruleId => ({type:'select-inventory-rule',ruleId});

test('only strict Boolean true includes exactly the expected interface from a typed inventory', () => {
  const s=registry.open(launch).session;
  const peer=registry.open({...launch,attemptId:'inventory-peer'}).session;
  const fixture=getCodeInventoryFixture();
  assert.deepEqual(fixture.examples.map(row=>[row.enabled,row.expected]),[[true,'uplink'],[false,null],['false',null],[null,null]]);
  fixture.examples.reverse();
  assert.equal(getCodeInventoryFixture().examples[0].id,'wan');
  for(const rule of ['non-empty','not-false']) {
    s.dispatch(select(rule)); assert.equal(s.check().passed,false);
  }
  s.dispatch(select('strict-boolean'));assert.equal(s.check().passed,true);
  assert.equal(s.check().credit,'none');
  assert.equal(peer.snapshot().state.selectedRule,null);
  assert.equal(s.reset().state.selectedRule,null);
  assert.equal(s.check().passed,false);
});

test('inventory rejects unknown revisions and non-declarative inputs without any state change', () => {
  const s=registry.open(launch).session;
  const before=s.snapshot();
  for(const action of ['strict-boolean',select('arbitrary'),{...select('strict-boolean'),rows:[]},
      {type:'run',ruleId:'strict-boolean'},{type:'select-inventory-rule',get ruleId(){throw Error('accessed getter');}}]) {
    assert.throws(()=>s.dispatch(action),/Unsupported lab action/);
    assert.deepEqual(s.snapshot(),before);
  }
  assert.throws(()=>registry.open({...launch,scenario:{...CODE_LAB_INVENTORY_REF,revision:2}}),/Unknown prototype scenario version/);
  assert.throws(()=>registry.open({...launch,expectedTopology:{...scenario.topology,revision:2}}),/topology revision conflict/);
});
