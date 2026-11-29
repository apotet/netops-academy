import { useEffect, useRef, useState } from 'react';
import type { StudioLabReviewProps } from './props.ts';
import type { LabObservation, LabScenario, LabSnapshot } from '../laboratories/core/index.ts';
import {
  CODE_LAB_PROTOTYPE_REF, PACKET_LAB_PROTOTYPE_REF, createAcademyPrototypeLabRegistry,
  getCodeLabPrototypeFixture, readPacketLabObservation,
} from '../laboratories/engines/index.ts';
import { builderChoices, isBuilderScenario, staticChoices } from './fixture-actions.ts';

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

function ReviewRun({ scenario, origin, navigationSpec }: {
  readonly scenario: LabScenario; readonly origin: StudioLabReviewProps['origin'];
  readonly navigationSpec: StudioLabReviewProps['navigationSpec'];
}) {
  const [registry] = useState(createAcademyPrototypeLabRegistry);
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
    setObservation(current.session.check());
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
    read(current);
  };
  const start = () => {
    try {
      attempt.current = 'review-' + crypto.randomUUID();
      acquire();
      setNotice('Попытка запущена в памяти этой вкладки.');
    } catch { setNotice('Не удалось запустить эту ревизию сценария.'); }
  };
  const reset = () => {
    const current = opened.current;
    if (!current) return;
    try {
      if (current.mode === 'static') current.session.reset();
      else {
        const result = current.session.resetTopology();
        if (!result.ok && result.reason !== 'no-change') throw new Error('Stale review topology');
        if (result.ok) acquire();
      }
      if (opened.current) read(opened.current);
      setExtra(undefined);
      setNotice('Сценарий сброшен. Прогресс уроков не изменён.');
    } catch { setNotice('Сброс не выполнен: ревизия уже изменилась.'); }
  };
  const runStatic = (makeAction: (current: LabSnapshot) => Readonly<Record<string, unknown>>) => {
    const current = opened.current;
    if (!current || current.mode !== 'static') return;
    try {
      const action = makeAction(current.session.snapshot());
      current.session.dispatch(action);
      read(current);
      if (scenario.id === PACKET_LAB_PROTOTYPE_REF.id && action.type === 'show') {
        setExtra(readPacketLabObservation(scenario.topology, action.packetId, action.step, action.port));
      }
      setNotice('Состояние сценария обновлено.');
    } catch { setNotice('Действие не принято. Состояние не изменилось.'); }
  };
  const edit = (action: typeof builderChoices[number][1]) => {
    const current = opened.current;
    if (!current || current.mode !== 'builder') return;
    try {
      const result = current.session.edit(action);
      if (!result.ok) { setNotice('Соединение не принято: ' + result.reason); return; }
      acquire();
      setNotice('Схема обновлена до ревизии ' + result.revision.revision + '.');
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
    <h3>{scenario.title}</h3>
    <p className="mono-meta">Сценарий r{scenario.revision} · топология r{snapshot?.topologyRef.revision ?? scenario.topology.revision}</p>
    {!snapshot ? <button type="button" className="btn-primary" onClick={start}>Запустить сценарий</button> : <>
      {scenario.id === CODE_LAB_PROTOTYPE_REF.id && <ul>{getCodeLabPrototypeFixture().examples.map(example =>
        <li key={example.id}><code>{JSON.stringify(example.input)} → {JSON.stringify(example.output)}</code></li>)}</ul>}
      <div className="lab-actions">
        {builder ? builderChoices.map(([label, action]) => <button key={action} type="button" className="btn-quiet btn-sm"
          disabled={busy} onClick={() => edit(action)}>{label}</button>) :
          (staticChoices[scenario.id] ?? []).map(choice => <button key={choice.label} type="button" className="btn-quiet btn-sm"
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
  const [available] = useState(() => createAcademyPrototypeLabRegistry().list().map(({ scenario }) => scenario));
  const [picked, setPicked] = useState('');
  const params = new URLSearchParams(search);
  const pins = params.getAll(REVIEW_KEY);
  const originValid = !params.has('academy-return') || Boolean(props.origin && returnHref);
  const selected = pins.length === 1 && originValid ? available.find(scenario => pin(scenario) === pins[0]) : undefined;
  const candidate = available.find(scenario => pin(scenario) === picked);

  return <section className="practice-shell" aria-labelledby="studio-lab-review-title" data-studio-review="local-only">
    <header className="practice-header">
      <div>
        <p className="editorial-kicker">Локальное превью · отключено в обычной сборке</p>
        <h2 id="studio-lab-review-title">Проверка лабораторий Studio</h2>
        <p>Учебная симуляция в памяти вкладки. После обновления нужен новый запуск. Результаты не попадают в прогресс и архив.</p>
      </div>
    </header>
    {pins.length > 0 && surface === 'practice' ? <>
      <button type="button" className="bridge-back" onClick={() => navigateExact(returnHref ?? practiceHref)}>
        {returnHref ? 'Вернуться к исходному уроку' : 'Вернуться к выбору сценария'}
      </button>
      {selected ? <ReviewRun key={search} scenario={selected} origin={props.origin} navigationSpec={props.navigationSpec} /> :
        <p role="alert">Эта версия сценария недоступна или ссылка возврата устарела. Ничего не запущено.</p>}
    </> : <div className="lab-form-row">
      <label className="lab-field">Учебный сценарий
        <select value={picked} onChange={event => setPicked(event.target.value)}>
          <option value="">Выберите сценарий</option>
          {available.map(scenario => <option key={pin(scenario)} value={pin(scenario)}>{scenario.title}</option>)}
        </select>
      </label>
      <button type="button" className="btn-quiet" disabled={!candidate}
        onClick={() => candidate && navigateExact(selectionHref(practiceHref, candidate))}>Открыть превью сценария</button>
    </div>}
  </section>;
}
