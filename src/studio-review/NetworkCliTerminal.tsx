import { useState, type KeyboardEvent } from 'react';
import type { LabSession } from '../laboratories/core/index.ts';
import {
  createNetworkCliTerminal, NETWORK_CLI_TERMINAL_SWITCHES, TERMINAL_INPUT_LIMIT,
} from '../laboratories/engines/network-cli/terminal.ts';

export function NetworkCliTerminal({ session, onCommand }: { readonly session: LabSession; readonly onCommand: () => void }) {
  const [terminal] = useState(() => createNetworkCliTerminal(session));
  const [view, setView] = useState(terminal.view);
  const [line, setLine] = useState('');
  const [entries, setEntries] = useState<readonly string[]>([]);

  function append(entry: string) { setEntries(previous => [...previous.slice(-11), entry]); }
  function run(input: string, clear: boolean) {
    const result = terminal.run(input, view.resetIndex);
    if (result.status === 'empty') return;
    append(view.prompt + ' ' + input + (result.output ? '\n' + result.output : ''));
    setView(terminal.view());
    if (clear) setLine('');
    // Help, show, and mode transitions cannot change a Core goal or write a receipt.
    if (result.changed) onCommand();
  }

  const help = () => run(line.endsWith('?') ? line : line + '?', false);
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === '?') {
      event.preventDefault();
      help();
    } else if (event.key === 'Tab' && !event.shiftKey && line.trim()) {
      // Do not trap focus at an empty prompt, ambiguity, invalid input, or a complete command.
      const completion = terminal.complete(line);
      if (completion.line !== undefined && completion.line !== line) {
        event.preventDefault();
        setLine(completion.line);
      } else if (completion.options.length > 1) append('Продолжения: ' + completion.options.join('  '));
    }
  }

  return <section aria-label="Локальный Network CLI">
    <p>Проверь оба конца trunk, затем оставь VLAN 10 и на access-портах, и в списках trunk. Это модель настройки, не передача трафика.</p>
    <p><code>show vlan brief</code> и <code>show interfaces trunk</code> показывают состояние. Для настройки: <code>enable</code>, <code>configure terminal</code>. Знак <code>?</code> показывает команды текущего режима.</p>
    <label className="lab-field">Учебный коммутатор
      <select value={view.device} onChange={event => {
        if (terminal.chooseDevice(event.target.value)) { setView(terminal.view()); setLine(''); }
      }}>
        {NETWORK_CLI_TERMINAL_SWITCHES.map(device => <option key={device.id} value={device.id}>{device.label}</option>)}
      </select>
    </label>
    <p className="mono-meta">Приглашение: <code>{view.prompt}</code>{view.port && (view.port === 'access' ? ' · Fa0/1' : ' · Gi0/1')}</p>
    <form onSubmit={event => { event.preventDefault(); run(line, true); }}>
      <label className="lab-field">Команда Network CLI
        <input value={line} maxLength={TERMINAL_INPUT_LIMIT} autoComplete="off" autoCapitalize="none" spellCheck={false}
          onChange={event => setLine(event.target.value)} onKeyDown={keyboard} />
      </label>
      <div className="lab-actions">
        <button type="submit" className="btn-quiet btn-sm">Выполнить команду</button>
        <button type="button" className="btn-quiet btn-sm" onClick={help}>Подсказка ?</button>
      </div>
    </form>
    <div role="log" aria-label="Вывод Network CLI" aria-live="polite">
      <pre className="cli-output"><code>{entries.join('\n\n')}</code></pre>
    </div>
  </section>;
}
