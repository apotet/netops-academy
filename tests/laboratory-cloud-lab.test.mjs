import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import { CLOUD_LAB_PROTOTYPE_REF, createCloudLabPrototypeRegistry } from '../src/laboratories/engines/cloud-lab/index.ts';

const registry = createCloudLabPrototypeRegistry();
const launch = {
  scenario: CLOUD_LAB_PROTOTYPE_REF, attemptId: 'cloud-fixture-one',
  clientCapabilities: registry.list()[0].scenario.needs,
  navigation: { spec: { firstLesson: 'lesson-one', defaultNode: 'learning',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['learning']), roleIds: new Set() } },
};
const [service, widget] = ['application-service','diagnostic-widget'];
const [app, diagnostics] = ['application-segment','diagnostics-segment'];
const place = (resourceId,segmentId,expectedPlacementRevision=0,expectedResetIndex=0) =>
  ({type:'place-resource',resourceId,segmentId,expectedPlacementRevision,expectedResetIndex});

test('Cloud Lab advertises only a fictional in-memory model over the frozen shared topology', () => {
  const [{scenario,adapter}] = registry.list();
  assert.equal(adapter.kind,'cloud-lab');
  assert.equal(adapter.execution,'simulation');
  assert.equal(adapter.capabilities.includes('cloud-model'),true);
  assert.deepEqual(scenario.topology.nodes.map(n=>[n.id,n.kind]), [[service,'service'],[widget,'service'],[app,'segment'],[diagnostics,'segment']]);
  assert.deepEqual(scenario.topology.links,[]);
  const session=registry.open({...launch,clientCapabilities:[...launch.clientCapabilities,'console','build-topology']});
  assert.equal(session.capabilities.includes('console'),false);
  assert.equal(session.capabilities.includes('build-topology'),false);
  assert.deepEqual(EMPTY_CATALOG.practices,[]);
  assert.deepEqual(session.snapshot().state,{placementRevision:0,placements:{[service]:null,[widget]:null}});
  assert.equal(session.check().credit,'none');
});

test('Cloud Lab goal evaluation follows the current locations, not previous operations', () => {
  const a=registry.open(launch), b=registry.open({...launch,attemptId:'cloud-fixture-two'});
  const oldTopology=registry.list()[0].scenario.topology;
  a.dispatch(place(service,app));
  assert.deepEqual(a.check().goalIds,['application-in-application-segment']);
  a.dispatch(place(widget,diagnostics,1));
  b.dispatch(place(widget,diagnostics));
  b.dispatch(place(service,app,1));
  assert.deepEqual(a.snapshot().state,b.snapshot().state);
  assert.deepEqual(a.snapshot().topologyRef,{id:oldTopology.id,revision:oldTopology.revision});
  assert.deepEqual(registry.list()[0].scenario.topology,oldTopology,'placements never rewrite the shared graph');
  assert.equal(a.check().passed,true);
  assert.deepEqual(a.check().goalIds,['application-in-application-segment','widget-in-diagnostics-segment']);
  assert.equal('completedObjectiveIds' in a.check(),false);
  assert.deepEqual(a.dispatch(place(widget,diagnostics,2)),a.snapshot());
  assert.equal(a.snapshot().state.placementRevision,2);
  a.dispatch(place(widget,app,2));
  assert.equal(a.check().passed,false);
  assert.equal(b.check().passed,true);
});

test('Cloud Lab rejects bad identities, stray fields, accessors and stale revisions without altering state', () => {
  const session=registry.open(launch);
  const original=place(service,app);
  session.dispatch(original);
  const before=session.snapshot();
  for(const input of [
    'allocate', place('different-service',app,1),place(service,'internet',1),
    {...place(service,app,1),endpoint:'placeholder'}, {...place(service,app,1),credential:'placeholder'},
    {...place(service,app,1),permission:'placeholder'}, place(service,app,'1'),place(service,app,1,-0),
    {type:'place-resource',get resourceId(){throw Error('used accessor');},
      segmentId:app,expectedPlacementRevision:1,expectedResetIndex:0},
  ]) {
    assert.throws(()=>session.dispatch(input),/Unsupported lab action/);
    assert.deepEqual(session.snapshot(),before);
  }
  assert.throws(()=>session.dispatch(original),/Stale cloud placement revision/);
  assert.deepEqual(session.snapshot(),before);
});

test('Cloud Lab restores exact snapshots only; reset epoch rejects even old revision-zero actions', () => {
  const session=registry.open(launch), old=place(service,app);
  const saved=session.dispatch(old);
  assert.deepEqual(registry.open({...launch,snapshot:saved}).snapshot(),saved);
  assert.throws(()=>registry.open({...launch,attemptId:'cloud-foreign',snapshot:saved}),/Incompatible lab snapshot/);
  for(const k of ['scenarioRef','adapterRef','topologyRef']) {
    assert.throws(()=>registry.open({...launch,snapshot:{...saved,[k]:{...saved[k],revision:2}}}),/Incompatible lab snapshot/);
  }
  for(const state of [
    {placementRevision:0,placements:{[service]:app,[widget]:null}},
    {placementRevision:1,placements:{[service]:null,[widget]:null}},
    {placementRevision:1,placements:{[service]:'foreign', [widget]:null}},
    {placementRevision:1,placements:{[service]:app,[widget]:null,'foreign':app}},
  ]) {
    assert.throws(()=>registry.open({...launch,snapshot:{...saved,state}}),/Invalid lab snapshot state/);
  }
  const reset=session.reset();
  assert.equal(reset.resetIndex,1);
  assert.equal(reset.state.placementRevision,0);
  assert.equal(session.check().passed,false);
  assert.throws(()=>session.dispatch(old),/Stale cloud placement reset index/);
  assert.deepEqual(session.dispatch(place(widget,diagnostics,0,1)).state.placements,
    {[service]:null,[widget]:diagnostics});
  session.close();
  assert.throws(()=>session.dispatch(old),/closed/);
});
