export const ACADEMY_SURFACES = ['overview', 'map', 'textbook', 'practice', 'progress'] as const;
export type AcademySurface = (typeof ACADEMY_SURFACES)[number];

export interface AcademyFrame {
  readonly surface: AcademySurface;
  readonly lessonId: string;
  readonly nodeId: string;
  readonly roleId: string | null;
}
export interface AcademyRoute extends AcademyFrame {
  readonly origins: readonly AcademyFrame[];
}
export interface AcademyNavigationSpec {
  readonly firstLesson: string;
  readonly defaultNode: string;
  readonly lessonIds: ReadonlySet<string>;
  readonly nodeIds: ReadonlySet<string>;
  readonly roleIds: ReadonlySet<string>;
}

const originsLimit = 5;
const isSurface = (value: string): value is AcademySurface => ACADEMY_SURFACES.some(s => value === s);

function frame(
  surface: AcademySurface,
  l: string | null,
  n: string | null,
  r: string | null,
  spec: AcademyNavigationSpec,
): AcademyFrame {
  return {
    surface,
    lessonId: l && spec.lessonIds.has(l) ? l : spec.firstLesson,
    nodeId: n && spec.nodeIds.has(n) ? n : spec.defaultNode,
    roleId: r && spec.roleIds.has(r) ? r : null,
  };
}

function sameFrame(a: AcademyFrame, b: AcademyFrame) {
  return a.surface === b.surface && a.lessonId === b.lessonId && a.nodeId === b.nodeId && a.roleId === b.roleId;
}

function encodeOrigin(value: AcademyFrame) {
  return [value.surface, value.lessonId, value.nodeId, value.roleId ?? ''].join('.');
}

function decodeOrigin(value: string, spec: AcademyNavigationSpec): AcademyFrame | undefined {
  if (value.length > 250) return;
  const parts = value.split('.');
  if (parts.length !== 4) return;
  const [surface, lesson, node, role] = parts;
  if (!isSurface(surface) || !spec.lessonIds.has(lesson) || !spec.nodeIds.has(node) ||
    role !== '' && !spec.roleIds.has(role)) return;
  return frame(surface, lesson, node, role, spec);
}

export function readAcademyRoute(hash: string, search: string, spec: AcademyNavigationSpec): AcademyRoute {
  const hashValue = hash.slice(1);
  const surface = isSurface(hashValue) ? hashValue : 'overview';
  const params = new URLSearchParams(search);
  const main = frame(surface, params.get('lesson'), params.get('node'), params.get('role'), spec);
  const origins = isSurface(hashValue)
    ? params.getAll('from').slice(0, originsLimit)
      .map(raw => decodeOrigin(raw, spec))
      .filter((item): item is AcademyFrame => !!item && !sameFrame(item, main))
    : [];
  return { ...main, origins };
}

// Shared by legacy and versioned navigation; the caller supplies the static app path.
export function academyPathHref(pathname: string, params: URLSearchParams, surface: AcademySurface): string {
  const query = params.toString();
  return `${pathname}${query ? '?' + query : ''}#${surface}`;
}

export function writeAcademyRoute(url: URL, route: AcademyRoute, spec: AcademyNavigationSpec): string {
  const params = new URLSearchParams(url.search);
  for (const key of ['lesson', 'node', 'role', 'from']) params.delete(key);
  if (route.lessonId !== spec.firstLesson && spec.lessonIds.has(route.lessonId)) params.set('lesson', route.lessonId);
  if (route.nodeId !== spec.defaultNode && spec.nodeIds.has(route.nodeId)) params.set('node', route.nodeId);
  if (route.roleId && spec.roleIds.has(route.roleId)) params.set('role', route.roleId);
  for (const origin of route.origins.slice(0, originsLimit)) params.append('from', encodeOrigin(origin));
  return academyPathHref(url.pathname, params, route.surface);
}

export function navigateAcademy(
  current: AcademyRoute, surface: AcademySurface, spec: AcademyNavigationSpec,
  options: { readonly rememberOrigin?: boolean; readonly lessonId?: string } = {},
): AcademyRoute {
  const next = frame(surface, options.lessonId ?? current.lessonId, current.nodeId, current.roleId, spec);
  if (!options.rememberOrigin) return { ...next, origins: [] };
  if (sameFrame(next, current)) return current;
  const { origins, ...origin } = current;
  return { ...next, origins: [origin, ...origins].filter(item => !sameFrame(item, next)).slice(0, originsLimit) };
}

export function returnAcademy(current: AcademyRoute, spec: AcademyNavigationSpec): AcademyRoute {
  const [origin, ...origins] = current.origins;
  if (origin) return { ...origin, origins };
  return navigateAcademy(current, current.surface === 'practice' ? 'textbook' : 'map', spec);
}
