import { useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowRight, ChevronRight, Compass, GitBranch, Layers, Maximize2, Minimize2,
  Moon, Network, Scan, Shield, Sun, ZoomIn, ZoomOut,
} from 'lucide-react';
import { MapGraph, type GraphMode, type Lens } from './MapGraph';
import {
  ACADEMY_NODES, ACADEMY_TIERS, CAREER_CATEGORIES, CAREER_ROLES, type AcademyNode, type CareerRolePath,
} from './topology';
import './academy.css';

type Mode = GraphMode | 'evolution';
const modes = [
  { id: 'core', label: 'Карта компетенций', mobileLabel: 'Маршрут', icon: Network },
  { id: 'evolution', label: 'Эволюция и роли', mobileLabel: 'Роли', icon: GitBranch },
  { id: 'panorama', label: 'Полная панорама', mobileLabel: 'Панорама', icon: Layers },
] as const;
const nodesById = new Map(ACADEMY_NODES.map((n) => [n.id, n]));
const networkNodes = ACADEMY_NODES.filter((n) => n.tier !== 'crosscutting');
const lenses = [
  { id: 'security', nodeId: 'network-security', label: 'Безопасность', icon: Shield },
  { id: 'diagnostics', nodeId: 'monitoring-diagnostics', label: 'Диагностика', icon: Activity },
] as const;

function NodeDetails({ node, lens, choose }: { node: AcademyNode; lens: Lens; choose(id: string): void }) {
  const next = ACADEMY_NODES.filter((candidate) => candidate.prerequisites.includes(node.id));
  return <>
    <p className="academy-kicker">{node.code} · {node.tierLabel} · {node.difficulty}</p>
    <h2>{node.title}</h2>
    <p>{node.summary}</p>
    <p>{node.whyItMatters}</p>
    {lens !== 'none' && node.tier !== 'crosscutting' && <p className="lens-detail" data-lens={lens}>
      <strong>{lens === 'security' ? 'Безопасность' : 'Диагностика'}: </strong>
      {lens === 'security' ? node.securityNote : node.diagnosticsNote}
    </p>}
    {node.crosscuttingStages && <><h3>Сквозь карту</h3><ul>{node.crosscuttingStages.map((text) => <li key={text}>{text}</li>)}</ul></>}
    <h3>Цели направления</h3>
    <ul>{node.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>
    {node.prerequisites.length > 0 && <><h3>Базовые направления</h3><div className="detail-links">
      {node.prerequisites.map((id) => <button key={id} type="button" onClick={() => choose(id)}>{nodesById.get(id)?.shortTitle}</button>)}
    </div></>}
    {next.length > 0 && <><h3>Связанные направления</h3><div className="detail-links">
      {next.map((item) => <button key={item.id} type="button" onClick={() => choose(item.id)}>{item.shortTitle}</button>)}
    </div></>}
    <p className="academy-empty">Курс ещё не опубликован. Сейчас доступна карта направлений.</p>
  </>;
}

function RoleDetails({ role, choose }: { role: CareerRolePath; choose(id: string): void }) {
  return <>
    <p className="academy-kicker">{role.code} · {role.categoryLabel}</p>
    <h2>{role.title}</h2>
    <p>{role.description}</p><p>{role.qualificationBoundaryNote}</p>
    <h3>Критичные направления</h3>
    <div className="detail-links">{role.criticalNodeIds.map((id) => <button type="button" key={id} onClick={() => choose(id)}>{nodesById.get(id)?.shortTitle}</button>)}</div>
    {role.supportingNodeIds.length > 0 && <>
      <h3>Дополнительные направления</h3>
      <div className="detail-links">{role.supportingNodeIds.map((id) => <button type="button" key={id} onClick={() => choose(id)}>{nodesById.get(id)?.shortTitle}</button>)}</div>
    </>}
    {role.nonNetworkCoreSkills.length > 0 && <><h3>За пределами сетевой карты</h3>
      <ul>{role.nonNetworkCoreSkills.map((text) => <li key={text}>{text}</li>)}</ul></>}
  </>;
}

export default function App() {
  const [mode, setMode] = useState<Mode>('core');
  const [lens, setLens] = useState<Lens>('none');
  const [nodeId, setNodeId] = useState('net-basics');
  const [roleId, setRoleId] = useState<string | null>(null);
  const [inspector, setInspector] = useState<'node' | 'role'>('node');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [supporting, setSupporting] = useState(false);
  const [onlyRole, setOnlyRole] = useState(false);
  const [mobileGraph, setMobileGraph] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [wide, setWide] = useState(false);
  const [dark, setDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const expand = useRef<HTMLButtonElement>(null);
  const inlineNode = useRef<HTMLButtonElement | null>(null);
  const [inlineFocus, setInlineFocus] = useState(false);
  const [routeExpanded, setRouteExpanded] = useState(true);
  const node = nodesById.get(nodeId) ?? ACADEMY_NODES[0];
  const role = CAREER_ROLES.find((r) => r.id === roleId);
  const route = networkNodes.filter((n) => !role || !onlyRole || role.criticalNodeIds.includes(n.id) ||
    (supporting && role.supportingNodeIds.includes(n.id)));

  useEffect(() => {
    if (!wide) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setWide(false); }
    };
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', escape);
      expand.current?.focus({ preventScroll: true });
    };
  }, [wide]);

  useEffect(() => {
    if (!inlineFocus) return;
    inlineNode.current?.focus({ preventScroll: false });
    setInlineFocus(false);
  }, [inlineFocus, nodeId]);

  function chooseNode(id: string, jump = false) {
    setNodeId(id);
    setInspector('node');
    setInspectorOpen(true);
    setRouteExpanded(true);
    if (jump) {
      if (!route.some((item) => item.id === id)) setOnlyRole(false);
      setInlineFocus(true);
    }
  }

  function chooseRole(id: string) {
    setRoleId(id);
    setInspector('role');
    setInspectorOpen(true);
  }

  function setMapMode(next: Mode) {
    setMode(next);
    if (next === 'panorama') setMobileGraph(true);
    if (next === 'core') setMobileGraph(false);
  }

  return <div className="academy-page" data-theme={dark ? 'dark' : 'light'} data-map-expanded={wide || undefined}>
    <a href="#academy-map" className="skip-link">К карте</a>
    <header className="academy-header">
      <span className="academy-brand"><Network size={23} aria-hidden="true" /> NetOps <span>Academy</span></span>
      <button type="button" className="icon-button" onClick={() => setDark(!dark)}
        aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'}>
        {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
      </button>
    </header>
    <main className="academy-main">
      <section className="academy-intro" aria-labelledby="academy-title">
        <p className="academy-kicker">NetOps Academy / <span className="route-counts"><span><strong>{ACADEMY_NODES.length}</strong> направлений</span><span><strong>{CAREER_ROLES.length}</strong> ролей</span></span></p>
        <h1 id="academy-title">Топология развития сетевого инженера</h1>
      </section>
      <section id="academy-map" className="academy-workspace" aria-label="Инженерная карта">
        <div className="workspace-heading">
          <div><p className="academy-kicker">Рабочая область</p><h2>Инженерная карта</h2></div>
          <button ref={expand} className="control-button" type="button" onClick={() => setWide(!wide)} aria-pressed={wide}>
            {wide ? <><Minimize2 size={16} aria-hidden="true" /> Выйти (Esc)</> : <><Maximize2 size={16} aria-hidden="true" /> На весь экран</>}
          </button>
        </div>
        <div className="academy-toolbar">
          <div className="control-group map-mode-group" role="group" aria-label="Режим карты">
            {modes.map(({ id, label, mobileLabel, icon: Icon }) => <button key={id} type="button" className="control-button" aria-label={label} aria-pressed={mode === id}
              onClick={() => setMapMode(id)}><Icon size={16} aria-hidden="true" /><span className="mode-desktop-label">{label}</span><span className="mode-mobile-label">{mobileLabel}</span></button>)}
          </div>
          {mode !== 'evolution' && <div className="control-group" role="group" aria-label="Сквозные линзы">
            {lenses.map(({ id, nodeId: lensNode, label, icon: Icon }) => <button type="button" key={id} className="control-button"
              data-lens={id} aria-pressed={lens === id} onClick={() => {
                const next = lens === id ? 'none' : id;
                setLens(next);
                if (next !== 'none') chooseNode(lensNode);
              }}><Icon size={16} aria-hidden="true" />{nodesById.get(lensNode)?.code} · {label}</button>)}
          </div>}
        </div>
        <div className="role-toolbar">
          <label><Compass size={17} aria-hidden="true" /> Путь роли
            <select value={roleId ?? ''} onChange={(event) => {
              if (event.target.value) chooseRole(event.target.value);
              else { setRoleId(null); setInspector('node'); setOnlyRole(false); }
            }}>
              <option value="">Все направления</option>
              {CAREER_ROLES.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
            </select>
          </label>
          {role && <label className="check-line"><input type="checkbox" checked={supporting} onChange={(event) => setSupporting(event.target.checked)} /> Дополнительные направления</label>}
          {role && mode === 'core' && !mobileGraph && <label className="check-line mobile-toggle"><input type="checkbox" checked={onlyRole} onChange={(event) => setOnlyRole(event.target.checked)} /> Только маршрут роли</label>}
        </div>
        <div className={`workspace-columns ${inspectorOpen ? '' : 'inspector-closed'}`}>
          <div className="workspace-main">
            {mode === 'evolution' ? <div className="evolution">
              <p>Сетевые компетенции дают основу для этих ролей, но не заменяют остальные требования профессии.</p>
              {CAREER_CATEGORIES.map((category) => <section key={category.id} className="career-section">
                <h3>{category.title}</h3><p>{category.subtitle}</p>
                <div className="career-grid">{CAREER_ROLES.filter((item) => item.category === category.id).map((item) => <article key={item.id} className="career-card" data-role={item.id}>
                  <p className="academy-kicker">{item.code}</p>
                  <h4>{item.title}</h4>
                  <p>{item.tagline}</p>
                  <button className="control-button" type="button" aria-pressed={roleId === item.id && inspector === 'role'} onClick={() => chooseRole(item.id)}>О роли</button>
                  <button className="text-button" type="button" onClick={() => { chooseRole(item.id); setMapMode('core'); }}>Показать путь на карте <ArrowRight size={15} aria-hidden="true" /></button>
                  {roleId === item.id && inspector === 'role' && <div className="mobile-career-detail"><RoleDetails role={item} choose={(id) => { setMapMode('core'); chooseNode(id, true); }} /></div>}
                </article>)}</div>
              </section>)}
            </div> : <>
              {lens !== 'none' && <div className="lens-matrix" data-lens={lens}>
                {ACADEMY_TIERS.map((tier) => <div key={tier.id}><strong>{lens === 'security' ? 'SEC-X' : 'OPS-X'} · Этап {tier.number}</strong>{lens === 'security' ? tier.securityFocus : tier.diagnosticsFocus}</div>)}
              </div>}
              {mode === 'core' && <div className="control-group mobile-toggle graph-mode-switch" role="group" aria-label="Вид карты на телефоне">
                <button className="control-button" type="button" aria-pressed={!mobileGraph} onClick={() => setMobileGraph(false)}>Маршрут</button>
                <button className="control-button" type="button" aria-pressed={mobileGraph} onClick={() => setMobileGraph(true)}>Схема</button>
              </div>}
              <div className={`graph-block ${mode === 'core' && !mobileGraph ? 'desktop-graph' : ''}`}>
                <div className="graph-top">
                  <div className="graph-tier-labels" data-mode={mode}>{ACADEMY_TIERS.map((tier) => <span key={tier.id}>{tier.number} · {tier.title}</span>)}
                    {mode === 'panorama' && <span>05 · Профессиональная эволюция</span>}
                  </div>
                  <div className="control-group" role="group" aria-label="Масштаб схемы">
                    <button className="icon-button" type="button" aria-label="Уменьшить масштаб" disabled={(zoom ?? 100) <= 75} onClick={() => setZoom(Math.max(75, (zoom ?? 100) - 15))}><ZoomOut size={17} aria-hidden="true" /></button>
                    <button className="control-button" type="button" onClick={() => setZoom(null)}><Scan size={16} aria-hidden="true" /> Вписать</button>
                    <button className="icon-button" type="button" aria-label="Увеличить масштаб" disabled={(zoom ?? 100) >= 150} onClick={() => setZoom(Math.min(150, (zoom ?? 100) + 15))}><ZoomIn size={17} aria-hidden="true" /></button>
                    <span className="zoom-label" aria-live="polite">{zoom === null ? 'Авто' : `${zoom}%`}</span>
                  </div>
                </div>
                <MapGraph mode={mode} lens={lens} node={node} role={role} supporting={supporting} isDark={dark} zoom={zoom} onNode={chooseNode} onRole={chooseRole} />
                <div className="graph-legend">{role ? `Подсвечены ${role.criticalNodeIds.length} критичных направлений роли «${role.title}»` : 'Линии показывают зависимости между направлениями. Выберите узел, чтобы открыть описание.'}</div>
              </div>
              {mode === 'core' && !mobileGraph && <div className="mobile-route">
                {role && inspector === 'role' && <div className="inline-inspector"><RoleDetails role={role} choose={(id) => chooseNode(id, true)} /></div>}
                {route.map((item) => <article key={item.id} className={`route-card ${role && role.criticalNodeIds.includes(item.id) ? 'route-highlight' : ''}`}>
                  <button type="button" data-route-node={item.id} ref={item.id === nodeId ? inlineNode : undefined} aria-expanded={inspector === 'node' && nodeId === item.id && routeExpanded} onClick={() => {
                    if (inspector === 'node' && nodeId === item.id) setRouteExpanded(!routeExpanded);
                    else chooseNode(item.id);
                  }}>
                    <span><small>{item.code} · {item.difficulty}</small><strong>{item.title}</strong></span><ChevronRight size={19} aria-hidden="true" />
                  </button>
                  {inspector === 'node' && nodeId === item.id && routeExpanded && <div className="inline-inspector"><NodeDetails node={item} lens={lens} choose={(id) => chooseNode(id, true)} /></div>}
                </article>)}
                {node.tier === 'crosscutting' && inspector === 'node' && <div className="inline-inspector"><NodeDetails node={node} lens={lens} choose={(id) => chooseNode(id, true)} /></div>}
              </div>}
            </>}
          </div>
          <aside className={`academy-inspector ${mode === 'core' && !mobileGraph ? 'desktop-inspector' : ''} ${mode === 'evolution' ? 'evolution-inspector' : ''}`} aria-label="Инженерный инспектор">
            <div className="inspector-controls">
              <button className="control-button" type="button" onClick={() => setInspectorOpen(!inspectorOpen)} aria-expanded={inspectorOpen}>{inspectorOpen ? 'Свернуть инспектор' : 'Открыть инспектор'}</button>
              {inspectorOpen && role && <button className="control-button" type="button" onClick={() => setInspector((prev) => prev === 'role' ? 'node' : 'role')}>{inspector === 'role' ? 'К направлению' : 'К роли'}</button>}
            </div>
            {inspectorOpen && (role && inspector === 'role' ? <RoleDetails role={role} choose={chooseNode} /> : <NodeDetails node={node} lens={lens} choose={chooseNode} />)}
          </aside>
        </div>
      </section>
    </main>
    <footer className="academy-footer">NetOps Academy · Карта направлений · Этап 1</footer>
  </div>;
}
