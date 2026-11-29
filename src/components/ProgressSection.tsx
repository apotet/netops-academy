import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import { EMPTY_CATALOG, EMPTY_PROGRESS } from '../contracts/index.ts';
import {
  DEMO_ASSESSMENT,
  DEMO_ASSESSMENT_QUESTIONS,
  DEMO_LESSONS,
  DEMO_PRACTICE_OBJECTIVES,
  type DemoSessionEvidence,
  type HonestMasteryStage,
} from '../demo/ipDemoModule';
import { ACADEMY_NODES } from '../topology';

export interface ProgressSectionProps {
  session: DemoSessionEvidence;
  honestStage: HonestMasteryStage;
  contractStatus: 'not-started' | 'in-progress' | 'completed';
  correctCount: number;
  assessmentPassed: boolean;
  returnLabel: string | null;
  onAnswerQuestion: (questionId: string, optionIndex: number) => void;
  onSubmitAssessment: () => void;
  onResetAssessment: () => void;
  onApplyCleanStart: () => void;
  onApplyDemoPreset: () => void;
  legacyArchive: boolean;
  exportNotice: string;
  onExportProgress: () => void;
  onReturnToOrigin: () => void;
  onOpenTextbookSection: (lessonId: string) => void;
  onOpenPractice: () => void;
  onSelectDirectionOnMap: (directionId: string) => void;
}

export function ProgressSection({
  session,
  honestStage,
  contractStatus,
  correctCount,
  assessmentPassed,
  returnLabel,
  onAnswerQuestion,
  onSubmitAssessment,
  onResetAssessment,
  onApplyCleanStart,
  onApplyDemoPreset,
  legacyArchive,
  exportNotice,
  onExportProgress,
  onReturnToOrigin,
  onOpenTextbookSection,
  onOpenPractice,
  onSelectDirectionOnMap,
}: ProgressSectionProps) {
  const answeredCount = Object.keys(session.assessmentAnswers).length;
  const allAnswered = answeredCount === DEMO_ASSESSMENT_QUESTIONS.length;

  return (
    <div className="progress-page">
      <div className="context-bridge">
        <div className="context-bridge-left">
          <button type="button" className="bridge-back" onClick={onReturnToOrigin}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{returnLabel ?? 'Вернуться на карту компетенций'}</span>
          </button>
          <span className="bridge-sep" aria-hidden="true">·</span>
          <span className="bridge-context">Проверка знаний и честный реестр прогресса</span>
        </div>

        <div className="context-bridge-right">
          <span className="mono-meta">
            Без выдуманных процентов · Вычисление по контракту moduleStatus()
          </span>
        </div>
      </div>

      <div className="progress-shell">
        {/* Top Two-Column Evidence Summary */}
        <section className="ledger-grid" aria-label="Сводка состояния каталога и сессии">
          <div className="ledger-card">
            <span className="mono-meta">Реальный каталог этапа 1 · EMPTY_CATALOG</span>
            <h2>Опубликованный учебный каталог</h2>
            <p>
              Производственный каталог намеренно пуст: уроки и вопросы старого NetOps не
              импортируются массово, а подключаются по одной проверенной теме через
              <code>validateCatalog()</code>.
            </p>
            <dl className="ledger-facts">
              <div>
                <dt>Подключено курсов</dt>
                <dd>{EMPTY_CATALOG.courses.length}</dd>
              </div>
              <div>
                <dt>Подключено стендов</dt>
                <dd>{EMPTY_CATALOG.practices.length}</dd>
              </div>
              <div>
                <dt>Подключено аттестаций</dt>
                <dd>{EMPTY_CATALOG.assessments.length}</dd>
              </div>
              <div>
                <dt>Записей прогресса</dt>
                <dd>{EMPTY_PROGRESS.modules.length}</dd>
              </div>
            </dl>
          </div>

          <div className="ledger-card">
            <div className="ledger-card-top">
              <span className="mono-meta">
                Локальная демонстрационная сессия · NET-05
                {session.isSimulatedPreset ? ' · Заполнен демо-пример' : ' · Ваши действия'}
              </span>
              <div className="segmented" role="group" aria-label="Режим демонстрационной сессии">
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={!session.isSimulatedPreset}
                  onClick={onApplyCleanStart}
                >
                  {session.isSimulatedPreset ? 'Вернуться к своим действиям' : 'Чистый старт'}
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={session.isSimulatedPreset}
                  onClick={onApplyDemoPreset}
                >
                  Демо-пример
                </button>
              </div>
            </div>

            <h2>Статус образца NET-05: {honestStage}</h2>
            <p>
              Контракт <code>moduleStatus()</code> возвращает <code>{contractStatus}</code>.
              Статус «Подтверждено» присваивается только при совпадении ревизий всех трёх
              доказательств: параграфов, стенда и аттестации.
            </p>

            <dl className="ledger-facts">
              <div>
                <dt>Параграфы учебника</dt>
                <dd>
                  {session.readLessonIds.length} из {DEMO_LESSONS.length}
                </dd>
              </div>
              <div>
                <dt>Задачи стенда</dt>
                <dd>
                  {session.completedObjectiveIds.length} из {DEMO_PRACTICE_OBJECTIVES.length}
                </dd>
              </div>
              <div>
                <dt>Контрольная проверка</dt>
                <dd>
                  {session.assessmentSubmitted
                    ? `${correctCount} из ${DEMO_ASSESSMENT_QUESTIONS.length} (${assessmentPassed ? 'зачёт' : 'нужно ≥ 4'})`
                    : 'Не пройдена'}
                </dd>
              </div>
              <div>
                <dt>Режим хранения</dt>
                <dd>Только этот браузер</dd>
              </div>
            </dl>

            {legacyArchive && (
              <p>Предыдущий IP-прогресс сохранён в архиве. В новый журнал допускается только совместимый черновик ответов, без зачёта.</p>
            )}
            <div className="slot-actions">
              <button type="button" className="toolbar-btn" onClick={onExportProgress}>
                Скачать архив журнала
              </button>
              {exportNotice && <p role="status">{exportNotice}</p>}
              <button
                type="button"
                className="toolbar-btn"
                onClick={() => onOpenTextbookSection('demo-net05-l1')}
              >
                <BookOpen size={15} aria-hidden="true" />
                <span>Открыть учебник</span>
              </button>
              <button type="button" className="toolbar-btn" onClick={onOpenPractice}>
                <Terminal size={15} aria-hidden="true" />
                <span>Открыть стенд</span>
              </button>
            </div>
          </div>
        </section>

        {/* Knowledge Verification Sheet (5 Distinct Questions per Contract) */}
        <section className="assessment-section" aria-labelledby="assessment-heading">
          <div className="section-head">
            <div>
              <p className="editorial-kicker">
                Демонстрационная проверка · Контракт Assessment (минимум 5 разных вопросов, порог{' '}
                {DEMO_ASSESSMENT.passingCorrect} из {DEMO_ASSESSMENT_QUESTIONS.length})
              </p>
              <h2 id="assessment-heading" className="section-title">
                Контрольный лист NET-05 · IP-адресация
              </h2>
            </div>

            {session.assessmentSubmitted && (
              <button type="button" className="toolbar-btn" onClick={onResetAssessment}>
                <RotateCcw size={15} aria-hidden="true" />
                <span>Пройти заново</span>
              </button>
            )}
          </div>

          <div className="question-list">
            {DEMO_ASSESSMENT_QUESTIONS.map((question, qIndex) => {
              const picked = session.assessmentAnswers[question.id];
              const isCorrect = session.assessmentSubmitted && picked === question.correctIndex;
              const isWrong = session.assessmentSubmitted && picked !== question.correctIndex;

              return (
                <article
                  key={question.id}
                  className={`question-card ${isCorrect ? 'is-correct' : ''} ${isWrong ? 'is-wrong' : ''}`}
                >
                  <div className="question-head">
                    <span className="mono-meta">
                      Вопрос 0{qIndex + 1} · {question.id}
                    </span>
                    {session.assessmentSubmitted && (
                      <span className="question-verdict">
                        {isCorrect ? 'Верно' : 'Требует повторения'}
                      </span>
                    )}
                  </div>

                  <h3>{question.prompt}</h3>

                  <div className="question-options">
                    {question.options.map((option, optIndex) => (
                      <label
                        key={option}
                        className={`option-row ${picked === optIndex ? 'is-picked' : ''}`}
                      >
                        <input
                          type="radio"
                          name={question.id}
                          checked={picked === optIndex}
                          disabled={session.assessmentSubmitted}
                          onChange={() => onAnswerQuestion(question.id, optIndex)}
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </div>

                  {session.assessmentSubmitted && (
                    <div className="question-rationale">
                      <p>{question.explanation}</p>
                      {isWrong && (
                        <button
                          type="button"
                          className="btn-quiet btn-sm"
                          onClick={() => onOpenTextbookSection(question.sectionId)}
                        >
                          <span>Повторить соответствующий параграф</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <div className="assessment-submit-bar">
            <span className="mono-meta">
              Отвечено: {answeredCount} из {DEMO_ASSESSMENT_QUESTIONS.length}
              {session.assessmentSubmitted &&
                ` · Результат: ${correctCount} из ${DEMO_ASSESSMENT_QUESTIONS.length} (${assessmentPassed ? 'порог 4/5 выполнен' : 'порог 4/5 не достигнут'})`}
            </span>

            {!session.assessmentSubmitted && (
              <button
                type="button"
                className="btn-primary"
                disabled={!allAnswered}
                onClick={onSubmitAssessment}
              >
                <Check size={16} aria-hidden="true" />
                <span>Зафиксировать ответы</span>
              </button>
            )}
          </div>
        </section>

        {/* Modular Connection Registry for All 18 Topology Directions */}
        <section className="registry-section" aria-labelledby="registry-heading">
          <div className="section-head">
            <div>
              <p className="editorial-kicker">Архитектура выборочной миграции</p>
              <h2 id="registry-heading" className="section-title">
                Реестр модульных точек подключения (18 направлений)
              </h2>
            </div>
          </div>

          <div className="registry-table-wrap">
            <table className="registry-table">
              <thead>
                <tr>
                  <th>Код</th>
                  <th>Направление</th>
                  <th>Контракт каталога</th>
                  <th>Статус подключения</th>
                  <th>Действие</th>
                </tr>
              </thead>
              <tbody>
                {ACADEMY_NODES.map((item) => {
                  const isDemo = item.id === 'ip-addressing';
                  return (
                    <tr key={item.id}>
                      <td className="mono-cell">{item.code}</td>
                      <td>
                        <strong>{item.title}</strong>
                        <span className="registry-sub">{item.tierLabel}</span>
                      </td>
                      <td className="mono-cell">directionId: {item.id}</td>
                      <td>
                        {isDemo
                          ? `Каталог пуст · Доступен демо-образец (${honestStage})`
                          : 'Слот готов · Ожидает выборочной миграции'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-quiet btn-sm"
                          onClick={() => onSelectDirectionOnMap(item.id)}
                        >
                          <span>На карте</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
