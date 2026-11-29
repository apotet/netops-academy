import { ArrowRight, BookOpen, Compass, Layers } from 'lucide-react';
import { useState } from 'react';
import frontispieceImg from '../assets/editorial-frontispiece.jpg';
import { EMPTY_CATALOG } from '../contracts/index.ts';
import {
  ACADEMY_NODES,
  CAREER_CATEGORIES,
  CAREER_ROLES,
} from '../topology';
import type { HonestMasteryStage } from '../demo/ipDemoModule';

export interface OverviewSectionProps {
  activeRoleId: string | null;
  demoStage: HonestMasteryStage;
  readLessonsCount: number;
  onOpenMap: (roleId?: string) => void;
  onOpenTextbook: () => void;
  onOpenPractice: () => void;
  onOpenProgress: () => void;
}

export function OverviewSection({
  activeRoleId,
  demoStage,
  readLessonsCount,
  onOpenMap,
  onOpenTextbook,
  onOpenPractice,
  onOpenProgress,
}: OverviewSectionProps) {
  const [heroFailed, setHeroFailed] = useState(false);

  const structuredCount = ACADEMY_NODES.filter((n) => n.tier !== 'crosscutting').length;
  const crosscuttingCount = ACADEMY_NODES.filter((n) => n.tier === 'crosscutting').length;
  const activeRole = CAREER_ROLES.find((r) => r.id === activeRoleId);

  return (
    <div className="overview-page">
      <section className="overview-hero">
        <div className="overview-hero-copy">
          <p className="editorial-kicker">
            Инженерная образовательная платформа · Сетевые технологии и инфраструктура
          </p>

          <h1 className="overview-title">
            Спокойная система профессионального роста инженера
          </h1>

          <p className="overview-lead">
            NetOps Academy объединяет нелинейную топологию компетенций, честные границы
            карьерной эволюции, редакционный учебник, инженерные стенды и подтверждение
            навыков по проверяемым фактам — без выдуманных процентов и визуального шума.
          </p>

          <div className="overview-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => onOpenMap(activeRoleId ?? undefined)}
            >
              <span>
                {activeRole
                  ? `Продолжить маршрут: ${activeRole.shortTitle}`
                  : 'Открыть карту компетенций'}
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>

            <button type="button" className="btn-quiet" onClick={onOpenTextbook}>
              <BookOpen size={16} aria-hidden="true" />
              <span>Открыть демонстрационную главу NET-05</span>
            </button>
          </div>

          <p className="overview-honesty-note">
            Этап 1 · Опубликованный каталог курсов пуст ({EMPTY_CATALOG.courses.length} курсов).
            Для проверки связки «Карта → Учебник → Практика → Проверка» доступен изолированный
            демонстрационный образец темы <strong>NET-05 · IP-адресация</strong>.
            {readLessonsCount > 0 && (
              <>
                {' '}Текущий статус в демо-сессии: <strong>{demoStage}</strong>.
              </>
            )}
          </p>
        </div>

        <figure className="overview-figure">
          <div className="overview-plate">
            {!heroFailed ? (
              <img
                src={frontispieceImg}
                alt="Архитектурный чертёж многоуровневой топологии сетевых компетенций"
                referrerPolicy="no-referrer"
                onError={() => setHeroFailed(true)}
                className="overview-plate-img"
              />
            ) : (
              <div className="overview-plate-fallback">
                <Layers size={36} aria-hidden="true" />
                <span>Топология инженерных компетенций · 18 направлений</span>
              </div>
            )}
          </div>
          <figcaption className="editorial-caption">
            Илл. 01 — Многослойная геометрия инженерной подготовки: от физического уровня
            и Linux до облачных, автоматизированных и промышленных сред.
          </figcaption>
        </figure>
      </section>

      <section className="overview-index" aria-label="Структура платформы">
        <div className="overview-index-item">
          <span className="index-figure">18</span>
          <h2>Направлений топологии</h2>
          <p>
            {structuredCount} тем в четырёх структурных уровнях и {crosscuttingCount} сквозные
            дисциплины — безопасность (SEC-X) и диагностика (OPS-X) на каждом этапе.
          </p>
        </div>

        <div className="overview-index-item">
          <span className="index-figure">9</span>
          <h2>Ролей эволюции</h2>
          <p>
            Базовая профессия сетевого инженера, две ветки роста, две специализации и четыре
            смежные IT-роли с честным указанием вне-сетевых требований.
          </p>
        </div>

        <div className="overview-index-item">
          <span className="index-figure">4</span>
          <h2>Честных состояния</h2>
          <p>
            Не начато, изучено, практика и подтверждено. Прогресс выводится только из
            совпадающих ревизий уроков, стенда и аттестации без вымышленных процентов.
          </p>
        </div>

        <div className="overview-index-item">
          <span className="index-figure">01</span>
          <h2>Выборочная миграция</h2>
          <p>
            Старые уроки и банк вопросов не копируются массово. Каждая тема карты имеет
            модульную точку подключения через валидируемый контракт каталога.
          </p>
        </div>
      </section>

      <section className="overview-roles" aria-labelledby="overview-roles-heading">
        <div className="section-head">
          <div>
            <p className="editorial-kicker">Выбор персональной траектории</p>
            <h2 id="overview-roles-heading" className="section-title">
              Перейти на карту с фокусом на роль
            </h2>
          </div>
          <button type="button" className="btn-quiet" onClick={() => onOpenMap()}>
            <Compass size={16} aria-hidden="true" />
            <span>Смотреть все 18 направлений</span>
          </button>
        </div>

        <div className="overview-role-groups">
          {CAREER_CATEGORIES.map((category) => (
            <div key={category.id} className="role-group-column">
              <div className="role-group-header">
                <h3>{category.title}</h3>
                <p>{category.subtitle}</p>
              </div>
              <div className="role-list">
                {CAREER_ROLES.filter((role) => role.category === category.id).map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    className={`role-row ${activeRoleId === role.id ? 'is-active' : ''}`}
                    onClick={() => onOpenMap(role.id)}
                  >
                    <span className="role-row-main">
                      <span className="mono-meta">
                        {role.code} · {role.criticalNodeIds.length} критичных направлений
                      </span>
                      <strong>{role.title}</strong>
                      <span className="role-row-tagline">{role.tagline}</span>
                    </span>
                    <ArrowRight size={16} className="role-row-arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="overview-workflow" aria-labelledby="overview-workflow-heading">
        <div className="section-head">
          <div>
            <p className="editorial-kicker">Единый учебный цикл с сохранением контекста</p>
            <h2 id="overview-workflow-heading" className="section-title">
              Четыре связанных пространства Академии
            </h2>
          </div>
        </div>

        <div className="workflow-grid">
          <button type="button" className="workflow-step" onClick={() => onOpenMap()}>
            <span className="mono-meta">01 · Ориентация</span>
            <h3>Карта и роли</h3>
            <p>
              Выбирайте направление или профессию, включайте сквозные слои безопасности и
              диагностики и переходите к материалам без потери маршрута.
            </p>
          </button>

          <button type="button" className="workflow-step" onClick={onOpenTextbook}>
            <span className="mono-meta">02 · Осмысление</span>
            <h3>Редакционный учебник</h3>
            <p>
              Спокойная колонка чтения с заметками на полях, переключателем базового и
              инженерного уровня глубины и встроенной интерактивной схемой.
            </p>
          </button>

          <button type="button" className="workflow-step" onClick={onOpenPractice}>
            <span className="mono-meta">03 · Действие</span>
            <h3>Инженерная практика</h3>
            <p>
              Самостоятельный стенд с проверяемыми задачами расчёта подсетей, диагностики
              шлюза и выбора маршрута LPM с возвратом к нужному параграфу.
            </p>
          </button>

          <button type="button" className="workflow-step" onClick={onOpenProgress}>
            <span className="mono-meta">04 · Подтверждение</span>
            <h3>Проверка и реестр прогресса</h3>
            <p>
              Контрольная проверка из пяти вопросов и прозрачный реестр модульных слотов
              каталога без выдуманных процентов квалификации.
            </p>
          </button>
        </div>
      </section>
    </div>
  );
}
