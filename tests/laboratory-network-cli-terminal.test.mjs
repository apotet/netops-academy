import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NETWORK_CLI_PROTOTYPE_REF, NETWORK_CLI_TRUNK_REF, createNetworkCliPrototypeRegistry, createNetworkCliTrunkRegistry,
} from '../src/laboratories/engines/network-cli/index.ts';
import { createNetworkCliTerminal, TERMINAL_INPUT_LIMIT } from '../src/laboratories/engines/network-cli/terminal.ts';
import { EMPTY_CATALOG, EMPTY_PROGRESS } from '../src/contracts/index.ts';

const registry=createNetworkCliTrunkRegistry();
const [metadata]=registry.list();
const launch={
  scenario:NETWORK_CLI_TRUNK_REF,
  attemptId:'terminal-practice',clientCapabilities:metadata.scenario.needs,
  navigation:{spec:{firstLesson:'lesson-one',defaultNode:'learning',
    lessonIds:new Set(['lesson-one']),nodeIds:new Set(['learning']),roleIds:new Set()}},
};
const setup=(config={})=>{
  const model=registry.open({...launch,...config}),terminal=createNetworkCliTerminal(model);
  return {model,terminal,run:(line)=>terminal.run(line,terminal.view().resetIndex)};
};
const line=(run,cmd,prompt)=> {
  const result=run(cmd);
  assert.equal(result.status,'ok',cmd);
  if(prompt)assert.equal(result.prompt,prompt,cmd);
  return result.output;
};

test('fixed two-switch terminal diagnoses the mismatch then competently reuses the typed Core model for goals',()=>{
  const {model,terminal,run}=setup();
  const peer=setup({attemptId:'terminal-peer'});
  const peerBefore=peer.model.snapshot();
  assert.equal(terminal.view().prompt,'SW-A>');
  assert.match(line(run,'show interfaces trunk'),/Разрешённые VLAN: 10, 20/);
  assert.match(line(run,'show vlan brief'),/10 +Fa0\/1\n20 +—/);
  assert.equal(model.check().passed,false);
  line(run,'ena','SW-A#');
  line(run,'conf t','SW-A(config)#');
  line(run,'int GigabitEthernet0/1','SW-A(config-if)#');
  line(run,'switchport trunk allowed vlan remove 20');
  line(run,'end','SW-A#');
  assert.match(line(run,'sh int gi0/1 sw'),/Разрешённые VLAN: 10\b/);
  assert.equal(terminal.chooseDevice('switch-east'),true);
  assert.equal(terminal.view().prompt,'SW-B>');
  assert.match(line(run,'show interfaces trunk'),/Разрешённые VLAN: 20\b/);
  assert.match(line(run,'show interfaces Fa0/1 switchport'),/Access VLAN: 20\b/);
  line(run,'enable','SW-B#');
  line(run,'configure terminal','SW-B(config)#');
  line(run,'interface fa0/1','SW-B(config-if)#');
  line(run,'switchport access vlan 10');
  line(run,'exit','SW-B(config)#');
  line(run,'interface gi0/1','SW-B(config-if)#');
  line(run,'switchport trunk allowed vlan add 10');
  line(run,'switchport trunk allowed vlan remove 20');
  line(run,'end','SW-B#');
  assert.match(line(run,'show vlan brief'),/10 +Fa0\/1\n20 +—/);
  assert.match(line(run,'show interfaces trunk'),/Разрешённые VLAN: 10\n/);
  assert.deepEqual(model.snapshot().state,{west:{access:10,trunkAllowed:[10]},east:{access:10,trunkAllowed:[10]}});
  assert.equal(model.check().passed,true);
  assert.equal(model.check().credit,'none');
  assert.equal('completedObjectiveIds' in model.check(),false);
  assert.deepEqual(EMPTY_CATALOG.practices,[]);
  assert.deepEqual(EMPTY_PROGRESS.modules,[]);
  assert.deepEqual(peer.model.snapshot(),peerBefore);
});

test('IOS-style help and unique completion are context-bound and read-only, never abbreviate arguments at Enter',()=>{
  const {model,terminal,run}=setup();
  const before=model.snapshot();
  assert.match(run('?').output,/enable/);
  assert.deepEqual(terminal.complete('sho'),{options:['show'],line:'show '});
  assert.deepEqual(terminal.complete('show '),{options:['interfaces','vlan'],line:undefined});
  assert.match(run('show ?').output,/interfaces/);
  assert.match(run('show interfaces tr?').output,/trunk/);
  assert.equal(run('show interfaces trunk ?').output,'<cr>');
  assert.match(run('configure terminal').output,/недоступна в этом режиме/);
  line(run,'enable');line(run,'configure terminal');
  assert.match(run('e').output,/Неоднозначная команда: end, exit/);
  assert.match(run('interface fa0/').output,/Fa0\/1/);
  line(run,'interface fa0/1');
  assert.deepEqual(terminal.complete('switchport '),{options:['access'],line:'switchport access '});
  assert.match(run('switchport trunk allowed vlan add 10').output,/не подходит выбранному порту/);
  assert.match(run('switchport access vlan').output,/Неполная команда/);
  assert.match(run('switchport access vlan 1').output,/вне учебного набора/);
  assert.deepEqual(model.snapshot(),before);
  assert.equal(terminal.chooseDevice('foreign-device'),false);
  assert.equal(terminal.view().device,'switch-west');
  assert.equal(terminal.chooseDevice('switch-east'),true);
  assert.equal(terminal.view().prompt,'SW-B>');
  assert.equal(terminal.chooseDevice('switch-west'),true);
  assert.equal(terminal.view().prompt,'SW-A(config-if)#');
});

test('non-grammar input and stale/foreign sessions cannot mutate the fixture',()=>{
  const {model,terminal,run}=setup();
  const initial=model.snapshot();
  assert.equal(run('   ').status,'empty');
  for(const text of ['ping sample-host','enable\nconfigure terminal','show vlan brief | more',
    'show ? interfaces','x'.repeat(TERMINAL_INPUT_LIMIT+1),null]) assert.equal(run(text).status,'error',String(text));
  assert.deepEqual(model.snapshot(),initial);
  line(run,'enable');line(run,'configure terminal');line(run,'interface gi0/1');
  line(run,'switchport trunk allowed vlan remove 20');
  const stored=model.snapshot();
  const restored=setup({snapshot:stored});
  assert.equal(restored.terminal.view().prompt,'SW-A>');
  assert.match(line(restored.run,'show interfaces trunk'),/Разрешённые VLAN: 10\n/);
  model.reset();
  assert.equal(terminal.view().prompt,'SW-A>');
  assert.match(terminal.run('enable',0).output,/сброшен/);
  assert.deepEqual(model.snapshot().state,initial.state);
  model.close();
  assert.throws(()=>terminal.run('show vlan brief',1),/closed/);
  const old=createNetworkCliPrototypeRegistry().open({...launch,scenario:NETWORK_CLI_PROTOTYPE_REF});
  assert.throws(()=>createNetworkCliTerminal(old),/exact isolated trunk fixture/);
});
