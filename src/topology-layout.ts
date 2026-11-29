import type { AcademyDirectionId, AcademyRoleId } from './topology.ts';

interface GraphPoint {
  readonly x: number;
  readonly y: number;
}

interface DirectionLayout {
  readonly corePos: GraphPoint;
  readonly panoramaPos: GraphPoint;
}

interface RoleLayout {
  readonly panoramaY: number;
  readonly accentHexLight: string;
  readonly accentHexDark: string;
}

// Studio's existing base coordinates. Renderer offsets and mode switching stay in MapGraph.
export const DIRECTION_LAYOUT = {
  'net-basics': { corePos: { x: 112, y: 112 }, panoramaPos: { x: 105, y: 120 } },
  'cables-optics-poe': { corePos: { x: 112, y: 242 }, panoramaPos: { x: 105, y: 270 } },
  'linux-net': { corePos: { x: 112, y: 372 }, panoramaPos: { x: 105, y: 420 } },
  'osi-tcpip': { corePos: { x: 344, y: 82 }, panoramaPos: { x: 325, y: 90 } },
  'switching': { corePos: { x: 344, y: 188 }, panoramaPos: { x: 325, y: 210 } },
  'ip-addressing': { corePos: { x: 344, y: 294 }, panoramaPos: { x: 325, y: 330 } },
  'transport-protocols': { corePos: { x: 344, y: 400 }, panoramaPos: { x: 325, y: 450 } },
  'routing': { corePos: { x: 584, y: 66 }, panoramaPos: { x: 550, y: 74 } },
  'bgp-wan': { corePos: { x: 584, y: 156 }, panoramaPos: { x: 550, y: 174 } },
  'network-services': { corePos: { x: 584, y: 246 }, panoramaPos: { x: 550, y: 274 } },
  'wireless': { corePos: { x: 584, y: 336 }, panoramaPos: { x: 550, y: 374 } },
  'ip-telephony': { corePos: { x: 584, y: 424 }, panoramaPos: { x: 550, y: 474 } },
  'network-design': { corePos: { x: 822, y: 92 }, panoramaPos: { x: 785, y: 105 } },
  'cloud-virtual-net': { corePos: { x: 822, y: 198 }, panoramaPos: { x: 785, y: 225 } },
  'net-automation': { corePos: { x: 822, y: 304 }, panoramaPos: { x: 785, y: 345 } },
  'industrial-networks': { corePos: { x: 822, y: 410 }, panoramaPos: { x: 785, y: 465 } },
  'network-security': { corePos: { x: 0, y: 0 }, panoramaPos: { x: 0, y: 0 } },
  'monitoring-diagnostics': { corePos: { x: 0, y: 0 }, panoramaPos: { x: 0, y: 0 } },
} as const satisfies Record<AcademyDirectionId, DirectionLayout>;

// Studio's existing role-lane positions and per-theme accents.
export const ROLE_LAYOUT = {
  'network-engineer': { panoramaY: 54, accentHexLight: '#0f766e', accentHexDark: '#2dd4bf' },
  'network-architect': { panoramaY: 112, accentHexLight: '#1d4ed8', accentHexDark: '#38bdf8' },
  'net-automation-eng': { panoramaY: 170, accentHexLight: '#0369a1', accentHexDark: '#60a5fa' },
  'netsec': { panoramaY: 228, accentHexLight: '#be123c', accentHexDark: '#fb7185' },
  'ot-engineer': { panoramaY: 286, accentHexLight: '#c2410c', accentHexDark: '#fb923c' },
  'sysadmin': { panoramaY: 344, accentHexLight: '#475569', accentHexDark: '#94a3b8' },
  'cloud-engineer': { panoramaY: 402, accentHexLight: '#0284c7', accentHexDark: '#38bdf8' },
  'devops': { panoramaY: 460, accentHexLight: '#6d28d9', accentHexDark: '#a78bfa' },
  'sre': { panoramaY: 518, accentHexLight: '#b45309', accentHexDark: '#fbbf24' },
} as const satisfies Record<AcademyRoleId, RoleLayout>;
