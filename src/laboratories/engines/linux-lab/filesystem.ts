import { sameRef } from '../../../contracts/index.ts';
import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabSession, type LabState,
} from '../../core/index.ts';

const ROOT = '/lab';
const REPORTS = '/lab/reports';
const REPORT = '/lab/reports/daily.txt';
const reportContents = 'Учебный отчёт: стенд проверен.';
const modes = ['0640', '0700', '0740', '0750'] as const;
type Mode = (typeof modes)[number];
type Directory = typeof ROOT | typeof REPORTS;

interface FileState extends LabState {
  readonly cwd: Directory;
  readonly reportsMode: Mode;
  readonly readConfirmed: boolean;
}
type Command =
  | { readonly type: 'help' | 'pwd' }
  | { readonly type: 'ls'; readonly path: string | null }
  | { readonly type: 'stat' | 'cd' | 'cat'; readonly path: string }
  | { readonly type: 'chmod'; readonly path: string; readonly mode: Mode };

type Failure = 'unsupported-syntax' | 'unknown-command' | 'usage' | 'mode-outside-fixture' |
  'not-found' | 'not-directory' | 'not-file' | 'search-denied' | 'read-only-target';

export interface LinuxLabConsoleResult {
  readonly status: 0 | 1 | 2 | 127;
  readonly prompt: string;
  readonly stdout: readonly string[];
  readonly stderr: readonly string[];
  readonly diagnosis?: Failure;
}

const capabilities = ['typed-actions', 'check-goals', 'snapshot', 'console'] as const;
const scenario = {
  id: 'linux-lab-report-console', revision: 1, kind: 'linux-lab',
  title: 'Отчёт не открывается: проверка через терминал',
  practiceRef: { id: 'linux-lab-report-console-fixture', revision: 1 },
  needs: capabilities,
  topology: {
    id: 'linux-lab-report-console-topology', revision: 1,
    nodes: [{ id: 'training-linux', kind: 'host', label: 'Учебный Linux', ports: [] }],
    links: [],
  },
  goals: [
    { id: 'owner-search-only', label: 'Добавить право прохода владельцу без расширения доступа группы' },
    { id: 'report-read-after-fix', label: 'Прочитать учебный отчёт после исправления' },
  ],
} as const satisfies LabScenario;

export const LINUX_LAB_REPORT_CONSOLE_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });
const adapterRef = Object.freeze({ id: 'linux-lab-report-console-model', revision: 1 });
export const LINUX_LAB_COMMAND_LIMIT = 160;
const errorText: Record<Failure, string> = {
  'unsupported-syntax': 'Только одна команда и простые аргументы. Подстановки, пайпы и перенаправления не поддерживаются.',
  'unknown-command': 'Этой команды нет в симуляторе. Введи help для списка.',
  'usage': 'Проверь число аргументов: help показывает доступные формы без ключей и опций.',
  'mode-outside-fixture': 'Для учебной папки доступны только режимы 640, 700, 740 и 750 (начальный 0 необязателен).',
  'not-found': 'В этой учебной файловой системе такого пути нет.',
  'not-directory': 'Для этой команды нужен каталог, а не файл.',
  'not-file': 'Учебный каталог нельзя прочитать как файл.',
  'search-denied': 'Отказано в проходе: у владельца нет x на /lab/reports. Чтение имени или файла не заменяет x на каталоге.',
  'read-only-target': 'Можно менять только режим учебного каталога /lab/reports.',
};

function exactData(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
    });
}

const knownMode = (input: unknown): input is Mode => modes.some(mode => mode === input);
const ownerBits = (mode: Mode) => Number(mode[1]);
const searchable = (mode: Mode) => (ownerBits(mode) & 1) !== 0;
const modeFrom = (token: string) => token.length === 3 ? '0' + token : token;

function parseLine(input: unknown): Command | Failure {
  if (typeof input !== 'string' || input.length > LINUX_LAB_COMMAND_LIMIT || /[^a-zA-Z0-9 ./_\t-]/.test(input)) {
    return 'unsupported-syntax';
  }
  const [name, ...args] = input.trim().split(/[ \t]+/);
  const pathsOnly = args.every(value => !value.startsWith('-'));
  switch (name) {
    case 'help':
    case 'pwd': return args.length === 0 ? { type: name } : 'usage';
    case 'ls': return args.length <= 1 && pathsOnly ? { type: name, path: args[0] ?? null } : 'usage';
    case 'cd':
    case 'stat':
    case 'cat': return args.length === 1 && pathsOnly ? { type: name, path: args[0] } : 'usage';
    case 'chmod': {
      if (args.length !== 2 || !pathsOnly) return 'usage';
      const mode = modeFrom(args[0]);
      return knownMode(mode) ? { type: name, mode, path: args[1] } : 'mode-outside-fixture';
    }
    default: return 'unknown-command';
  }
}

function decode(input: unknown): FileState | undefined {
  if (!exactData(input, ['cwd', 'reportsMode', 'readConfirmed']) ||
      (input.cwd !== ROOT && input.cwd !== REPORTS) || !knownMode(input.reportsMode) ||
      typeof input.readConfirmed !== 'boolean' || (input.readConfirmed && !searchable(input.reportsMode))) return;
  return { cwd: input.cwd, reportsMode: input.reportsMode, readConfirmed: input.readConfirmed };
}

function makeResult(state: FileState, lines: readonly string[] = [], error?: Failure): LinuxLabConsoleResult {
  const status = error === undefined ? 0 : error === 'unknown-command' ? 127 :
    ['unsupported-syntax', 'usage', 'mode-outside-fixture'].includes(error) ? 2 : 1;
  return { status, prompt: 'learner@lab:' + state.cwd + '$', stdout: lines,
    stderr: error ? [errorText[error]] : [], ...(error && { diagnosis: error }) };
}

/** A finite table of fictional paths. Resolving a string never reads a host resource. */
function execute(state: FileState, command: Command) {
  const ok = (lines: readonly string[] = [], next = state) => ({ next, result: makeResult(next, lines) });
  const fail = (error: Failure) => ({ next: state, result: makeResult(state, [], error) });
  if (command.type === 'pwd') return ok([state.cwd]);
  if (command.type === 'help') return ok([
    'pwd · ls [путь] · cd путь · stat путь · cat путь · chmod режим путь',
    'Учебный корень: /lab. Можно указать известное имя относительно текущего каталога.',
    'Для chmod: только /lab/reports, режимы 640, 700, 740, 750.',
  ]);
  if (!('path' in command)) return fail('usage');
  const operand = command.path;
  const path = operand === null ? state.cwd : operand.startsWith('/') ? operand : state.cwd + '/' + operand;
  if (path.startsWith(REPORTS + '/') && !searchable(state.reportsMode)) return fail('search-denied');
  if (path !== ROOT && path !== REPORTS && path !== REPORT) return fail('not-found');
  switch (command.type) {
    case 'ls':
      if (path === REPORT) return ok(['daily.txt']);
      if (path === ROOT) return ok(['reports']);
      // All offered modes grant owner r; opening listed entries or entering the directory also needs x.
      return ok(['daily.txt']);
    case 'cd':
      if (path === REPORT) return fail('not-directory');
      if (path === REPORTS && !searchable(state.reportsMode)) return fail('search-denied');
      return ok([], { ...state, cwd: path });
    case 'stat': {
      const mode = path === ROOT ? '0750' : path === REPORTS ? state.reportsMode : '0640';
      return ok([path + ' · ' + (path === REPORT ? 'файл' : 'каталог'),
        'Владелец learner · группа training · режим ' + mode]);
    }
    case 'cat':
      if (path !== REPORT) return fail('not-file');
      return ok([reportContents], { ...state, readConfirmed: true });
    case 'chmod':
      if (path !== REPORTS) return fail('read-only-target');
      return ok([], state.reportsMode === command.mode ? state :
        { ...state, reportsMode: command.mode, readConfirmed: false });
  }
}

const adapter: LabAdapter<FileState, Command> = {
  info: { ...adapterRef, kind: 'linux-lab', execution: 'simulation', capabilities },
  initial: () => ({ cwd: ROOT, reportsMode: '0640', readConfirmed: false }),
  parseAction(input) {
    if (exactData(input, ['type', 'line']) && input.type === 'linux-fs-line') {
      const parsed = parseLine(input.line);
      if (typeof parsed !== 'string') return parsed;
    }
  },
  decodeState: decode,
  apply: (state, command) => execute(state, command).next,
  achieved(state) {
    if (state.reportsMode !== '0740') return [];
    return ['owner-search-only', ...(state.readConfirmed ? ['report-read-after-fix'] : [])];
  },
};

export function createLinuxLabReportConsoleRegistry() {
  return createLabRegistry([defineLabScenario(scenario, adapter)]);
}

/** Deliver typed, local output via the same adapter that commits state. No line history is retained here. */
export function runLinuxLabCommand(session: Pick<LabSession, 'snapshot' | 'dispatch'>, line: unknown): LinuxLabConsoleResult {
  const snapshot = session.snapshot();
  const state = decode(snapshot.state);
  if (!sameRef(snapshot.scenarioRef, scenario) || !sameRef(snapshot.adapterRef, adapterRef) ||
      !sameRef(snapshot.topologyRef, scenario.topology) || !state) throw new Error('Incompatible Linux console session');
  const parsed = parseLine(line);
  if (typeof parsed === 'string') return makeResult(state, [], parsed);
  const { next, result } = execute(state, parsed);
  if (next !== state) session.dispatch({ type: 'linux-fs-line', line });
  return result;
}
