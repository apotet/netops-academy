import type { LabSession } from '../../core/index.ts';
import { readNetworkCliTrunkState } from './trunk.ts';
import { completeTerminalCommand, parseTerminalCommand, type TerminalMode, type TerminalPort } from './terminal-grammar.ts';
export { TERMINAL_INPUT_LIMIT } from './terminal-grammar.ts';

export const NETWORK_CLI_TERMINAL_SWITCHES = Object.freeze([
  Object.freeze({ id: 'switch-west', label: 'SW-A' } as const),
  Object.freeze({ id: 'switch-east', label: 'SW-B' } as const),
] as const);
type Device = (typeof NETWORK_CLI_TERMINAL_SWITCHES)[number]['id'];
type Context = { readonly mode: TerminalMode; readonly port?: TerminalPort };
const start: Context = { mode: 'exec' };
const prompts = { exec: '>', privileged: '#', config: '(config)#', 'config-if': '(config-if)#' } as const;

/**
 * Shell-shaped input only. The sole write path translates three static grammar branches to
 * existing Lab Core actions. The local fixed trunk model owns state and goal evaluation.
 */
export function createNetworkCliTerminal(session: LabSession) {
  let selected: Device = 'switch-west';
  let contexts: Record<Device, Context> = { 'switch-west': start, 'switch-east': start };
  let resetIndex: number | undefined;

  function read() {
    const snapshot = session.snapshot();
    const state = readNetworkCliTrunkState(snapshot);
    if (!state) throw new Error('Terminal requires the exact isolated trunk fixture');
    if (resetIndex !== snapshot.resetIndex) {
      resetIndex = snapshot.resetIndex;
      contexts = { 'switch-west': start, 'switch-east': start };
      selected = 'switch-west';
    }
    const label = selected === 'switch-west' ? 'SW-A' : 'SW-B';
    const context = contexts[selected];
    return { snapshot, state, context, label, prompt: label + prompts[context.mode] };
  }

  function view() {
    const { context, snapshot, prompt } = read();
    return { device: selected, ...context, resetIndex: snapshot.resetIndex, prompt };
  }

  function run(line: unknown, expectedResetIndex: number) {
    const { snapshot, state, context, label, prompt } = read();
    const result = (status: 'ok' | 'error' | 'help' | 'empty', output = '', changed = false) =>
      ({ status, output, changed, prompt: view().prompt });
    if (expectedResetIndex !== snapshot.resetIndex) return result('error', 'Сценарий сброшен. Введите команду заново.');
    const parsed = parseTerminalCommand(line, context.mode, context.port);
    if (parsed.type === 'empty') return result('empty');
    if (parsed.type === 'error') return result('error', parsed.message);
    if (parsed.type === 'help') return result('help', parsed.options.join('  ') || 'Нет продолжений в этом режиме.');
    const side = selected === 'switch-west' ? state.west : state.east;
    const allowed = side.trunkAllowed.join(', ') || 'нет';
    const move = (mode: TerminalMode, port?: TerminalPort) => { contexts[selected] = { mode, port }; };
    switch (parsed.id) {
      case 'enable': move('privileged'); return result('ok');
      case 'configure': move('config'); return result('ok', 'По одной учебной команде в строке. Для выхода — end.');
      case 'interface-access': move('config-if', 'access'); return result('ok');
      case 'interface-trunk': move('config-if', 'trunk'); return result('ok');
      case 'end': move('privileged'); return result('ok');
      case 'exit':
        move(context.mode === 'config-if' ? 'config' : context.mode === 'config' ? 'privileged' : 'exec');
        return result('ok');
      case 'show-vlans':
        return result('ok', label + ' · Учебные VLAN\n10   ' + (side.access === 10 ? 'Fa0/1' : '—') +
          '\n20   ' + (side.access === 20 ? 'Fa0/1' : '—') + '\nПоказано назначение access-порта, а не проходимость трафика.');
      case 'show-trunk':
        return result('ok', label + ' · Gi0/1 · trunk\nРазрешённые VLAN: ' + allowed +
          '\nНастройка одного конца; сравните со вторым. Передача кадров и STP не моделируются.');
      case 'show-access-port':
        return result('ok', label + ' · Fa0/1 · access\nAccess VLAN: ' + side.access);
      case 'show-trunk-port':
        return result('ok', label + ' · Gi0/1 · trunk\nРазрешённые VLAN: ' + allowed);
      case 'access-vlan':
      case 'trunk-add':
      case 'trunk-remove':
        if (parsed.argument === undefined) return result('error', 'Учебный номер VLAN обязателен.');
        try {
          if (parsed.id === 'access-vlan') session.dispatch({ type: 'set-access-vlan', switchId: selected, vlan: parsed.argument });
          else session.dispatch({ type: 'set-trunk-allow', switchId: selected, vlan: parsed.argument, allowed: parsed.id === 'trunk-add' });
          return result('ok', '', true);
        } catch {
          return { status: 'error' as const, output: 'Модель не приняла действие. Проверьте состояние стенда.', changed: false, prompt };
        }
    }
  }

  read();
  return {
    view,
    run,
    chooseDevice(device: unknown) {
      read();
      if (device !== 'switch-west' && device !== 'switch-east') return false;
      selected = device;
      return true;
    },
    complete(line: unknown) {
      const { context } = read();
      return completeTerminalCommand(line, context.mode, context.port);
    },
  };
}
