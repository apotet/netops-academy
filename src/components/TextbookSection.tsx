import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';
import subnetPlateImg from '../assets/subnet-plate.jpg';
import {
  DEMO_LESSONS,
  type DemoLessonSection,
  type HonestMasteryStage,
} from '../demo/ipDemoModule';
import { SubnetWorkbench } from './SubnetWorkbench';

export interface TextbookSectionProps {
  activeLessonId: string;
  readLessonIds: readonly string[];
  honestStage: HonestMasteryStage;
  returnLabel: string | null;
  onSelectLesson: (id: string) => void;
  onToggleLessonRead: (id: string) => void;
  onReturnToOrigin: () => void;
  onOpenPractice: () => void;
  onOpenVerification: () => void;
}

export function TextbookSection({
  activeLessonId,
  readLessonIds,
  honestStage,
  returnLabel,
  onSelectLesson,
  onToggleLessonRead,
  onReturnToOrigin,
  onOpenPractice,
  onOpenVerification,
}: TextbookSectionProps) {
  const [depth, setDepth] = useState<'plain' | 'engineering'>('plain');
  const [plateFailed, setPlateFailed] = useState(false);
  const [mobileNotesOpen, setMobileNotesOpen] = useState(false);

  const activeIdx = Math.max(
    0,
    DEMO_LESSONS.findIndex((item) => item.id === activeLessonId),
  );
  const lesson: DemoLessonSection = DEMO_LESSONS[activeIdx] ?? DEMO_LESSONS[0];
  const prevLesson = activeIdx > 0 ? DEMO_LESSONS[activeIdx - 1] : null;
  const nextLesson = activeIdx < DEMO_LESSONS.length - 1 ? DEMO_LESSONS[activeIdx + 1] : null;
  const isRead = readLessonIds.includes(lesson.id);

  const paragraphs =
    depth === 'plain' ? lesson.plainParagraphs : lesson.engineeringParagraphs;

  return (
    <div className="textbook-page">
      {/* Context Return Bridge & Honest Stage Banner */}
      <div className="context-bridge">
        <div className="context-bridge-left">
          <button type="button" className="bridge-back" onClick={onReturnToOrigin}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{returnLabel ?? 'Вернуться на карту компетенций'}</span>
          </button>
          <span className="bridge-sep" aria-hidden="true">·</span>
          <span className="bridge-context">
            Глава NET-05 · IP-адресация · {lesson.sectionCode}
          </span>
        </div>

        <div className="context-bridge-right">
          <span className="mono-meta">
            Демонстрационный образец формата · Статус: {honestStage} ({readLessonIds.length} из{' '}
            {DEMO_LESSONS.length} параграфов)
          </span>
        </div>
      </div>

      {/* Asymmetric Editorial Reading Layout (TOC Rail + Main Prose + Tufte Margin Rail) */}
      <div className="textbook-layout">
        {/* Left Chapter Contents Rail */}
        <aside className="textbook-toc" aria-label="Оглавление главы NET-05">
          <div className="toc-head">
            <span className="mono-meta">NET-05 · Образец главы</span>
            <h2>IP-адресация</h2>
            <p>
              Изолированный образец редакционного формата. Реальный каталог этапа 1 остаётся
              пустым до выборочной миграции тем.
            </p>
          </div>

          <figure className="toc-figure">
            <div className="toc-plate">
              {!plateFailed ? (
                <img
                  src={subnetPlateImg}
                  alt="Гравюра иерархического деления адресного пространства"
                  referrerPolicy="no-referrer"
                  onError={() => setPlateFailed(true)}
                />
              ) : (
                <div className="toc-plate-fallback">
                  <BookOpen size={24} aria-hidden="true" />
                </div>
              )}
            </div>
            <figcaption className="editorial-caption">
              Илл. 5.1 — Геометрия вложенных префиксов CIDR.
            </figcaption>
          </figure>

          <nav className="toc-list" aria-label="Параграфы главы">
            {DEMO_LESSONS.map((item) => {
              const active = item.id === lesson.id;
              const done = readLessonIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`toc-item ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'location' : undefined}
                  onClick={() => onSelectLesson(item.id)}
                >
                  <span className="toc-item-code">{item.sectionCode}</span>
                  <span className="toc-item-title">{item.shortTitle}</span>
                  <span className="toc-item-state">
                    {done ? 'Изучено' : item.readingTime}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="toc-transitions">
            <span className="mono-meta">Связанные пространства</span>
            <button type="button" className="toc-action-btn" onClick={onOpenPractice}>
              <Terminal size={15} aria-hidden="true" />
              <span>Открыть практику NET-05</span>
            </button>
            <button type="button" className="toc-action-btn" onClick={onOpenVerification}>
              <ClipboardCheck size={15} aria-hidden="true" />
              <span>Перейти к проверке (5 вопросов)</span>
            </button>
          </div>
        </aside>

        {/* Center Main Prose Column (68ch reading measure) */}
        <article className="textbook-article">
          <header className="article-header">
            <div className="article-meta-row">
              <span className="mono-meta">
                {lesson.sectionCode} · {lesson.readingTime} · contentKey: {lesson.contentKey}
              </span>

              <div className="segmented" role="group" aria-label="Уровень глубины изложения">
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={depth === 'plain'}
                  onClick={() => setDepth('plain')}
                >
                  Базовое объяснение
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={depth === 'engineering'}
                  onClick={() => setDepth('engineering')}
                >
                  Инженерная глубина
                </button>
              </div>
            </div>

            <h1 className="article-title">{lesson.title}</h1>
            <p className="article-lead">{lesson.lead}</p>
          </header>

          <blockquote className="editorial-quote">{lesson.pullQuote}</blockquote>

          <div className="article-prose">
            {paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          {lesson.showSubnetWorkbench && (
            <div className="article-workbench-wrap">
              <SubnetWorkbench />
            </div>
          )}

          <div className="editorial-rule-box">
            <span className="mono-meta">Инженерное правило практики</span>
            <p>{lesson.practicalRule}</p>
          </div>

          {/* Mobile Collapsible Margin Notes */}
          <div className="mobile-margin-notes">
            <button
              type="button"
              className="mobile-notes-toggle"
              aria-expanded={mobileNotesOpen}
              onClick={() => setMobileNotesOpen((prev) => !prev)}
            >
              <span>Заметки на полях ({lesson.marginNotes.length})</span>
              <ChevronDown
                size={16}
                className={mobileNotesOpen ? 'rotate-180' : ''}
                aria-hidden="true"
              />
            </button>
            {mobileNotesOpen && (
              <div className="mobile-notes-content">
                {lesson.marginNotes.map((note) => (
                  <div key={note.label} className="margin-note">
                    <strong>{note.label}</strong>
                    <p>{note.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Page-Turn Footer */}
          <footer className="article-footer">
            <button
              type="button"
              className="toolbar-btn"
              disabled={!prevLesson}
              onClick={() => prevLesson && onSelectLesson(prevLesson.id)}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>{prevLesson ? prevLesson.sectionCode : 'Начало главы'}</span>
            </button>

            <button
              type="button"
              className={`toolbar-btn ${isRead ? 'is-confirmed' : ''}`}
              aria-pressed={isRead}
              onClick={() => onToggleLessonRead(lesson.id)}
            >
              <Check size={15} aria-hidden="true" />
              <span>{isRead ? 'Параграф изучен' : 'Отметить изученным'}</span>
            </button>

            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                if (!isRead) onToggleLessonRead(lesson.id);
                if (nextLesson) onSelectLesson(nextLesson.id);
                else onOpenPractice();
              }}
            >
              <span>
                {nextLesson ? `${nextLesson.sectionCode} · ${nextLesson.shortTitle}` : 'Перейти к стенду'}
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </footer>
        </article>

        {/* Right Tufte Margin Rail (Desktop) */}
        <aside className="textbook-margin" aria-label="Заметки на полях">
          <div className="margin-block">
            <span className="mono-meta">Заметки на полях</span>
            {lesson.marginNotes.map((note, idx) => (
              <div key={note.label} className="margin-note">
                <strong>
                  {idx + 1}. {note.label}
                </strong>
                <p>{note.text}</p>
              </div>
            ))}
          </div>

          <div className="margin-block">
            <span className="mono-meta">Переход без потери контекста</span>
            <p className="margin-hint">
              Закладка на текущем параграфе сохраняется при переходе к стенду практики или
              проверке знаний.
            </p>
            <button type="button" className="btn-quiet btn-sm" onClick={onOpenPractice}>
              <span>Проверить на стенде</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
