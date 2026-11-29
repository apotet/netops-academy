import { type FormEvent, useId, useRef, useState } from 'react';
import { LINUX_LAB_COMMAND_LIMIT, type LinuxLabConsoleResult } from '../laboratories/engines/linux-lab/filesystem.ts';

export function LinuxLabConsole({ cwd, run }: {
  readonly cwd: string;
  readonly run: (line: string) => LinuxLabConsoleResult | undefined;
}) {
  const hint = useId(), serial = useRef(0);
  const [line, setLine] = useState('');
  const [outputs, setOutputs] = useState<readonly { id: number; result: LinuxLabConsoleResult }[]>([]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!line.trim()) return;
    const result = run(line);
    if (result) {
      const entry = { id: ++serial.current, result };
      setOutputs(prev => [...prev.slice(-7), entry]);
    }
    setLine('');
  }
  return <section aria-label="Учебный терминал Linux">
    <p>Из /lab попробуй прочитать reports/daily.txt. Добавь только право прохода владельцу каталога, не меняя права группы и остальных. Затем прочитай отчёт снова.</p>
    <p id={hint}>Введи <code>help</code>, чтобы увидеть доступные формы. Терминал работает только с вымышленными файлами этой задачи.</p>
    <p><code>{'learner@lab:' + cwd + '$'}</code></p>
    <form className="lab-field" onSubmit={submit}>
      <label htmlFor={hint + '-line'}>Команда Linux</label>
      <input id={hint + '-line'} type="text" aria-describedby={hint} value={line} maxLength={LINUX_LAB_COMMAND_LIMIT}
        onChange={event => setLine(event.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
      <button type="submit" className="btn-quiet btn-sm" disabled={!line.trim()}>Выполнить команду</button>
    </form>
    <div role="log" aria-label="Вывод учебного терминала">
      {outputs.map(({ id, result }) => <div key={id}>
        {!!result.stdout.length && <pre className="cli-output">{result.stdout.join('\n')}</pre>}
        {!!result.stderr.length && <p>{result.stderr.join(' ')}</p>}
        <p className="mono-meta">Код завершения: {result.status}</p>
      </div>)}
    </div>
  </section>;
}
