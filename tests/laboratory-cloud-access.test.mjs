import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG, EMPTY_PROGRESS } from '../src/contracts/index.ts';
import {
  CLOUD_LAB_ACCESS_FLOWS, CLOUD_LAB_ACCESS_REF, createCloudLabAccessRegistry, createCloudLabPrototypeRegistry,
} from '../src/laboratories/engines/cloud-lab/index.ts';

const registry = createCloudLabAccessRegistry();
const [{ scenario, adapter }] = registry.list();
const launch = {
  scenario: CLOUD_LAB_ACCESS_REF, attemptId: 'cloud-access-primary', clientCapabilities: scenario.needs,
  navigation: { spec: { firstLesson: 'lesson-one', defaultNode: 'learning',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['learning']), roleIds: new Set() } },
};
const change = (flowId, decision, expectedAccessRevision = 0, expectedResetIndex = 0) => ({
  type: 'set-flow-access', flowId, decision, expectedAccessRevision, expectedResetIndex,
});
const web = 'web-to-service', extra = 'operations-to-web', reverse = 'service-to-web', ops = 'web-to-operations';

test('second Cloud scenario models least privilege and direction, independently of placement', () => {
  const placement = createCloudLabPrototypeRegistry().list();
  assert.equal(placement.length,1);
  assert.equal(placement[0].scenario.id,'cloud-lab-placement-prototype');
  assert.equal(scenario.id,'cloud-lab-segment-access-prototype');
  assert.equal(adapter.execution,'simulation');
  assert.ok(adapter.capabilities.includes('cloud-model'));
  assert.ok(!adapter.capabilities.includes('console'));
  assert.ok(!adapter.capabilities.includes('build-topology'));
  const segments = new Set(scenario.topology.nodes.map(node => node.id));
  assert.deepEqual(scenario.topology.links, []);
  for (const { sourceSegmentId, destinationSegmentId } of CLOUD_LAB_ACCESS_FLOWS) {
    assert.ok(segments.has(sourceSegmentId) && segments.has(destinationSegmentId));
    assert.notEqual(sourceSegmentId, destinationSegmentId);
  }
  const s=registry.open(launch);
  assert.deepEqual(s.snapshot().state,{accessRevision:0,flows:{[web]:'deny',[extra]:'allow',[reverse]:'deny',[ops]:'deny'}});
  assert.deepEqual(s.check().goalIds,[]);
  s.dispatch(change(web,'allow'));
  assert.deepEqual(s.check().goalIds,['web-can-initiate-service']);
  assert.equal(s.snapshot().state.flows[reverse],'deny');
  s.dispatch(change(extra,'deny',1));
  assert.deepEqual(s.check().goalIds,['web-can-initiate-service','unrequested-flows-denied']);
  assert.equal(s.check().passed,true);
  s.dispatch(change(ops,'allow',2));
  assert.equal(s.check().passed,false);
  s.dispatch(change(ops,'deny',3));
  assert.equal(s.check().passed,true);
  assert.deepEqual(s.snapshot().topologyRef,{ id:scenario.topology.id, revision:1 });
  assert.deepEqual(registry.list()[0].scenario.topology,scenario.topology);
});

test('a valid matching no-op does not increment; bad actions and stale revisions are nonmutating', () => {
  const s=registry.open(launch);
  const initial=s.snapshot();
  assert.deepEqual(s.dispatch(change(extra,'allow')),initial);
  const next=s.dispatch(change(web,'allow'));
  assert.equal(next.state.accessRevision,1);
  for (const bad of [
    change('foreign-flow','allow',1),
    change(web,'permit',1),
    change(web,'allow',-0),
    change(web,'allow',1,NaN),
    { ...change(web,'allow',1), provider:'fictional' },
    { ...change(web,'allow',1), destinationSegmentId:'foreign' },
    { ...change(web,'allow',1), get flowId() { throw Error('read accessor'); } },
  ]) {
    assert.throws(()=>s.dispatch(bad),/Unsupported lab action/);
    assert.deepEqual(s.snapshot(),next);
  }
  assert.throws(()=>s.dispatch(change(web,'allow')),/Stale cloud access revision/);
  const reset=s.reset();
  assert.equal(reset.resetIndex,1);
  assert.deepEqual(reset.state,initial.state);
  assert.throws(()=>s.dispatch(change(web,'allow')),/Stale cloud access reset index/);
  assert.equal(s.dispatch(change(web,'allow',0,1)).state.accessRevision,1);
  s.close();
  assert.throws(()=>s.dispatch(change(web,'deny',1,1)),/closed/);
});

test('only exact snapshot identity and reachable local revision shape restore; peers and placement stay unchanged', () => {
  const a=registry.open(launch);
  const peer=registry.open({...launch,attemptId:'cloud-access-peer'});
  const placement=createCloudLabPrototypeRegistry();
  const [placementMeta]=placement.list();
  const originalPlacement=placement.open({...launch,scenario:placementMeta.scenario,attemptId:'placement-peer'});
  const placementBefore=originalPlacement.snapshot(),peerBefore=peer.snapshot();
  a.dispatch(change(extra,'deny'));
  const saved=a.dispatch(change(web,'allow',1));
  const restored=registry.open({...launch,snapshot:saved});
  assert.deepEqual(restored.snapshot(),saved);
  assert.equal(restored.check().passed,true);
  assert.equal(restored.check().credit,'none');
  assert.equal('completedObjectiveIds' in restored.check(),false);
  assert.deepEqual(EMPTY_CATALOG.practices,[]);
  assert.deepEqual(EMPTY_PROGRESS.modules,[]);
  assert.deepEqual(peer.snapshot(),peerBefore);
  assert.deepEqual(originalPlacement.snapshot(),placementBefore);
  assert.throws(()=>registry.open({...launch,scenario:{...CLOUD_LAB_ACCESS_REF,revision:2}}),/Unknown lab scenario version/);
  assert.throws(()=>registry.open({...launch,attemptId:'cloud-access-peer',snapshot:saved}),/Incompatible lab snapshot/);
  assert.throws(()=>placement.open({...launch,scenario:placementMeta.scenario,snapshot:saved}),/Incompatible lab snapshot/);
  for (const field of ['scenarioRef','adapterRef','topologyRef']) {
    assert.throws(()=>registry.open({...launch,snapshot:{...saved,[field]:{...saved[field],revision:2}}}),/Incompatible lab snapshot/);
  }
  for (const state of [
    {...saved.state,accessRevision:1}, // two changes cannot occur with one action
    {...saved.state,accessRevision:3}, // odd revision cannot yield this even number of toggles
    {...saved.state,flows:{...saved.state.flows,extra:'deny'}},
    {...saved.state,flows:{...saved.state.flows,[web]:true}},
  ]) assert.throws(()=>registry.open({...launch,snapshot:{...saved,state}}),/Invalid lab snapshot state/);
});
