import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCheck,
  RotateCcw,
} from 'lucide-react';
import { useState } from 'react';
import {
  DEMO_PRACTICE,
  DEMO_PRACTICE_OBJECTIVES,
  type HonestMasteryStage,
} from '../demo/ipDemoModule';

export interface PracticeSectionProps {
  completedObjectiveIds: readonly string[];
  honestStage: HonestMasteryStage;
  returnLabel: string | null;
  onCompleteObjective: (objectiveId: string) => boolean;
  onResetObjectives: () => void;
  onReturnToOrigin: () => void;
  onOpenTextbookSection: (lessonId: string) => void;
  onOpenVerification: () => void;
}

const CLI_OUTPUTS: Record<'ip-addr' | 'ip-route' | 'ping', string> = {
  'ip-addr': `2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500
    inet 10.12.4.18/24 brd 10.12.4.255 scope global eth0`,
  'ip-route': `default via 10.12.5.1 dev eth0
10.12.4.0/24 dev eth0 proto kernel scope link src 10.12.4.18`,
  ping: `PING 10.12.5.1 (10.12.5.1) 56(84) bytes of data.
ping: connect: Network is unreachable`,
};

export function PracticeSection({
  completedObjectiveIds,
  honestStage,
  returnLabel,
  onCompleteObjective,
  onResetObjectives,
  onReturnToOrigin,
  onOpenTextbookSection,
  onOpenVerification,
}: PracticeSectionProps) {
  // Objective 1 state
  const [selectedPrefix, setSelectedPrefix] = useState<string>('/26');
  const [broadcastInput, setBroadcastInput] = useState<string>('');
  const [obj1Feedback, setObj1Feedback] = useState<string | null>(null);

  // Objective 2 state
  const [activeCli, setActiveCli] = useState<'ip-addr' | 'ip-route' | 'ping'>('ip-addr');
  const [diagnosisChoice, setDiagnosisChoice] = useState<string>('');
  const [obj2Feedback, setObj2Feedback] = useState<string | null>(null);

  // Objective 3 state
  const [routeChoice, setRouteChoice] = useState<string>('');
  const [obj3Feedback, setObj3Feedback] = useState<string | null>(null);

  const checkObj1 = () => {
    const clean = broadcastInput.trim();
    if (selectedPrefix === '/26' && clean === '192.168.40.63') {
      if (!onCompleteObjective('obj-subnet-split')) {
        setObj1Feedback('Ответ верный, но прогресс не сохранён.');
        return;
      }
      setObj1Feedback(
        'Верно: префикс /26 даёт 62 рабочих адреса (подходит для 50 хостов с минимальным запасом), а первая подсеть 192.168.40.0/26 завершается широковещательным адресом 192.168.40.63.',
      );
    } else {
      setObj1Feedback(
        'Проверьте шаг блока: для 50 узлов /27 (30 хостов) недостаточно, а /26 даёт блок размером 64 адреса от .0 до .63.',
      );
    }
  };

  const checkObj2 = () => {
    if (diagnosisChoice === 'mask-outside-subnet') {
      if (!onCompleteObjective('obj-gateway-mismatch')) {
        setObj2Feedback('Ответ верный, но прогресс не сохранён.');
        return;
      }
      setObj2Feedback(
        'Точно: при маске /24 локальная сеть хоста ограничена 10.12.4.0–10.12.4.255. Шлюз 10.12.5.1 лежит вне локального L2-сегмента, поэтому ядро не может доставить до него ARP.',
      );
    } else {
      setObj2Feedback(
        'Посмотрите вывод ip addr и ip route: интерфейс eth0 поднят (UP), но шлюз 10.12.5.1 не попадает в подсеть 10.12.4.0/24.',
      );
    }
  };

  const checkObj3 = () => {
    if (routeChoice === '10.20.4.64/26') {
      if (!onCompleteObjective('obj-route-lpm')) {
        setObj3Feedback('Ответ верный, но прогресс не сохранён.');
        return;
      }
      setObj3Feedback(
        'Верно: адрес 10.20.4.77 совпадает с /0, /16, /24 и /26 (диапазон .64–.127), но по правилу Longest Prefix Match побеждает наиболее специфичная маска 10.20.4.64/26.',
      );
    } else {
      setObj3Feedback(
        'Вспомните правило Longest Prefix Match: при совпадении нескольких префиксов маршрутизатор всегда выбирает запись с максимальной длиной маски.',
      );
    }
  };

  const isDone = (id: string) => completedObjectiveIds.includes(id);

  return (
    <div className="practice-page">
      <div className="context-bridge">
        <div className="context-bridge-left">
          <button type="button" className="bridge-back" onClick={onReturnToOrigin}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{returnLabel ?? 'Вернуться в учебник'}</span>
          </button>
          <span className="bridge-sep" aria-hidden="true">·</span>
          <span className="bridge-context">
            Стенд практики · {DEMO_PRACTICE.scenarioKey}
          </span>
        </div>

        <div className="context-bridge-right">
          <span className="mono-meta">
            Демонстрационный стенд ({DEMO_PRACTICE.runner}) · Выполнено задач:{' '}
            {completedObjectiveIds.length} из {DEMO_PRACTICE_OBJECTIVES.length} · Статус:{' '}
            {honestStage}
          </span>
        </div>
      </div>

      <div className="practice-shell">
        <header className="practice-header">
          <div>
            <p className="editorial-kicker">
              Самостоятельное пространство практики · Контракт Practice (revision {DEMO_PRACTICE.revision})
            </p>
            <h1>Инженерный стенд NET-05: подсети, шлюз и выбор маршрута</h1>
            <p className="practice-lead">
              Практика не дублируется внутри текста учебника: она подключается по контракту{' '}
              <code>runner: &apos;simulator&apos;</code> с явным перечнем проверяемых целей.
              Каждая выполненная задача напрямую передаёт доказательство в движок статуса.
            </p>
          </div>

          <div className="practice-header-actions">
            <button
              type="button"
              className="toolbar-btn"
              onClick={() => onOpenTextbookSection('demo-net05-l2')}
            >
              <BookOpen size={15} aria-hidden="true" />
              <span>Открыть § 5.2 (справка)</span>
            </button>
            <button
              type="button"
              className="toolbar-btn"
              disabled={completedObjectiveIds.length === 0}
              onClick={onResetObjectives}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Сбросить стенд</span>
            </button>
          </div>
        </header>

        <div className="lab-grid">
          {/* Task 01: Subnet Design */}
          <section className={`lab-card ${isDone('obj-subnet-split') ? 'is-complete' : ''}`}>
            <div className="lab-card-head">
              <span className="mono-meta">
                {DEMO_PRACTICE_OBJECTIVES[0].code} · {DEMO_PRACTICE_OBJECTIVES[0].id}
              </span>
              <span className="lab-state-label">
                {isDone('obj-subnet-split') ? 'Выполнено' : 'Ожидает решения'}
              </span>
            </div>
            <h2>{DEMO_PRACTICE_OBJECTIVES[0].title}</h2>
            <p>{DEMO_PRACTICE_OBJECTIVES[0].prompt}</p>

            <div className="lab-form-row">
              <label className="lab-field">
                <span>Выберите длину префикса</span>
                <select
                  value={selectedPrefix}
                  onChange={(event) => setSelectedPrefix(event.target.value)}
                >
                  <option value="/24">/24 (254 хоста)</option>
                  <option value="/25">/25 (126 хостов)</option>
                  <option value="/26">/26 (62 хоста)</option>
                  <option value="/27">/27 (30 хостов)</option>
                </select>
              </label>

              <label className="lab-field">
                <span>Широковещательный адрес первой подсети</span>
                <input
                  type="text"
                  placeholder="Например, 192.168.40.63"
                  value={broadcastInput}
                  onChange={(event) => setBroadcastInput(event.target.value)}
                />
              </label>
            </div>

            <div className="lab-actions">
              <button type="button" className="btn-primary btn-sm" onClick={checkObj1}>
                <Check size={15} aria-hidden="true" />
                <span>Проверить расчёт</span>
              </button>
              <button
                type="button"
                className="btn-quiet btn-sm"
                onClick={() => onOpenTextbookSection('demo-net05-l2')}
              >
                <span>Повторить § 5.2</span>
              </button>
            </div>

            {obj1Feedback && <p className="lab-feedback">{obj1Feedback}</p>}
          </section>

          {/* Task 02: Linux Gateway Diagnostics */}
          <section className={`lab-card ${isDone('obj-gateway-mismatch') ? 'is-complete' : ''}`}>
            <div className="lab-card-head">
              <span className="mono-meta">
                {DEMO_PRACTICE_OBJECTIVES[1].code} · {DEMO_PRACTICE_OBJECTIVES[1].id}
              </span>
              <span className="lab-state-label">
                {isDone('obj-gateway-mismatch') ? 'Выполнено' : 'Ожидает решения'}
              </span>
            </div>
            <h2>{DEMO_PRACTICE_OBJECTIVES[1].title}</h2>
            <p>{DEMO_PRACTICE_OBJECTIVES[1].prompt}</p>

            <div className="cli-tabs" role="group" aria-label="Диагностические команды узла">
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={activeCli === 'ip-addr'}
                onClick={() => setActiveCli('ip-addr')}
              >
                ip -br addr
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={activeCli === 'ip-route'}
                onClick={() => setActiveCli('ip-route')}
              >
                ip route
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={activeCli === 'ping'}
                onClick={() => setActiveCli('ping')}
              >
                ping 10.12.5.1
              </button>
            </div>

            <pre className="cli-output">
              <code>{CLI_OUTPUTS[activeCli]}</code>
            </pre>

            <fieldset className="lab-radio-group">
              <legend>Причина отказа связности:</legend>
              <label className="radio-option">
                <input
                  type="radio"
                  name="diag-obj2"
                  value="link-down"
                  checked={diagnosisChoice === 'link-down'}
                  onChange={(event) => setDiagnosisChoice(event.target.value)}
                />
                <span>Физический интерфейс eth0 выключен администратором</span>
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="diag-obj2"
                  value="mask-outside-subnet"
                  checked={diagnosisChoice === 'mask-outside-subnet'}
                  onChange={(event) => setDiagnosisChoice(event.target.value)}
                />
                <span>Шлюз 10.12.5.1 находится вне подсети 10.12.4.0/24 (ошибка маски или адреса шлюза)</span>
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="diag-obj2"
                  value="mtu-drop"
                  checked={diagnosisChoice === 'mtu-drop'}
                  onChange={(event) => setDiagnosisChoice(event.target.value)}
                />
                <span>Слишком маленький MTU на интерфейсе блокирует ICMP</span>
              </label>
            </fieldset>

            <div className="lab-actions">
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={!diagnosisChoice}
                onClick={checkObj2}
              >
                <Check size={15} aria-hidden="true" />
                <span>Подтвердить диагноз</span>
              </button>
              <button
                type="button"
                className="btn-quiet btn-sm"
                onClick={() => onOpenTextbookSection('demo-net05-l1')}
              >
                <span>Повторить § 5.1</span>
              </button>
            </div>

            {obj2Feedback && <p className="lab-feedback">{obj2Feedback}</p>}
          </section>

          {/* Task 03: Longest Prefix Match */}
          <section className={`lab-card ${isDone('obj-route-lpm') ? 'is-complete' : ''}`}>
            <div className="lab-card-head">
              <span className="mono-meta">
                {DEMO_PRACTICE_OBJECTIVES[2].code} · {DEMO_PRACTICE_OBJECTIVES[2].id}
              </span>
              <span className="lab-state-label">
                {isDone('obj-route-lpm') ? 'Выполнено' : 'Ожидает решения'}
              </span>
            </div>
            <h2>{DEMO_PRACTICE_OBJECTIVES[2].title}</h2>
            <p>{DEMO_PRACTICE_OBJECTIVES[2].prompt}</p>

            <div className="route-table-wrap">
              <table className="route-table">
                <thead>
                  <tr>
                    <th>Префикс</th>
                    <th>Следующий хоп</th>
                    <th>Интерфейс</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>0.0.0.0/0</td>
                    <td>198.51.100.1</td>
                    <td>wan0</td>
                  </tr>
                  <tr>
                    <td>10.20.0.0/16</td>
                    <td>172.16.0.2</td>
                    <td>core0</td>
                  </tr>
                  <tr>
                    <td>10.20.4.0/24</td>
                    <td>172.16.0.14</td>
                    <td>dist1</td>
                  </tr>
                  <tr>
                    <td>10.20.4.64/26</td>
                    <td>172.16.0.30</td>
                    <td>vlan42</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="route-choices segmented" role="group" aria-label="Выбор маршрута для 10.20.4.77">
              {['0.0.0.0/0', '10.20.0.0/16', '10.20.4.0/24', '10.20.4.64/26'].map((prefix) => (
                <button
                  key={prefix}
                  type="button"
                  className="segmented-btn"
                  aria-pressed={routeChoice === prefix}
                  onClick={() => setRouteChoice(prefix)}
                >
                  {prefix}
                </button>
              ))}
            </div>

            <div className="lab-actions">
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={!routeChoice}
                onClick={checkObj3}
              >
                <Check size={15} aria-hidden="true" />
                <span>Проверить выбор маршрута</span>
              </button>
            </div>

            {obj3Feedback && <p className="lab-feedback">{obj3Feedback}</p>}
          </section>
        </div>

        <footer className="practice-next-bar">
          <div>
            <strong>Следующий шаг подтверждения</strong>
            <p>
              После выполнения стенда пройдите контрольную проверку из пяти вопросов — только
              совокупность изученных параграфов, стенда и теста переводит модуль в статус
              «Подтверждено».
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={onOpenVerification}>
            <ClipboardCheck size={16} aria-hidden="true" />
            <span>Перейти к проверке знаний</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </div>
  );
}
