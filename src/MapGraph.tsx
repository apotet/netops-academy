import type { KeyboardEvent, ReactNode } from 'react';
import { ACADEMY_EDGES, ACADEMY_NODES, ACADEMY_TIERS, CAREER_ROLES, type AcademyNode, type CareerRolePath } from './topology';

export type GraphMode = 'core' | 'panorama';
export type Lens = 'none' | 'security' | 'diagnostics';

const networkNodes = ACADEMY_NODES.filter((node) => node.tier !== 'crosscutting');
const nodesById = new Map(networkNodes.map((node) => [node.id, node]));
const preferredAnchors = ['network-design', 'cloud-virtual-net', 'net-automation', 'industrial-networks', 'bgp-wan', 'wireless', 'ip-telephony', 'routing'];
const fitTitle = (title: string) => title.length > 28 ? `${title.slice(0, 27)}…` : title;
function activate(event: KeyboardEvent<SVGGElement>, run: () => void) {
  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); run(); }
}

interface Props {
  mode: GraphMode;
  lens: Lens;
  node: AcademyNode;
  role: CareerRolePath | undefined;
  supporting: boolean;
  isDark: boolean;
  zoom: number | null;
  onNode(id: string): void;
  onRole(id: string): void;
}

export function MapGraph({ mode, lens, node, role, supporting, isDark, zoom, onNode, onRole }: Props) {
  const panorama = mode === 'panorama';
  // Same viewport, node coordinates and career forks as the published diagram.
  const w = panorama ? 1360 : 940;
  const h = panorama ? 564 : 480;
  const nw = panorama ? 160 : 168;
  const nh = panorama ? 60 : 66;
  const pos = (n: AcademyNode) => panorama ? n.panoramaPos : n.corePos;
  const critical = new Set(role?.criticalNodeIds);
  const support = new Set(role?.supportingNodeIds);
  const activeAccent = role ? (isDark ? role.accentHexDark : role.accentHexLight) : (isDark ? '#38bdf8' : '#1d4ed8');
  const lensAccent = lens === 'security' ? (isDark ? '#38bdf8' : '#1d4ed8') : lens === 'diagnostics' ? (isDark ? '#34d399' : '#059669') : null;
  const curve = (x1: number, y1: number, x2: number, y2: number) =>
    `M ${x1} ${y1} C ${x1 + (x2 - x1) * .45} ${y1}, ${x2 - (x2 - x1) * .45} ${y2}, ${x2} ${y2}`;
  const opacity = (id: string) => !role || critical.has(id) ? 1 : supporting && support.has(id) ? .68 : .28;
  const renderEdge = (a: string, b: string): ReactNode => {
    const from = nodesById.get(a), to = nodesById.get(b);
    if (!from || !to) return null;
    const p = pos(from), q = pos(to);
    const selected = !role && (a === node.id || b === node.id);
    const inRole = !!role && critical.has(a) && critical.has(b);
    return <path key={`${a}-${b}`} d={curve(p.x + nw / 2, p.y, q.x - nw / 2, q.y)}
      fill="none" stroke={selected || inRole ? activeAccent : 'var(--graph-line)'}
      strokeWidth={selected || inRole ? 2.4 : 1.35} strokeDasharray={selected || inRole ? undefined : '4 4'}
      opacity={selected || inRole ? 1 : role ? .18 : .8} />;
  };
  return <div className={`graph-scroll ${panorama ? 'graph-panorama' : ''}`} tabIndex={0}
    aria-label="Схема с прокруткой">
    <svg className="graph-svg" viewBox={`0 0 ${w} ${h}`}
      style={zoom === null ? undefined : { width: `${zoom}%`, minWidth: `${w * zoom / 100}px` }}
      role="group" aria-label={panorama ? 'Полная панорама: 16 направлений и 9 ролей' : 'Граф компетенций: 16 направлений'}>
      {panorama ? <line x1={908} y1={16} x2={908} y2={548} stroke="var(--graph-line)" strokeDasharray="4 4" />
       : ACADEMY_TIERS.map((tier, i) => <rect key={tier.id} x={[112, 344, 584, 822][i] - 94} y={14}
          width={188} height={452} rx={12} fill={i % 2 === 0 ? 'var(--graph-band)' : 'transparent'} />)}
      {ACADEMY_EDGES.map(({from, to}) => renderEdge(from, to))}
      {panorama && CAREER_ROLES.flatMap((r) => {
        const anchors = preferredAnchors.filter((id) => r.criticalNodeIds.includes(id) && nodesById.has(id)).slice(0, 2);
        const active = role?.id === r.id;
        return anchors.map((id) => {
          const p = nodesById.get(id)!.panoramaPos;
          return <path key={`${r.id}-${id}`} d={curve(p.x + nw / 2, p.y, 948, r.panoramaY)} fill="none"
            stroke={active ? activeAccent : 'var(--graph-line)'} strokeWidth={active ? 2.4 : 1.15}
            strokeDasharray={active ? undefined : '3 4'} opacity={role ? active ? .95 : .1 : .52} />;
        });
      })}
      {networkNodes.map((n) => {
        const p = pos(n);
        const selected = node.id === n.id;
        const selectedByRole = !!role && critical.has(n.id);
        const related = n.prerequisites.includes(node.id) || node.prerequisites.includes(n.id);
        const subline = lens === 'security' ? n.securityNote : lens === 'diagnostics' ? n.diagnosticsNote : n.difficulty;
        return <g key={n.id} data-graph-node={n.id} role="button" tabIndex={0} aria-label={`${n.code} · ${n.title}`}
          aria-pressed={selected} className="graph-choice" transform={`translate(${p.x - nw / 2} ${p.y - nh / 2})`}
          onClick={() => onNode(n.id)} onKeyDown={(event) => activate(event, () => onNode(n.id))}
          style={{ opacity: opacity(n.id) }}>
          <title>{n.title}</title>
          <rect className="graph-node-box" width={nw} height={nh} rx={9}
            fill={selected ? 'var(--graph-selected)' : 'var(--surface)'}
            stroke={selected || selectedByRole ? activeAccent : lensAccent ?? (related ? 'var(--text-muted)' : 'var(--border)')}
            strokeWidth={selected || selectedByRole ? 2.2 : 1.3}
            strokeDasharray={supporting && support.has(n.id) && !critical.has(n.id) ? '4 3' : undefined} />
          <text className="graph-mono" x={11} y={panorama ? 17 : 18} fill="var(--text-muted)">{n.code}</text>
          {lensAccent && <text className="graph-mono" x={nw - 18} y={panorama ? 17 : 18} textAnchor="middle" fill={lensAccent}>{lens === 'security' ? 'S' : 'D'}</text>}
          <text className="graph-node-title" x={11} y={panorama ? 34 : 38} fill="var(--text)">{n.shortTitle}</text>
          <text className="graph-caption" x={11} y={panorama ? 49 : 54} fill={lensAccent ?? 'var(--text-muted)'}>{fitTitle(subline)}</text>
        </g>;
      })}
      {panorama && CAREER_ROLES.map((r) => {
        const selected = role?.id === r.id;
        const accent = isDark ? r.accentHexDark : r.accentHexLight;
        return <g key={r.id} role="button" tabIndex={0} aria-label={r.title} aria-pressed={selected}
          data-graph-role={r.id} className="graph-choice" transform={`translate(948 ${r.panoramaY - 24})`}
          onClick={() => onRole(r.id)} onKeyDown={(event) => activate(event, () => onRole(r.id))}
          style={{ opacity: role && !selected ? .48 : 1 }}>
          <rect className="graph-node-box" width={386} height={48} rx={8} fill={selected ? 'var(--graph-selected)' : 'var(--surface)'}
            stroke={selected ? accent : 'var(--border)'} strokeWidth={selected ? 2.2 : 1.2} />
          <rect x={.5} y={6} width={3} height={36} rx={1.5} fill={accent} />
          <text className="graph-node-title" x={13} y={20} fill="var(--text)">{r.title}</text>
          <text className="graph-mono" x={374} y={20} textAnchor="end" fill={accent}>{r.categoryLabel}</text>
          <text className="graph-caption" x={13} y={36} fill="var(--text-muted)">Критичные направления: {r.criticalNodeIds.length}</text>
        </g>;
      })}
    </svg>
  </div>;
}
