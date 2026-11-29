import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/index.ts';
import {
  createAcademyPrototypeLabRegistry, LINUX_LAB_COMMAND_LIMIT, LINUX_LAB_REPORT_CONSOLE_REF, runLinuxLabCommand,
} from '../src/laboratories/engines/index.ts';

const registry = createAcademyPrototypeLabRegistry();
const { scenario, adapter } = registry.list().find(({ scenario }) => scenario.id === LINUX_LAB_REPORT_CONSOLE_REF.id);
const launch = {
  scenario: LINUX_LAB_REPORT_CONSOLE_REF, attemptId: 'linux-typed-input', expectedTopology: scenario.topology,
  clientCapabilities: scenario.needs,
  navigation: { spec: { firstLesson: 'lesson-one', defaultNode: 'osi-tcpip',
    lessonIds: new Set(['lesson-one']), nodeIds: new Set(['osi-tcpip']), roleIds: new Set() } },
};
const open = (overrides = {}) => registry.open({ ...launch, ...overrides }).session;

test('real line input is handled by the opt-in frozen registry, with typed outputs and no catalog credit', () => {
  const session = open();
  assert.equal(scenario.kind, 'linux-lab');
  assert.equal(adapter.execution, 'simulation');
  assert.equal(session.capabilities.includes('console'), true);
  assert.deepEqual(EMPTY_CATALOG.practices, []);
  assert.deepEqual(runLinuxLabCommand(session, '   pwd\t'), {
    status: 0, prompt: 'learner@lab:/lab$', stdout: ['/lab'], stderr: [],
  });
  assert.match(runLinuxLabCommand(session, 'help').stdout[0], /pwd.*stat.*chmod/);
  assert.deepEqual(runLinuxLabCommand(session, 'ls').stdout, ['reports']);
  assert.deepEqual(runLinuxLabCommand(session, 'ls reports').stdout, ['daily.txt']);
  assert.match(runLinuxLabCommand(session, 'stat reports').stdout[1], /0640/);
  assert.deepEqual(session.snapshot().state, { cwd: '/lab', reportsMode: '0640', readConfirmed: false });
  assert.equal(session.check().credit, 'none');
});

test('context diagnostics distinguish knowing a file name, owner search on a directory, and valid path operands', () => {
  const session = open();
  const before = session.snapshot();
  for (const line of ['cat reports/daily.txt', 'cd reports', 'stat reports/daily.txt', 'cat /lab/reports/unknown.txt']) {
    const result = runLinuxLabCommand(session, line);
    assert.equal(result.status, 1);
    assert.equal(result.diagnosis, 'search-denied');
    assert.match(result.stderr[0], /нет x на \/lab\/reports/);
    assert.deepEqual(result.stdout, []);
    assert.deepEqual(session.snapshot(), before);
  }
  assert.equal(runLinuxLabCommand(session, 'cat /lab/missing').diagnosis, 'not-found');
  assert.equal(runLinuxLabCommand(session, 'cat reports').diagnosis, 'not-file');
  assert.equal(runLinuxLabCommand(session, 'chmod 740 /lab').diagnosis, 'read-only-target');
  assert.equal(runLinuxLabCommand(session, 'chmod 777 reports').diagnosis, 'mode-outside-fixture');
  assert.equal(runLinuxLabCommand(session, 'ls -l reports').diagnosis, 'usage');
  assert.deepEqual(session.snapshot(), before);
});

test('the scenario checks the exact least-change repair and successful read in current state, not the typed string', () => {
  const session = open(), other = open({attemptId:'linux-separate-attempt'});
  assert.equal(runLinuxLabCommand(session, 'chmod 0750 reports').status, 0);
  assert.match(runLinuxLabCommand(session, 'cat reports/daily.txt').stdout[0], /Учебный отчёт/);
  assert.equal(session.check().passed, false, 'group search was unnecessarily expanded');
  assert.equal(runLinuxLabCommand(session, 'chmod 700 reports').status, 0);
  assert.equal(session.check().passed, false, 'group read was unnecessarily removed');
  assert.equal(runLinuxLabCommand(session, 'chmod 740 reports').status, 0);
  assert.deepEqual(session.check().goalIds, ['owner-search-only']);
  assert.equal(session.check().passed, false, 'repair is checked before a new read');
  assert.equal(runLinuxLabCommand(session, 'cd reports').prompt, 'learner@lab:/lab/reports$');
  assert.equal(runLinuxLabCommand(session, 'cd daily.txt').diagnosis, 'not-directory');
  assert.deepEqual(runLinuxLabCommand(session, 'pwd').stdout, ['/lab/reports']);
  assert.match(runLinuxLabCommand(session, 'cat daily.txt').stdout[0], /Учебный отчёт/);
  const observed = session.check();
  assert.equal(observed.passed, true);
  assert.equal(observed.credit, 'none');
  assert.equal('completedObjectiveIds' in observed, false);
  assert.equal(other.check().passed, false);
  runLinuxLabCommand(session, 'chmod 0640 /lab/reports');
  assert.equal(session.check().passed, false);
  assert.equal(runLinuxLabCommand(session, 'cat daily.txt').diagnosis, 'search-denied');
  assert.equal(runLinuxLabCommand(session, 'cd /lab').status, 0);
});

test('unlisted verbs, compound syntax and external or disguised operands never execute or change state', () => {
  const session = open(), before = session.snapshot();
  const secretMarker = 'NotForRawOutput';
  for (const line of ['pwd\n', 'pwd\r\nls', 'pwd > output', 'pwd | ls', 'pwd; ls', 'pwd $(ls)',
    'chmod 740 "reports"', 'pwd && ls', 'pwd\\n', '# pwd', 'pwd\u00a0', 'p'.repeat(LINUX_LAB_COMMAND_LIMIT + 1), null]) {
    const result = runLinuxLabCommand(session, line);
    assert.equal(result.status, 2);
    assert.equal(result.diagnosis, 'unsupported-syntax');
    assert.deepEqual(session.snapshot(), before);
  }
  for (const line of ['sudo chmod 740 reports', 'touch reports', 'ip addr', 'sh', 'python', secretMarker]) {
    const result = runLinuxLabCommand(session, line);
    assert.equal(result.status, 127);
    assert(!JSON.stringify(result).includes(secretMarker));
  }
  for (const path of ['/etc/passwd','../reports','/lab/../lab','/lab//reports','/proc/self']) {
    assert.equal(runLinuxLabCommand(session,'cat ' + path).diagnosis,'not-found');
  }
  assert.throws(() => session.dispatch({type:'linux-fs-line',line:'chmod 740 reports',extra:true}),/Unsupported lab action/);
  assert.deepEqual(session.snapshot(), before);
});

test('snapshots remain exact per attempt and reset drops cwd, permission changes and evidence without storing output', () => {
  const session = open();
  runLinuxLabCommand(session, 'chmod 740 reports');
  runLinuxLabCommand(session, 'cd reports');
  runLinuxLabCommand(session, 'cat daily.txt');
  const saved = JSON.parse(JSON.stringify(session.snapshot()));
  assert.deepEqual(saved.state, {cwd:'/lab/reports',reportsMode:'0740',readConfirmed:true});
  assert.equal(open({snapshot:saved}).check().passed,true);
  assert.throws(()=>open({attemptId:'another-attempt',snapshot:saved}),/Incompatible lab snapshot/);
  for (const key of ['scenarioRef','adapterRef','topologyRef']) {
    assert.throws(()=>open({snapshot:{...saved,[key]:{...saved[key],revision:2}}}),/Incompatible lab snapshot/);
  }
  for (const state of [{...saved.state,reportsMode:'0640'}, {...saved.state,cwd:'/outside'}, {...saved.state,lines:['pwd']}]) {
    assert.throws(()=>open({snapshot:{...saved,state}}),/Invalid lab snapshot state/);
  }
  assert.deepEqual(session.reset().state,{cwd:'/lab',reportsMode:'0640',readConfirmed:false});
  assert.equal(session.check().passed,false);
  assert.equal(runLinuxLabCommand(session,'cat reports/daily.txt').status,1);
  session.close();
  assert.throws(()=>runLinuxLabCommand(session,'pwd'),/closed/);
});
