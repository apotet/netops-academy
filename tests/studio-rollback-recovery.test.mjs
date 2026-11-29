import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStudioJournal } from '../src/engine/studio-journal.ts';
import { createStudioRecoveryOperator } from '../src/engine/studio-recovery-operator.ts';

const makeStorage = entries => {
  const rows = new Map(entries);
  const storage = {
    get length() { return rows.size; },
    getItem: k => rows.get(k) ?? null,
    key: i => [...rows.keys()][i] ?? null,
    setItem: (k,v) => rows.set(k,v),
  };
  return { rows, storage };
};
const oldKey = 'netops-academy-demo-session-v2';
const oldRaw = ' {"readLessonIds":["demo-net05-l2"],"completedObjectiveIds":["obj-subnet-split"],"assessmentAnswers":{"demo-q1":0},"assessmentSubmitted":false,"isSimulatedPreset":false} \r\n';
const slot = 'offline-review';
const token = '35907d4e-ff38-4882-8e0a-8fddaf221068';
const rejected = reason => ({ok:false,reason});
const quarantineKeys = rows => [...rows.keys()].filter(key => key.startsWith('netops-academy-recovery-quarantine-v1:'));

async function sourceFixture() {
  const {storage,rows} = makeStorage([[oldKey,oldRaw]]);
  const j=createStudioJournal(storage,{nextId:()=> 'first-mark'});
  assert.equal(j.dispatch({type:'toggle-lesson',id:'demo-net05-l3'}).saved,true);
  const exported=await j.exportRecovery();
  assert.equal(exported.ok,true);
  return {j,storage,rows,exported,plan:{scope:exported.archive.scope,versionKey:exported.archive.versionKey,
    quarantineId:slot,profileToken:token,expectedSha256:exported.sha256}};
}

test('separate marked target only; archive recovery never edits source, legacy, active state, or awards credit',async()=>{
  const source=await sourceFixture(), target=makeStorage();
  const before=[...source.rows];
  const operator=createStudioRecoveryOperator(target.storage);
  const sourceOperator=createStudioRecoveryOperator(source.storage);
  assert.deepEqual(sourceOperator.prepare(source.plan),rejected('wrong-profile'));
  assert.deepEqual(sourceOperator.open(source.plan),rejected('wrong-profile'));
  assert.deepEqual(operator.open(source.plan),rejected('wrong-profile'),'opening never enrolls an unintended empty profile');
  assert.equal(target.rows.size,0);
  assert.deepEqual(operator.prepare(source.plan),{ok:true});
  const handle=operator.open(source.plan);
  assert.deepEqual(await handle.inspect(),rejected('empty'));
  assert.deepEqual(await handle.checkCopy(source.exported),{ok:true,effect:'stored',sha256:source.exported.sha256});
  assert.deepEqual(await handle.checkCopy(source.exported),{ok:true,effect:'no-op',sha256:source.exported.sha256});
  assert.deepEqual(await handle.inspect(),source.exported);
  assert.equal(target.rows.size,2);
  const [[key]]=[...target.rows].filter(([k])=>quarantineKeys(target.rows).includes(k));
  assert.equal(target.rows.get(key),JSON.stringify(source.exported.archive));
  const active=createStudioJournal(target.storage).load();
  assert.ok(active.available);
  assert.deepEqual(active.session.readLessonIds,[]);
  assert.deepEqual(active.session.completedObjectiveIds,[]);
  assert.deepEqual(active.session.assessmentAnswers,{});
  assert.equal(active.session.assessmentSubmitted,false);
  assert.deepEqual([...source.rows],before);
});

test('exact trusted checksum, wrong profile/target, unsupported schema and changed or corrupt values close writes',async()=>{
  const source=await sourceFixture(), target=makeStorage();
  const operator=createStudioRecoveryOperator(target.storage);
  assert.deepEqual(operator.prepare({...source.plan,scope:'wrong'}),rejected('invalid-plan'));
  assert.deepEqual(operator.prepare({...source.plan,versionKey:'unsupported'}),rejected('invalid-plan'));
  assert.deepEqual(operator.prepare({...source.plan,profileToken:'not-a-uuid'}),rejected('invalid-plan'));
  assert.equal(target.rows.size,0);
  assert.equal(operator.prepare(source.plan).ok,true);
  const handle=operator.open(source.plan);
  assert.deepEqual(operator.open({...source.plan,profileToken:'85ad8599-8bb3-4b49-af44-41394f5d8171'}),rejected('wrong-profile'));
  assert.deepEqual(operator.open({...source.plan,quarantineId:'other'}),rejected('wrong-profile'));
  assert.deepEqual(await handle.checkCopy({...source.exported,sha256:'b'.repeat(64)}),rejected('digest-mismatch'));
  assert.deepEqual(await handle.checkCopy({...source.exported,untrustedExtra:true}),rejected('invalid-package'));
  const changed=structuredClone(source.exported);
  changed.archive.rows[0][1]+=' ';
  assert.deepEqual(await handle.checkCopy(changed),rejected('digest-mismatch'));
  assert.equal(target.rows.size,1);
  target.rows.set('unexpected-active-key','must stay');
  assert.deepEqual(await handle.checkCopy(source.exported),rejected('wrong-profile'));
  assert.deepEqual(await handle.inspect(),rejected('wrong-profile'));
  assert.equal(target.rows.get('unexpected-active-key'),'must stay');
  assert.deepEqual(quarantineKeys(target.rows),[]);
});

test('an opaque future reset can be exported, but the matching trusted digest cannot activate or quarantine it as verified',async()=>{
  const source=await sourceFixture(), target=makeStorage();
  const opaqueKey=source.j.scope+'e:unknown-reset';
  const opaque=' {"schema":2,"action":{"kind":"reset-new"}} ';
  source.rows.set(opaqueKey,opaque);
  const exported=await source.j.exportRecovery();
  assert.equal(exported.ok,true);
  assert.equal(exported.archive.diagnosis.issue,'journal');
  const operator=createStudioRecoveryOperator(target.storage);
  const plan={...source.plan,expectedSha256:exported.sha256};
  assert.equal(operator.prepare(plan).ok,true);
  const handle=operator.open(plan);
  assert.deepEqual(await handle.checkCopy(exported),rejected('invalid-copy'));
  assert.deepEqual(quarantineKeys(target.rows),[]);
  assert.equal(source.rows.get(opaqueKey),opaque);
});
