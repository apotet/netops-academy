import {
  Activity,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Compass,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Scan,
  Shield,
  Terminal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_CATALOG } from '../contracts/index.ts';
import {
  ACADEMY_NODES,
  ACADEMY_TIERS,
  CAREER_CATEGORIES,
  CAREER_ROLES,
  type AcademyNode,
  type CareerRolePath,
} from '../topology';
import type { HonestMasteryStage } from '../demo/ipDemoModule';
import { MapGraph, type CompanionLens, type MapMode } from './MapGraph';

const NODES_BY_ID = new Map<string, AcademyNode>(ACADEMY_NODES.map((item) => [item.id, item]));
const STRUCTURED = ACADEMY_NODES.filter((item) => item.tier !== 'crosscutting');

const MODES: ReadonlyArray<{ id: MapMode; label: string; shortLabel: string }> = [
  { id: 'core', label: 'Компетенции', shortLabel: 'Карта' },
  { id: 'evolution', label: 'Эволюция и роли', shortLabel: 'Роли' },
  { id: 'panorama', label: 'Панорама', shortLabel: 'Панорама' },
];

const LENSES: ReadonlyArray<{
  id: Exclude<CompanionLens, 'none'>;
  nodeId: string;
  label: string;
  icon: typeof Shield;
}> = [
  { id: 'security', nodeId: 'network-security', label: 'Безопасность', icon: Shield },
  { id: 'diagnostics', nodeId: 'monitoring-diagnostics', label: 'Диагностика', icon: Activity },
];

export interface MapWorkspaceProps {
  dark: boolean;
  selectedNodeId: string;
  selectedRoleId: string | null;
  demoIpStage: HonestMasteryStage;
  onSelectNode: (id: string) => void;
  onSelectRole: (id: string | null) => void;
  onOpenDemoTextbook: () => void;
  onOpenDemoPractice: () => void;
  onOpenProgress: () => void;
  onFullscreenChange?: (active: boolean) => void;
}

export function MapWorkspace({
  dark,
  selectedNodeId,
  selectedRoleId,
  demoIpStage,
  onSelectNode,
  onSelectRole,
  onOpenDemoTextbook,
  onOpenDemoPractice,
  onOpenProgress,
  onFullscreenChange,
}: MapWorkspaceProps) {
  const [mode, setMode] = useState<MapMode>('core');
  const [lens, setLens] = useState<CompanionLens>('none');
  const [supporting, setSupporting] = useState(false);
  const [onlyRole, setOnlyRole] = useState(false);
  const [mobileGraph, setMobileGraph] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<'node' | 'role'>('node');
  const [expanded, setExpanded] = useState(false);
  const [mobileRouteOpenId, setMobileRouteOpenId] = useState<string | null>(selectedNodeId);

  const inlineRef = useRef<HTMLButtonElement | null>(null);

  const node = NODES_BY_ID.get(selectedNodeId) ?? STRUCTURED[0];
  const role = useMemo(
    () => CAREER_ROLES.find((item) => item.id === selectedRoleId) ?? null,
    [selectedRoleId],
  );

  const prerequisites = useMemo(
    () =>
      node.prerequisites
        .map((id) => NODES_BY_ID.get(id))
        .filter((item): item is AcademyNode => Boolean(item)),
    [node],
  );

  const unlocks = useMemo(
    () => STRUCTURED.filter((item) => item.prerequisites.includes(node.id)),
    [node],
  );

  const mobileRouteNodes = useMemo(
    () =>
      role && onlyRole
        ? STRUCTURED.filter(
            (item) =>
              role.criticalNodeIds.includes(item.id) ||
              (supporting && role.supportingNodeIds.includes(item.id)),
          )
        : STRUCTURED,
    [role, onlyRole, supporting],
  );

  useEffect(() => {
    onFullscreenChange?.(expanded);
  }, [expanded, onFullscreenChange]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const handleChooseNode = (id: string, focusInline = false) => {
    onSelectNode(id);
    setInspectorTab('node');
    setInspectorOpen(true);
    setMobileRouteOpenId(id);
    if (focusInline) {
      requestAnimationFrame(() => {
        inlineRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }
  };

  const handleChooseRole = (id: string | null) => {
    onSelectRole(id);
    if (id) {
      setInspectorTab('role');
      setInspectorOpen(true);
    } else {
      setInspectorTab('node');
      setOnlyRole(false);
    }
  };

  const handleChangeMode = (next: MapMode) => {
    setMode(next);
    setZoom(null);
    if (next === 'evolution') setLens('none');
  };

  const renderNodeInspector = (target: AcademyNode) => {
    const isDemoTopic = target.id === 'ip-addressing';
    const publishedCourse = EMPTY_CATALOG.courses.find((c) => c.directionId === target.id);

    return (
      <div className="inspector-body">
        <div className="inspector-header">
          <p className="mono-meta">
            {target.code} · {target.tierLabel} · {target.difficulty}
          </p>
          <h2>{target.title}</h2>
          <p className="inspector-summary">{target.summary}</p>
        </div>

        <div className="inspector-section">
          <h3>Зачем это инженеру</h3>
          <p>{target.whyItMatters}</p>
        </div>

        <div className="inspector-section">
          <h3>Ключевые результаты освоения</h3>
          <ul>
            {target.outcomes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        {target.crosscuttingStages ? (
          <div className="inspector-section">
            <h3>Сквозное присутствие по этапам</h3>
            <ul>
              {target.crosscuttingStages.map((stage) => (
                <li key={stage}>{stage}</li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <div className="inspector-section">
              <h3>Зависимости (опора)</h3>
              {prerequisites.length > 0 ? (
                <div className="link-list">
                  {prerequisites.map((pre) => (
                    <button
                      key={pre.id}
                      type="button"
                      className="link-chip"
                      onClick={() => handleChooseNode(pre.id, true)}
                    >
                      <span className="mono-inline">{pre.code}</span>
                      <span>{pre.shortTitle}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted-note">
                  Стартовое направление: можно изучать с нуля без предварительных тем.
                </p>
              )}
            </div>

            {unlocks.length > 0 && (
              <div className="inspector-section">
                <h3>Открывает переход к</h3>
                <div className="link-list">
                  {unlocks.map((next) => (
                    <button
                      key={next.id}
                      type="button"
                      className="link-chip"
                      onClick={() => handleChooseNode(next.id, true)}
                    >
                      <span className="mono-inline">{next.code}</span>
                      <span>{next.shortTitle}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {lens !== 'none' && (
          <div className="lens-callout" data-lens={lens}>
            <strong>
              {lens === 'security' ? 'SEC-X · Безопасность в теме' : 'OPS-X · Диагностика в теме'}
            </strong>
            <p>{lens === 'security' ? target.securityNote : target.diagnosticsNote}</p>
          </div>
        )}

        {/* Modular Contract Connection Slot */}
        <div className="contract-slot">
          <div className="contract-slot-head">
            <span className="mono-meta">Модульный слот каталога · directionId: {target.id}</span>
            <strong>
              {publishedCourse
                ? `Опубликованный курс: ${publishedCourse.title}`
                : 'Опубликованный курс пока не подключён'}
            </strong>
          </div>

          {isDemoTopic ? (
            <>
              <p>
                Каталог этапа 1 пуст (контент старого NetOps не копируется массово). Для этой
                темы подготовлен изолированный <strong>демонстрационный образец</strong> полного
                учебного цикла. Текущий статус в сессии: <strong>{demoIpStage}</strong>.
              </p>
              <div className="slot-actions">
                <button type="button" className="btn-primary btn-sm" onClick={onOpenDemoTextbook}>
                  <BookOpen size={15} aria-hidden="true" />
                  <span>Демо-учебник NET-05</span>
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={onOpenDemoPractice}>
                  <Terminal size={15} aria-hidden="true" />
                  <span>Демо-стенд</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                Точка подключения готова к выборочной миграции одной темы: сюда отдельно
                подключаются согласованные <code>LessonRef[]</code>, сценарий <code>Practice</code>{' '}
                и контрольный <code>Assessment</code>.
              </p>
              <div className="slot-actions">
                <button type="button" className="btn-quiet btn-sm" onClick={onOpenDemoTextbook}>
                  <span>Посмотреть образец формата на NET-05</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
                <button type="button" className="btn-quiet btn-sm" onClick={onOpenProgress}>
                  <span>Реестр слотов</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderRoleInspector = (career: CareerRolePath) => {
    const criticalNodes = career.criticalNodeIds
      .map((id) => NODES_BY_ID.get(id))
      .filter((item): item is AcademyNode => Boolean(item));
    const supportingNodes = career.supportingNodeIds
      .map((id) => NODES_BY_ID.get(id))
      .filter((item): item is AcademyNode => Boolean(item));

    return (
      <div className="inspector-body">
        <div className="inspector-header">
          <p className="mono-meta">
            {career.code} · {career.categoryLabel}
          </p>
          <h2>{career.title}</h2>
          <p className="inspector-summary">{career.description}</p>
        </div>

        <div className="boundary-callout">
          <strong>Честная граница квалификации</strong>
          <p>{career.qualificationBoundaryNote}</p>
        </div>

        <div className="inspector-section">
          <h3>Критичные направления на карте ({criticalNodes.length})</h3>
          <div className="link-list">
            {criticalNodes.map((item) => (
              <button
                key={item.id}
                type="button"
                className="link-chip"
                onClick={() => {
                  setMode('core');
                  handleChooseNode(item.id, true);
                }}
              >
                <span className="mono-inline">{item.code}</span>
                <span>{item.shortTitle}</span>
              </button>
            ))}
          </div>
        </div>

        {supportingNodes.length > 0 && (
          <div className="inspector-section">
            <h3>Дополнительные направления ({supportingNodes.length})</h3>
            <div className="link-list">
              {supportingNodes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="link-chip"
                  onClick={() => {
                    setMode('core');
                    handleChooseNode(item.id, true);
                  }}
                >
                  <span className="mono-inline">{item.code}</span>
                  <span>{item.shortTitle}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {career.nonNetworkCoreSkills.length > 0 && (
          <div className="inspector-section">
            <h3>Что требуется освоить вне сетевого трека</h3>
            <ul>
              {career.nonNetworkCoreSkills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      className={`map-workspace ${expanded ? 'is-fullscreen' : ''}`}
      aria-labelledby="map-workspace-title"
    >
      {/* Top Control Ribbon */}
      <div className="workspace-bar">
        <div className="workspace-bar-left">
          <div className="workspace-title-block">
            <h1 id="map-workspace-title">Карта компетенций</h1>
            <span className="workspace-counts">
              18 направлений · 9 ролей · {role ? `маршрут «${role.shortTitle}»` : 'свободный обзор'}
            </span>
          </div>

          <div className="segmented" role="group" aria-label="Режим отображения топологии">
            {MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="segmented-btn"
                aria-pressed={mode === item.id}
                onClick={() => handleChangeMode(item.id)}
              >
                <span className="label-desktop">{item.label}</span>
                <span className="label-mobile">{item.shortLabel}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="workspace-bar-right">
          {mode !== 'evolution' && (
            <div className="segmented" role="group" aria-label="Сквозные инженерные линзы">
              {LENSES.map(({ id, nodeId, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className="segmented-btn"
                  data-lens={id}
                  aria-pressed={lens === id}
                  onClick={() => {
                    const next = lens === id ? 'none' : id;
                    setLens(next);
                    if (next !== 'none') handleChooseNode(nodeId);
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className="toolbar-btn"
            aria-pressed={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            <span>{expanded ? 'Выйти (Esc)' : 'На весь экран'}</span>
          </button>

          <button
            type="button"
            className="toolbar-btn inspector-toggle-desktop"
            aria-expanded={inspectorOpen}
            onClick={() => setInspectorOpen((prev) => !prev)}
          >
            {inspectorOpen ? (
              <PanelRightClose size={15} aria-hidden="true" />
            ) : (
              <PanelRightOpen size={15} aria-hidden="true" />
            )}
            <span>{inspectorOpen ? 'Скрыть панель' : 'Инспектор'}</span>
          </button>
        </div>
      </div>

      {/* Role Filter & Canvas Controls Sub-bar */}
      <div className="workspace-subbar">
        <div className="role-selector-group">
          <label className="select-label">
            <Compass size={15} aria-hidden="true" />
            <span>Персональный путь:</span>
            <select
              value={selectedRoleId ?? ''}
              onChange={(event) => handleChooseRole(event.target.value || null)}
            >
              <option value="">Все направления (без фильтра роли)</option>
              {CAREER_ROLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} — {item.categoryLabel}
                </option>
              ))}
            </select>
          </label>

          {role && (
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={supporting}
                onChange={(event) => setSupporting(event.target.checked)}
              />
              <span>Дополнительные направления</span>
            </label>
          )}

          {role && mode === 'core' && !mobileGraph && (
            <label className="checkbox-inline mobile-only-control">
              <input
                type="checkbox"
                checked={onlyRole}
                onChange={(event) => setOnlyRole(event.target.checked)}
              />
              <span>Только маршрут роли</span>
            </label>
          )}
        </div>

        {mode !== 'evolution' && (
          <div className={`canvas-zoom-group ${mode === 'core' && !mobileGraph ? 'hide-zoom-on-mobile' : ''}`} role="group" aria-label="Масштаб схемы">
            {mode === 'core' && (
              <div className="segmented mobile-only-control" role="group" aria-label="Мобильный вид карты">
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={!mobileGraph}
                  onClick={() => setMobileGraph(false)}
                >
                  Маршрут
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={mobileGraph}
                  onClick={() => setMobileGraph(true)}
                >
                  Схема
                </button>
              </div>
            )}

            <button
              type="button"
              className="icon-btn"
              aria-label="Уменьшить масштаб"
              disabled={(zoom ?? 100) <= 80}
              onClick={() => setZoom(Math.max(80, (zoom ?? 100) - 15))}
            >
              <ZoomOut size={15} aria-hidden="true" />
            </button>
            <button type="button" className="toolbar-btn" onClick={() => setZoom(null)}>
              <Scan size={14} aria-hidden="true" />
              <span>Вписать</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Увеличить масштаб"
              disabled={(zoom ?? 100) >= 150}
              onClick={() => setZoom(Math.min(150, (zoom ?? 100) + 15))}
            >
              <ZoomIn size={15} aria-hidden="true" />
            </button>
            <span className="zoom-readout" aria-live="polite">
              {zoom === null ? 'Авто' : `${zoom}%`}
            </span>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className={`workspace-body ${inspectorOpen ? '' : 'is-inspector-closed'}`}>
        <div className="workspace-stage">
          {mode === 'evolution' ? (
            <div className="evolution-view">
              <div className="evolution-intro">
                <p>
                  Освоение сетевой инженерии открывает три вектора: углубление в архитектуру
                  и автоматизацию, отраслевые специализации и переход в смежные IT-профессии.
                  Для каждой роли явно указаны вне-сетевые требования без выдуманных процентов.
                </p>
              </div>

              {CAREER_CATEGORIES.map((category) => (
                <section key={category.id} className="career-category-block">
                  <div className="career-category-head">
                    <h2>{category.title}</h2>
                    <p>{category.subtitle}</p>
                  </div>

                  <div className="career-cards">
                    {CAREER_ROLES.filter((item) => item.category === category.id).map((item) => {
                      const active = selectedRoleId === item.id;
                      return (
                        <article
                          key={item.id}
                          className={`career-tile ${active ? 'is-selected' : ''}`}
                        >
                          <div className="mono-meta">
                            {item.code} · {item.criticalNodeIds.length} критичных тем
                          </div>
                          <h3>{item.title}</h3>
                          <p>{item.tagline}</p>
                          <div className="career-tile-actions">
                            <button
                              type="button"
                              className="toolbar-btn"
                              aria-pressed={active && inspectorTab === 'role'}
                              onClick={() => handleChooseRole(item.id)}
                            >
                              Границы и детали
                            </button>
                            <button
                              type="button"
                              className="btn-quiet btn-sm"
                              onClick={() => {
                                handleChooseRole(item.id);
                                setMode('core');
                              }}
                            >
                              <span>На карте</span>
                              <ArrowRight size={14} aria-hidden="true" />
                            </button>
                          </div>

                          {active && inspectorTab === 'role' && (
                            <div className="mobile-inline-detail">{renderRoleInspector(item)}</div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <>
              {lens !== 'none' && (
                <div className="lens-strip" data-lens={lens}>
                  {ACADEMY_TIERS.map((tier) => (
                    <div key={tier.id} className="lens-strip-cell">
                      <span className="mono-meta">
                        {lens === 'security' ? 'SEC-X' : 'OPS-X'} · Этап {tier.number}
                      </span>
                      <p>{lens === 'security' ? tier.securityFocus : tier.diagnosticsFocus}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className={`canvas-shell ${mode === 'core' && !mobileGraph ? 'desktop-only-canvas' : ''}`}>
                <MapGraph
                  mode={mode}
                  lens={lens}
                  node={node}
                  role={role}
                  supporting={supporting}
                  isDark={dark}
                  zoom={zoom}
                  demoIpStage={demoIpStage}
                  onNode={(id) => handleChooseNode(id)}
                  onRole={(id) => handleChooseRole(id)}
                />
                <div className="canvas-footnote">
                  <span>
                    {role
                      ? `Подсвечены ${role.criticalNodeIds.length} критичных направлений роли «${role.title}»; остальные приглушены для ясности маршрута.`
                      : 'Нажмите на любой узел, чтобы открыть зависимости, сквозные практики и модульный слот подключения.'}
                  </span>
                </div>
              </div>

              {/* Mobile Accessible Route Accordion */}
              {mode === 'core' && !mobileGraph && (
                <div className="mobile-route-list">
                  {role && inspectorTab === 'role' && (
                    <div className="mobile-inline-detail">{renderRoleInspector(role)}</div>
                  )}

                  {mobileRouteNodes.map((item) => {
                    const isOpen = inspectorTab === 'node' && mobileRouteOpenId === item.id;
                    const isCritical = Boolean(role && role.criticalNodeIds.includes(item.id));
                    return (
                      <article
                        key={item.id}
                        className={`mobile-route-item ${isCritical ? 'is-critical' : ''}`}
                      >
                        <button
                          type="button"
                          ref={item.id === selectedNodeId ? inlineRef : undefined}
                          className="mobile-route-trigger"
                          aria-expanded={isOpen}
                          onClick={() => {
                            if (isOpen) {
                              setMobileRouteOpenId(null);
                            } else {
                              handleChooseNode(item.id);
                            }
                          }}
                        >
                          <span className="mobile-route-copy">
                            <span className="mono-meta">
                              {item.code} · {item.tierLabel}
                              {isCritical ? ' · Критично' : ''}
                            </span>
                            <strong>{item.title}</strong>
                          </span>
                          <ChevronRight
                            size={18}
                            className={`mobile-route-chevron ${isOpen ? 'is-open' : ''}`}
                            aria-hidden="true"
                          />
                        </button>

                        {isOpen && (
                          <div className="mobile-inline-detail">{renderNodeInspector(item)}</div>
                        )}
                      </article>
                    );
                  })}

                  {node.tier === 'crosscutting' && inspectorTab === 'node' && (
                    <div className="mobile-inline-detail">{renderNodeInspector(node)}</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Desktop Collapsible Inspector */}
        {inspectorOpen && (
          <aside
            className={`workspace-inspector ${mode === 'core' && !mobileGraph ? 'desktop-only-inspector' : ''} ${mode === 'evolution' ? 'desktop-only-inspector' : ''}`}
            aria-label="Инженерный инспектор"
          >
            {role && (
              <div className="inspector-switcher" role="group" aria-label="Переключение инспектора">
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={inspectorTab === 'node'}
                  onClick={() => setInspectorTab('node')}
                >
                  Направление
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={inspectorTab === 'role'}
                  onClick={() => setInspectorTab('role')}
                >
                  Роль ({role.code})
                </button>
              </div>
            )}

            {role && inspectorTab === 'role'
              ? renderRoleInspector(role)
              : renderNodeInspector(node)}
          </aside>
        )}
      </div>
    </section>
  );
}
