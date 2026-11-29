/**
 * Offline subset of NetOps CLI Lab grammar. Keyword precedence below is reused from
 * apotet/my-gemini-mirror-site@2c2d71e8856d1de181d117a2618bf8c27d780afb,
 * src/cli-lab/engine/CommandResolution.ts. No registered vendor handlers are loaded.
 */
function matchingKeywords(keywords: string[], token: string): string[] {
  const partial = token.toLowerCase();
  return keywords.includes(partial) ? [partial] : keywords.filter(k => k.startsWith(partial));
}

export type TerminalMode = 'exec' | 'privileged' | 'config' | 'config-if';
export type TerminalPort = 'access' | 'trunk';
type TerminalCommand =
  | 'enable' | 'configure' | 'interface-access' | 'interface-trunk' | 'end' | 'exit'
  | 'show-vlans' | 'show-trunk' | 'show-access-port' | 'show-trunk-port'
  | 'access-vlan' | 'trunk-add' | 'trunk-remove';
type Slot = string | readonly string[];
type Command = { readonly id: TerminalCommand; readonly path: readonly Slot[]; readonly modes: readonly TerminalMode[];
  readonly port?: TerminalPort };
const exec = ['exec', 'privileged'] as const;
const iface = ['config-if'] as const;
const access = ['fa0/1', 'fastethernet0/1'] as const;
const trunk = ['gi0/1', 'gigabitethernet0/1'] as const;
const vlans = ['10', '20'] as const;
const commands: readonly Command[] = [
  { id: 'enable', path: ['enable'], modes: ['exec'] },
  { id: 'configure', path: ['configure', 'terminal'], modes: ['privileged'] },
  { id: 'interface-access', path: ['interface', access], modes: ['config'] },
  { id: 'interface-trunk', path: ['interface', trunk], modes: ['config'] },
  { id: 'end', path: ['end'], modes: ['config', 'config-if'] },
  { id: 'exit', path: ['exit'], modes: ['exec', 'privileged', 'config', 'config-if'] },
  { id: 'show-vlans', path: ['show', 'vlan', 'brief'], modes: exec },
  { id: 'show-trunk', path: ['show', 'interfaces', 'trunk'], modes: exec },
  { id: 'show-access-port', path: ['show', 'interfaces', access, 'switchport'], modes: exec },
  { id: 'show-trunk-port', path: ['show', 'interfaces', trunk, 'switchport'], modes: exec },
  { id: 'access-vlan', path: ['switchport', 'access', 'vlan', vlans], modes: iface, port: 'access' },
  { id: 'trunk-add', path: ['switchport', 'trunk', 'allowed', 'vlan', 'add', vlans], modes: iface, port: 'trunk' },
  { id: 'trunk-remove', path: ['switchport', 'trunk', 'allowed', 'vlan', 'remove', vlans], modes: iface, port: 'trunk' },
];
export const TERMINAL_INPUT_LIMIT = 120;
const validText = (line: unknown): line is string => typeof line === 'string' && line.length <= TERMINAL_INPUT_LIMIT &&
  /^[ a-zA-Z0-9/\-?]*$/.test(line);
const words = (value: string) => value.trim().split(/ +/).filter(Boolean).map(word => word.toLowerCase());
const distinct = (list: string[]) => [...new Set(list)].sort();

function follow(tokens: readonly string[], choices: readonly Command[]) {
  let remaining = choices;
  const normalized: string[] = [];
  for (const [i, token] of tokens.entries()) {
    const keywords = distinct(remaining.flatMap(row => typeof row.path[i] === 'string' ? [row.path[i] as string] : []));
    const matching = matchingKeywords(keywords, token);
    if (matching.length > 1) return { remaining: [], normalized, ambiguity: matching };
    const keyword = matching[0];
    remaining = remaining.filter(row => {
      const part = row.path[i];
      return typeof part === 'string' ? part === keyword : part?.includes(token);
    });
    normalized.push(keyword ?? token);
  }
  return { remaining, normalized };
}

type Parsed =
  | { type: 'command'; id: TerminalCommand; argument?: 10 | 20 }
  | { type: 'help'; options: readonly string[] }
  | { type: 'empty' }
  | { type: 'error'; message: string };
const error = (message: string): Parsed => ({ type: 'error', message });

function suggestions(input: string, mode: TerminalMode, port?: TerminalPort) {
  const tokens = words(input);
  const partial = input.endsWith(' ') ? '' : tokens.pop() ?? '';
  const eligible = commands.filter(row => row.modes.includes(mode) && (!row.port || row.port === port));
  const followed = follow(tokens, eligible);
  if (followed.ambiguity) return { options: followed.ambiguity, normalized: undefined };
  const next = distinct(followed.remaining.flatMap(row => {
    const part = row.path[tokens.length];
    if (part === undefined) return partial ? [] : ['<cr>'];
    return (typeof part === 'string' ? [part] : [...part]).filter(value => value.startsWith(partial));
  }));
  return { options: next, normalized: followed.normalized };
}

/** Tab and question-mark help share the grammar and do not call model handlers. */
export function completeTerminalCommand(line: unknown, mode: TerminalMode, port?: TerminalPort) {
  if (!validText(line) || line.includes('?')) return { options: [], line: undefined };
  const { options, normalized } = suggestions(line, mode, port);
  return { options, line: options.length === 1 && options[0] !== '<cr>' && normalized
    ? [...normalized, options[0]].join(' ') + ' ' : undefined };
}

export function parseTerminalCommand(line: unknown, mode: TerminalMode, port?: TerminalPort): Parsed {
  if (!validText(line)) return error('Введите одну короткую учебную команду без специальных символов.');
  const input = line.trimEnd();
  if (input.endsWith('?') && !input.slice(0, -1).includes('?')) {
    return { type: 'help', options: suggestions(input.slice(0, -1), mode, port).options };
  }
  if (input.includes('?')) return error('Знак ? используется только в конце строки для подсказки.');
  const tokens = words(input);
  if (!tokens.length) return { type: 'empty' };
  const eligible = commands.filter(row => row.modes.includes(mode) && (!row.port || row.port === port));
  const { remaining, ambiguity } = follow(tokens, eligible);
  if (ambiguity) return error('Неоднозначная команда: ' + ambiguity.join(', ') + '.');
  const exact = remaining.find(row => row.path.length === tokens.length);
  if (exact) {
    const last = tokens.at(-1);
    return { type: 'command', id: exact.id, argument: last === '10' ? 10 : last === '20' ? 20 : undefined };
  }
  if (remaining.length) return error('Неполная команда. Добавьте ? после пробела для подсказки.');
  const other = follow(tokens, commands).remaining.filter(row => row.path.length === tokens.length);
  if (other.some(row => row.modes.includes(mode) && row.port && row.port !== port)) {
    return error('Команда не подходит выбранному порту. Выберите нужный интерфейс.');
  }
  if (other.length) return error('Команда недоступна в этом режиме. Проверьте приглашение и введите ?.');
  if (tokens[0] === 'interface') return error('В модели только Fa0/1 (access) и Gi0/1 (trunk).');
  return error('Команда или аргумент вне учебного набора. VLAN в этом стенде: 10 и 20.');
}
