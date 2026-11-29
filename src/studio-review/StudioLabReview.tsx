import { useEffect, useRef, useState } from 'react';
import type { StudioLabReviewProps } from './props.ts';
import { type LabObservation, type LabScenario, type LabSnapshot } from '../laboratories/core/index.ts';
import {
  CLOUD_LAB_ACCESS_FLOWS, CLOUD_LAB_ACCESS_REF, CODE_LAB_INVENTORY_REF, CODE_LAB_PROTOTYPE_REF, PACKET_LAB_PROTOTYPE_REF, createAcademyPrototypeLabRegistry,
  LINUX_LAB_TRAVERSAL_ENTRIES, LINUX_LAB_TRAVERSAL_REF, NETWORK_CLI_TRUNK_REF, getCodeInventoryFixture, getCodeLabPrototypeFixture, readPacketLabFilteredTrace, readPacketLabObservation,
} from '../laboratories/engines/index.ts';
import { createStudioPracticeJournal } from '../engine/studio-practice-journal.ts';
import { ACADEMY_LAB_GUIDE } from '../laboratories/engines/catalog.ts';
import { builderChoices, isBuilderScenario, staticChoices } from './fixture-actions.ts';
import { LinuxLabConsole } from './LinuxLabConsole.tsx';
import { LINUX_LAB_REPORT_CONSOLE_REF, runLinuxLabCommand } from '../laboratories/engines/linux-lab/filesystem.ts';
import { NetworkCliTerminal } from './NetworkCliTerminal.tsx';
import './studio-lab-review.css';

const REVIEW_KEY = 'academy-lab-review';
type Registry = ReturnType<typeof createAcademyPrototypeLabRegistry>;
type Open = ReturnType<Registry['open']>;
const ref = ({ id, revision }: Pick<LabScenario, 'id' | 'revision'>) => ({ id, revision });
const selector = (lab: LabScenario) => lab.id + '.' + lab.revision;
const pin = (lab: LabScenario) => selector(lab) + '.' + lab.topology.revision;

function selectionHref(href: string | undefined, lab: LabScenario) {
  if (!href) return;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname !== import.meta.env.BASE_URL || url.hash !== '#practice') return;
  url.searchParams.set(REVIEW_KEY, pin(lab));
  return url.pathname + url.search + url.hash;
}

function TrunkReport({ snapshot }: { readonly snapshot: LabSnapshot }) {
  const profile = [['SW-A', snapshot.state.west], ['SW-B', snapshot.state.east]] as const;
  return <details>
    <summary>Проверить состояние портов</summary>
    <p>Сравни VLAN на access-портах и списки разрешённых VLAN на обоих концах trunk. Это состояние модели, не проверка связи.</p>
    <ul>{profile.map(([label, value]) => {
      if (!value || typeof value !== 'object' || !('access' in value) || !('trunkAllowed' in value) ||
          typeof value.access !== 'number' || !Array.isArray(value.trunkAllowed)) return null;
      return <li key={label}>{label}: access VLAN {value.access}; trunk разрешает {value.trunkAllowed.join(', ') || 'ни одной VLAN'}</li>;
    })}</ul>
  </details>;
}

const traceFilters = [
  { label: 'Точка: отправитель', filter: { kind: 'observation-point', value: 'sender-nic' } },
  { label: 'Точка: вход шлюза', filter: { kind: 'observation-point', value: 'gateway-ingress' } },
  { label: 'MAC назначения: шлюз', filter: { kind: 'ethernet-destination', value: 'gateway-mac' } },
  { label: 'MAC назначения: отправитель', filter: { kind: 'ethernet-destination', value: 'sender-mac' } },
  { label: 'IPv4 назначения: получатель', filter: { kind: 'ipv4-destination', value: 'receiver-ipv4' } },
  { label: 'IPv4 назначения: отправитель', filter: { kind: 'ipv4-destination', value: 'sender-ipv4' } },
] as const;

function PacketTrace({ topology }: { readonly topology: LabScenario['topology'] }) {
  const [selected, setSelected] = useState('');
  const filter = traceFilters.find(f => f.filter.value === selected);
  const result = filter && readPacketLabFilteredTrace(topology, filter.filter);
  return <details>
    <summary>Фильтр учебного захвата</summary>
    <p>Фильтр читает готовый захват. Строка сравнения показывает тот же пакет повторно.</p>
    <label className="lab-field">Условие фильтра
      <select value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">Выберите условие</option>
        {traceFilters.map(f => <option key={f.filter.value} value={f.filter.value}>{f.label}</option>)}
      </select>
    </label>
    {result && <>
      <p role="status">Наблюдений: {result.observationCount} · Уникальных пакетов: {result.packetCount}</p>
      {result.rows.length ? <ul>{result.rows.map((row, i) =>
        <li key={row.ordinal}>#{i + 1}: {row.endpoint.nodeId === 'fixture-host' ? 'Отправитель' :
          row.ordinal === 3 ? 'Сравнение у шлюза' : 'Вход шлюза'} · MAC {row.ethernet.destination} · IPv4 {row.ipv4.destination}</li>)}</ul> :
        <p>По этому условию совпадений нет.</p>}
    </>}
  </details>;
}

function ReviewRun({ scenario, origin, navigationSpec }: {
  readonly scenario: LabScenario; readonly origin: StudioLabReviewProps['origin'];
  readonly navigationSpec: StudioLabReviewProps['navigationSpec'];
}) {
  const [registry] = useState(createAcademyPrototypeLabRegistry);
  const [practiceJournal] = useState(() => createStudioPracticeJournal({
    get length() { return window.localStorage.length; },
    key: i => window.localStorage.key(i),
    getItem: key => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  }, registry.inspectPractice));
  const confirmedReceipt = useRef(false);
  const opened = useRef<Open | undefined>(undefined);
  const mounted = useRef(true);
  const attempt = useRef<string | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<LabSnapshot>();
  const [observation, setObservation] = useState<LabObservation>();
  const [notice, setNotice] = useState('');
  const [extra, setExtra] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      opened.current?.session.close();
      opened.current = undefined;
    };
  }, []);
  const read = (current: Open) => {
    setSnapshot(current.session.snapshot());
    const result = current.session.check();
    setObservation(result);
    return result;
  };
  const withReceiptNotice = (current: Open, notice: string, passed: boolean) => {
    if (!passed) return notice;
    const saved = practiceJournal.record(current);
    if (!saved.ok) {
      // A failed confirmation may have followed a write; require a durable reset.
      confirmedReceipt.current ||= saved.reason === 'unconfirmed';
      return notice + ' Локальная запись не подтверждена.';
    }
    confirmedReceipt.current = true;
    return notice + ' Учебный результат записан локально, без зачёта.';
  };
  const acquire = () => {
    const descriptor = registry.list().find(({ scenario: candidate }) => selector(candidate) === selector(scenario));
    if (!descriptor || !attempt.current) throw new Error('Missing scenario identity');
    const current = registry.open({
      scenario: ref(descriptor.scenario), attemptId: attempt.current,
      expectedTopology: ref(descriptor.scenario.topology),
      clientCapabilities: descriptor.scenario.needs, navigation: { spec: navigationSpec, origin },
    });
    const previous = opened.current;
    opened.current = current;
    previous?.session.close();
    return read(current);
  };
  const start = () => {
    try {
      attempt.current = 'review-' + crypto.randomUUID();
      confirmedReceipt.current = false;
      acquire();
      setNotice('Попытка запущена в памяти этой вкладки.');
    } catch { setNotice('Не удалось запустить эту ревизию сценария.'); }
  };
  const reset = () => {
    const current = opened.current;
    if (!current) return;
    try {
      const cleared = practiceJournal.reset(current);
      if (!cleared.ok && confirmedReceipt.current) {
        setNotice('Сброс не выполнен: локальный журнал не подтвердил отзыв результата.');
        return;
      }
      if (current.mode === 'static') current.session.reset();
      else {
        const result = current.session.resetTopology();
        if (!result.ok && result.reason !== 'no-change') throw new Error('Stale review topology');
        if (result.ok) acquire();
      }
      if (opened.current) read(opened.current);
      confirmedReceipt.current = false;
      setExtra(undefined);
      setNotice('Сценарий сброшен. Прогресс уроков не изменён.' +
        (!cleared.ok ? ' Локальный журнал недоступен.' : ''));
    } catch { setNotice('Сброс не выполнен: ревизия уже изменилась.'); }
  };
  const runStatic = (makeAction: (current: LabSnapshot) => Readonly<Record<string, unknown>>) => {
    const current = opened.current;
    if (!current || current.mode !== 'static') return;
    try {
      const action = makeAction(current.session.snapshot());
      current.session.dispatch(action);
      const { passed } = read(current);
      if (scenario.id === PACKET_LAB_PROTOTYPE_REF.id && action.type === 'show') {
        setExtra(readPacketLabObservation(scenario.topology, action.packetId, action.step, action.port));
      }
      setNotice(withReceiptNotice(current, 'Состояние сценария обновлено.', passed));
    } catch { setNotice('Действие не принято. Состояние не изменилось.'); }
  };
  const runLinux = (line: string) => {
    const current = opened.current;
    if (!current || current.mode !== 'static' || scenario.id !== LINUX_LAB_REPORT_CONSOLE_REF.id) return;
    try {
      const before = current.session.snapshot().state.readConfirmed;
      const result = runLinuxLabCommand(current.session, line);
      const { passed } = read(current);
      if (result.status === 0 && before !== true && passed) {
        setNotice(withReceiptNotice(current, 'Чтение учебного отчёта подтверждено.', true));
      }
      return result;
    } catch { setNotice('Учебный терминал недоступен для этой попытки.'); }
  };
  const edit = (action: typeof builderChoices[number][1]) => {
    const current = opened.current;
    if (!current || current.mode !== 'builder') return;
    try {
      const result = current.session.edit(action);
      if (!result.ok) { setNotice('Соединение не принято: ' + result.reason); return; }
      const { passed } = acquire();
      if (opened.current) setNotice(withReceiptNotice(opened.current,
        'Схема обновлена до ревизии ' + result.revision.revision + '.', passed));
    } catch { setNotice('Не удалось открыть текущую ревизию схемы.'); }
  };
  const observe = async (cancel: boolean) => {
    const current = opened.current;
    if (!current || current.mode !== 'builder' || busy) return;
    setBusy(true);
    try {
      const pending = current.session.observe();
      if (cancel) acquire(); // Closes the previous and cancels its pending observation.
      const expected = opened.current;
      const result = await pending.done;
      if (!mounted.current || opened.current !== expected) return;
      setNotice(result.outcome === 'cancelled' ? 'Наблюдение отменено.' :
        result.outcome === 'succeeded' ? 'Условное наблюдение завершено.' : 'Наблюдение не завершилось.');
      setExtra(result.outcome === 'succeeded' ? pending.events().filter(frame => frame.kind === 'stdout') : undefined);
    } catch {
      if (mounted.current) setNotice('Наблюдение недоступно для этой ревизии.');
    } finally { if (mounted.current) setBusy(false); }
  };
  const builder = isBuilderScenario(scenario.id);
  return <>
    <div className="studio-review-task">
      <p className="mono-meta">{ACADEMY_LAB_GUIDE[scenario.kind].name}</p>
      <h3>{scenario.title}</h3>
      <p>{ACADEMY_LAB_GUIDE[scenario.kind].goal}</p>
    </div>
    <p className="mono-meta">Сценарий r{scenario.revision} · топология r{snapshot?.topologyRef.revision ?? scenario.topology.revision}</p>
    {!snapshot ? <button type="button" className="btn-primary" onClick={start}>Запустить сценарий</button> : <>
      {scenario.id === CODE_LAB_PROTOTYPE_REF.id && <ul>{getCodeLabPrototypeFixture().examples.map(example =>
        <li key={example.id}><code>{JSON.stringify(example.input)} → {JSON.stringify(example.output)}</code></li>)}</ul>}
      {scenario.id === CODE_LAB_INVENTORY_REF.id && <>
        <p>Выбери правило для списка включённых интерфейсов. Сравни значения: логическое false и строка "false" выглядят похоже, но это разные типы.</p>
        <ul aria-label="Входные данные и ожидаемые результаты">{getCodeInventoryFixture().examples.map(row =>
          <li key={row.id}><code>{row.name}: enabled={JSON.stringify(row.enabled)}</code> → {row.expected ?? 'не включать в список'}</li>)}</ul>
      </>}
      {scenario.id === PACKET_LAB_PROTOTYPE_REF.id && <PacketTrace key={snapshot.resetIndex} topology={scenario.topology} />}
      {scenario.id === NETWORK_CLI_TRUNK_REF.id && <>
        <TrunkReport snapshot={snapshot} />
        {opened.current?.mode === 'static' && <NetworkCliTerminal key={snapshot.resetIndex}
          session={opened.current.session} onCommand={() => {
            if (!opened.current) return;
            const { passed } = read(opened.current);
            setNotice(withReceiptNotice(opened.current, 'Настройка стенда обновлена.', passed));
          }} />}
      </>}
      {scenario.id === LINUX_LAB_REPORT_CONSOLE_REF.id && typeof snapshot.state.cwd === 'string' &&
        <LinuxLabConsole key={snapshot.attemptId + ':' + snapshot.resetIndex} cwd={snapshot.state.cwd} run={runLinux} />}
      {scenario.id === LINUX_LAB_TRAVERSAL_REF.id && <>
        <p>Пользователь знает имя файла, но открыть его не может. Определи, на каком участке пути не хватает разрешения.</p>
        <ol aria-label="Учебный путь и эффективные права">{LINUX_LAB_TRAVERSAL_ENTRIES.map(entry =>
          <li key={entry.id}><code>{entry.label}</code>: чтение {entry.read ? 'есть' : 'нет'}; проход {entry.search === null ? 'не применим к файлу' : entry.search ? 'есть' : 'нет'}.</li>)}</ol>
      </>}
      {scenario.id === CLOUD_LAB_ACCESS_REF.id && <>
        <p>Разреши веб-сегменту начинать обмен с сервисным. Остальные новые обмены запрети. Ответ на уже разрешённый обмен здесь не моделируется.</p>
        <ul aria-label="Модель доступа">{CLOUD_LAB_ACCESS_FLOWS.map(flow => {
          const values = snapshot.state.flows;
          const allowed = values !== null && typeof values === 'object' &&
            (values as Readonly<Record<string, unknown>>)[flow.id] === 'allow';
          return <li key={flow.id}><span>{flow.label}: {allowed ? 'разрешено' : 'запрещено'}.</span>{' '}
            <button type="button" className="btn-quiet btn-sm" aria-label={(allowed ? 'Запретить: ' : 'Разрешить: ') + flow.label}
              onClick={() => runStatic(current => ({ type: 'set-flow-access', flowId: flow.id, decision: allowed ? 'deny' : 'allow',
                expectedAccessRevision: current.state.accessRevision, expectedResetIndex: current.resetIndex }))}>
              {allowed ? 'Запретить' : 'Разрешить'}
            </button></li>;
        })}</ul>
      </>}
      <div className="lab-actions">
        {builder ? builderChoices.map(([label, action]) => <button key={action} type="button" className="btn-quiet btn-sm"
          disabled={busy} onClick={() => edit(action)}>{label}</button>) :
          (scenario.id === NETWORK_CLI_TRUNK_REF.id ? [] : staticChoices[scenario.id] ?? []).map(choice => <button key={choice.label} type="button" className="btn-quiet btn-sm"
            onClick={() => runStatic(choice.action)}>{choice.label}</button>)}
      </div>
      <div className="lab-actions">
        {builder && <>
          <button type="button" className="btn-quiet btn-sm" disabled={busy} onClick={() => void observe(false)}>Наблюдать схему</button>
          <button type="button" className="btn-quiet btn-sm" disabled={busy} onClick={() => void observe(true)}>Запустить и отменить наблюдение</button>
        </>}
        <button type="button" className="btn-quiet btn-sm" disabled={busy} onClick={reset}>Сбросить сценарий</button>
      </div>
      <ul aria-label="Цели сценария">{scenario.goals.map(goal => <li key={goal.id}>
        {observation?.goalIds.includes(goal.id) ? 'Выполнено: ' : 'Не выполнено: '}{goal.label}
      </li>)}</ul>
      <p data-review-result={observation?.passed ? 'pass' : 'incomplete'}>Цели {observation?.passed ? 'выполнены' : 'не выполнены'}. Без зачёта.</p>
      <details><summary>Состояние симуляции</summary><pre className="cli-output"><code>{JSON.stringify(snapshot.state, null, 2)}</code></pre></details>
      {extra !== undefined && <details open><summary>Условное наблюдение</summary>
        <pre className="cli-output"><code>{JSON.stringify(extra, null, 2)}</code></pre></details>}
    </>}
    <p role="status">{notice}</p>
  </>;
}

export function StudioLabReviewSlot(props: StudioLabReviewProps) {
  const { search, surface, practiceHref, returnHref, navigateExact } = props;
  const [catalog] = useState(() => createAcademyPrototypeLabRegistry().catalog());
  const available = catalog.flatMap(lab => lab.scenarios);
  const params = new URLSearchParams(search);
  const pins = params.getAll(REVIEW_KEY);
  const originValid = !params.has('academy-return') || Boolean(props.origin && returnHref);
  const selected = pins.length === 1 && originValid ? available.find(scenario => pin(scenario) === pins[0]) : undefined;
  const showScenario = (scenario: LabScenario) => navigateExact(selectionHref(practiceHref, scenario));

  return <section className="practice-shell" aria-labelledby="studio-lab-review-title" data-studio-review="local-only">
    <header className="practice-header">
      <div>
        <p className="editorial-kicker">Тестовый прототип · не основной сайт</p>
        <h2 id="studio-lab-review-title">Проверка лабораторий Studio</h2>
        <p className="studio-review-summary">Лаборатории: {catalog.length} · Сценарии: {available.length}.</p>
        <p>Только учебная симуляция. После обновления нужен новый запуск. Успешный результат может остаться в локальном журнале практики, но не попадает в прогресс и архив.</p>
      </div>
    </header>
    {pins.length > 0 && surface === 'practice' ? <>
      <button type="button" className="bridge-back" onClick={() => navigateExact(returnHref ?? practiceHref)}>
        {returnHref ? 'Вернуться к исходному уроку' : 'Вернуться к выбору сценария'}
      </button>
      {selected ? <ReviewRun key={search} scenario={selected} origin={props.origin} navigationSpec={props.navigationSpec} /> :
        <p role="alert">Эта версия сценария недоступна или ссылка возврата устарела. Ничего не запущено.</p>}
    </> : <ul className="studio-review-catalog" aria-label="Список лабораторий">
      {catalog.map(({ kind, name, goal, scenarios }) => {
        return <li key={kind}>
          <article className="studio-review-lab" aria-labelledby={'studio-review-' + kind}>
            <h3 id={'studio-review-' + kind}>{name}</h3>
            <p>{goal}</p>
            <ul className="studio-review-scenarios" aria-label={'Сценарии ' + name}>
              {scenarios.map(scenario => <li key={pin(scenario)}>
                <button type="button" className="btn-quiet" disabled={!practiceHref} onClick={() => showScenario(scenario)}>
                  {scenario.title}
                </button>
              </li>)}
            </ul>
          </article>
        </li>;
      })}
    </ul>}
  </section>;
}
