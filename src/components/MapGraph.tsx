import type { KeyboardEvent } from 'react';
import {
  ACADEMY_EDGES,
  ACADEMY_NODES,
  ACADEMY_TIERS,
  CAREER_ROLES,
  type AcademyNode,
  type CareerRolePath,
} from '../topology';
import { DIRECTION_LAYOUT, ROLE_LAYOUT } from '../topology-layout';
import type { HonestMasteryStage } from '../demo/ipDemoModule';

export type MapMode = 'core' | 'evolution' | 'panorama';
export type CompanionLens = 'none' | 'security' | 'diagnostics';

const STRUCTURED = ACADEMY_NODES.filter((item) => item.tier !== 'crosscutting');
const NODES_BY_ID = new Map(ACADEMY_NODES.map((item) => [item.id, item]));
const BAND_W = 204;

function fitText(value: string, maxChars: number): string {
  return value.length <= maxChars ? value : `${value.slice(0, maxChars - 1)}…`;
}

function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(30, (x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function onKeyActivate(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

export interface MapGraphProps {
  mode: Exclude<MapMode, 'evolution'>;
  lens: CompanionLens;
  node: AcademyNode;
  role: CareerRolePath | null;
  supporting: boolean;
  isDark: boolean;
  zoom: number | null;
  demoIpStage: HonestMasteryStage;
  onNode: (id: string) => void;
  onRole: (id: string) => void;
}

export function MapGraph({
  mode,
  lens,
  node,
  role,
  supporting,
  isDark,
  zoom,
  demoIpStage,
  onNode,
  onRole,
}: MapGraphProps) {
  const panorama = mode === 'panorama';
  const width = panorama ? 1380 : 980;
  const height = panorama ? 590 : 500;
  const cardW = panorama ? 174 : 186;
  const cardH = 60;
  const bandX = panorama ? [16, 236, 456, 676] : [16, 254, 492, 730];
  const nodePos = (item: AcademyNode) => {
    const position = DIRECTION_LAYOUT[item.id];
    if (panorama) {
      return {
        x: position.panoramaPos.x + 8,
        y: position.panoramaPos.y + 18,
      };
    }
    return {
      x: position.corePos.x + 14,
      y: position.corePos.y + 18,
    };
  };

  const roleLayout = role ? ROLE_LAYOUT[role.id] : undefined;
  const roleAccent = roleLayout ? (isDark ? roleLayout.accentHexDark : roleLayout.accentHexLight) : 'var(--accent)';
  const critical = new Set(role?.criticalNodeIds ?? []);
  const bonus = new Set(role && supporting ? role.supportingNodeIds : []);
  const connected = new Set<string>([
    node.id,
    ...node.prerequisites,
    ...STRUCTURED.filter((item) => item.prerequisites.includes(node.id)).map((item) => item.id),
  ]);

  const roleLines = panorama
    ? CAREER_ROLES.flatMap((career) =>
        career.criticalNodeIds
          .filter((id) => NODES_BY_ID.get(id)?.tier === 'advanced')
          .map((from) => ({ career, from })),
      )
    : [];

  return (
    <div className={`graph-scroll ${panorama ? 'graph-panorama' : ''}`}>
      <svg
        className="graph-svg"
        viewBox={`0 0 ${width} ${height}`}
        style={zoom ? { width: `${zoom}%` } : undefined}
        role="img"
        aria-label={
          panorama
            ? 'Полная панорама направлений обучения и ролей эволюции'
            : 'Интерактивная карта направлений компетенций'
        }
      >
        <defs>
          <marker
            id="academy-arrow"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="currentColor" />
          </marker>
        </defs>

        {/* Drafting Tier Columns */}
        {ACADEMY_TIERS.map((tier, index) => (
          <g key={tier.id}>
            <rect
              x={bandX[index]}
              y={10}
              width={panorama ? 204 : BAND_W + 14}
              height={height - 20}
              rx={6}
              fill="var(--graph-band)"
              stroke="var(--border-subtle)"
              strokeWidth={1}
            />
            <text
              className="graph-tier-code"
              x={bandX[index] + 12}
              y={29}
              fill="var(--text-subtle)"
            >
              {tier.number} · {tier.shortTitle}
            </text>
          </g>
        ))}

        {panorama && (
          <g>
            <rect
              x={914}
              y={10}
              width={450}
              height={height - 20}
              rx={6}
              fill="var(--graph-band)"
              stroke="var(--border-subtle)"
              strokeWidth={1}
            />
            <text className="graph-tier-code" x={928} y={29} fill="var(--accent)">
              05 · Профессиональная эволюция
            </text>
          </g>
        )}

        {/* Prerequisite Dependency Curves */}
        <g fill="none">
          {ACADEMY_EDGES.map((edge) => {
            const fromNode = NODES_BY_ID.get(edge.from);
            const toNode = NODES_BY_ID.get(edge.to);
            if (!fromNode || !toNode) return null;
            const p1 = nodePos(fromNode);
            const p2 = nodePos(toNode);
            const inRole = Boolean(
              role &&
                (critical.has(edge.from) || bonus.has(edge.from)) &&
                (critical.has(edge.to) || bonus.has(edge.to)),
            );
            const onFocus = edge.from === node.id || edge.to === node.id;

            const stroke = inRole
              ? roleAccent
              : onFocus
                ? 'var(--accent)'
                : 'var(--graph-line)';
            const opacity = role ? (inRole ? 0.9 : 0.14) : onFocus ? 0.92 : 0.44;
            const strokeWidth = inRole || onFocus ? 2 : 1.15;

            return (
              <path
                key={`${edge.from}-${edge.to}`}
                d={edgePath(p1.x + cardW / 2, p1.y, p2.x - cardW / 2, p2.y)}
                stroke={stroke}
                strokeWidth={strokeWidth}
                opacity={opacity}
                style={{ color: stroke }}
                markerEnd={inRole || onFocus ? 'url(#academy-arrow)' : undefined}
              />
            );
          })}

          {roleLines.map(({ career, from }) => {
            const source = NODES_BY_ID.get(from);
            if (!source) return null;
            const p1 = nodePos(source);
            const active = role?.id === career.id;
            const layout = ROLE_LAYOUT[career.id];
            const stroke = active
              ? isDark
                ? layout.accentHexDark
                : layout.accentHexLight
              : 'var(--graph-line)';
            return (
              <path
                key={`${from}-${career.id}`}
                d={edgePath(p1.x + cardW / 2, p1.y, 934, layout.panoramaY + 20)}
                stroke={stroke}
                strokeWidth={active ? 2 : 1}
                strokeDasharray={active ? undefined : '4 4'}
                opacity={role ? (active ? 0.88 : 0.08) : 0.28}
              />
            );
          })}
        </g>

        {/* Competency Nodes */}
        {STRUCTURED.map((item) => {
          const p = nodePos(item);
          const selected = item.id === node.id;
          const isCritical = critical.has(item.id);
          const isBonus = bonus.has(item.id);
          const dimmed = Boolean(role) && !isCritical && !isBonus && !selected;
          const related = !role && connected.has(item.id);

          const stroke = selected
            ? 'var(--accent)'
            : isCritical
              ? roleAccent
              : isBonus
                ? roleAccent
                : related
                  ? 'var(--text-muted)'
                  : 'var(--border)';

          const isDemoNode = item.id === 'ip-addressing';
          const subline =
            lens === 'security'
              ? item.securityNote
              : lens === 'diagnostics'
                ? item.diagnosticsNote
                : isDemoNode
                  ? `Демо-образец · ${demoIpStage}`
                  : item.difficulty;

          const subColor =
            lens === 'security'
              ? 'var(--security)'
              : lens === 'diagnostics'
                ? 'var(--diagnostics)'
                : isDemoNode
                  ? 'var(--accent)'
                  : 'var(--text-muted)';

          return (
            <g
              key={item.id}
              role="button"
              tabIndex={0}
              aria-label={`${item.code} ${item.title}`}
              aria-pressed={selected}
              data-graph-node={item.id}
              className="graph-choice"
              transform={`translate(${p.x - cardW / 2} ${p.y - cardH / 2})`}
              onClick={() => onNode(item.id)}
              onKeyDown={(event) => onKeyActivate(event, () => onNode(item.id))}
              style={{ opacity: dimmed ? 0.24 : 1 }}
            >
              <rect
                className="graph-node-box"
                width={cardW}
                height={cardH}
                rx={6}
                fill={selected ? 'var(--graph-selected)' : 'var(--surface)'}
                stroke={stroke}
                strokeWidth={selected ? 2.2 : isCritical ? 1.8 : 1.1}
                strokeDasharray={isBonus && !isCritical ? '4 3' : undefined}
              />
              <text
                className="graph-mono"
                x={11}
                y={17}
                fill={isCritical || selected ? stroke : 'var(--text-subtle)'}
              >
                {item.code}
              </text>
              <text
                className="graph-mono"
                x={cardW - 11}
                y={17}
                textAnchor="end"
                fill={
                  isCritical
                    ? roleAccent
                    : isBonus
                      ? roleAccent
                      : isDemoNode
                        ? 'var(--accent)'
                        : 'var(--text-subtle)'
                }
              >
                {isCritical ? 'Критично' : isBonus ? 'Доп.' : isDemoNode ? 'Демо' : ''}
              </text>
              <text className="graph-node-title" x={11} y={35} fill="var(--text)">
                {fitText(item.shortTitle, panorama ? 20 : 22)}
              </text>
              <text className="graph-caption" x={11} y={50} fill={subColor}>
                {fitText(subline, panorama ? 25 : 28)}
              </text>
            </g>
          );
        })}

        {/* Panorama Right Column: Career Evolution Roles */}
        {panorama &&
          CAREER_ROLES.map((career) => {
            const selected = role?.id === career.id;
            const layout = ROLE_LAYOUT[career.id];
            const accent = isDark ? layout.accentHexDark : layout.accentHexLight;
            return (
              <g
                key={career.id}
                role="button"
                tabIndex={0}
                aria-label={career.title}
                aria-pressed={selected}
                data-graph-role={career.id}
                className="graph-choice"
                transform={`translate(934 ${layout.panoramaY - 4})`}
                onClick={() => onRole(career.id)}
                onKeyDown={(event) => onKeyActivate(event, () => onRole(career.id))}
                style={{ opacity: role && !selected ? 0.42 : 1 }}
              >
                <rect
                  className="graph-node-box"
                  width={412}
                  height={48}
                  rx={6}
                  fill={selected ? 'var(--graph-selected)' : 'var(--surface)'}
                  stroke={selected ? accent : 'var(--border)'}
                  strokeWidth={selected ? 2 : 1.1}
                />
                <text className="graph-node-title" x={14} y={20} fill="var(--text)">
                  {career.title}
                </text>
                <text className="graph-mono" x={398} y={20} textAnchor="end" fill={accent}>
                  {career.categoryLabel}
                </text>
                <text className="graph-caption" x={14} y={37} fill="var(--text-muted)">
                  {career.code} · Критичных направлений: {career.criticalNodeIds.length}
                </text>
              </g>
            );
          })}
      </svg>
    </div>
  );
}
