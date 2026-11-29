import { sameRef } from '../contracts/catalog.ts';
import type { Catalog, ContractRef } from '../contracts/types.ts';
import { academyPathHref, type AcademySurface } from './navigation.ts';

type CourseTarget = { readonly kind: 'course'; readonly course: ContractRef };
type ModuleTarget = { readonly kind: 'module'; readonly course: ContractRef; readonly module: ContractRef };
type ActivityKind = 'lesson' | 'practice' | 'assessment';
type ActivityTarget = {
  readonly kind: ActivityKind;
  readonly course: ContractRef;
  readonly module: ContractRef;
  readonly activity: ContractRef;
};
export type AcademyResourceTarget = CourseTarget | ModuleTarget | ActivityTarget;
export interface AcademyResourceRoute {
  readonly target: AcademyResourceTarget;
  readonly returnTo?: AcademyResourceTarget;
}
type LinkLocation = Pick<URL, 'pathname' | 'search' | 'hash'>;
type LinkRead = { readonly status: 'absent' | 'invalid' } |
  { readonly status: 'resolved'; readonly route: AcademyResourceRoute };

const TARGET = 'academy-target';
const RETURN = 'academy-return';
const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const basePattern = /^\/(?:[a-zA-Z0-9_-]+\/)*$/;
const SURFACE: Readonly<Record<AcademyResourceTarget['kind'], AcademySurface>> = {
  course: 'overview', module: 'overview', lesson: 'textbook', practice: 'practice', assessment: 'progress',
};

function encodeRef(ref: ContractRef): string {
  if (ref.id.length > 80 || !idPattern.test(ref.id) ||
      !Number.isSafeInteger(ref.revision) || ref.revision < 1) throw new Error('Invalid Academy reference');
  return ref.id + '.' + ref.revision;
}

function encode(target: AcademyResourceTarget): string {
  const course = encodeRef(target.course);
  if (target.kind === 'course') return 'v1.course.' + course;
  const module = encodeRef(target.module);
  if (target.kind === 'module') return 'v1.module.' + course + '.' + module;
  if (!Object.hasOwn(SURFACE, target.kind)) throw new Error('Unknown Academy target kind');
  return 'v1.' + target.kind + '.' + course + '.' + module + '.' + encodeRef(target.activity);
}

function isInCatalog(catalog: Catalog, target: AcademyResourceTarget): boolean {
  const course = catalog.courses.find(c => sameRef(c, target.course));
  if (target.kind === 'course') return !!course;
  const module = course?.modules.find(m => sameRef(m, target.module));
  if (target.kind === 'module') return !!module;
  if (!module) return false;
  if (target.kind === 'lesson') return module.lessons.some(l => sameRef(l, target.activity));
  const reference = module[target.kind];
  const resources = target.kind === 'practice' ? catalog.practices : catalog.assessments;
  return !!reference && sameRef(reference, target.activity) && resources.some(r => sameRef(r, reference));
}

// A return cannot broaden access or move into another module or course.
function canReturn(target: AcademyResourceTarget, origin: AcademyResourceTarget): boolean {
  if (!sameRef(target.course, origin.course) || encode(target) === encode(origin)) return false;
  return origin.kind === 'course' || (target.kind !== 'course' && sameRef(target.module, origin.module));
}

const copyRef = ({ id, revision }: ContractRef): ContractRef => Object.freeze({ id, revision });
function copyTarget(target: AcademyResourceTarget): AcademyResourceTarget {
  const course = copyRef(target.course);
  if (target.kind === 'course') return Object.freeze({ kind: target.kind, course });
  const module = copyRef(target.module);
  if (target.kind === 'module') return Object.freeze({ kind: target.kind, course, module });
  return Object.freeze({ kind: target.kind, course, module, activity: copyRef(target.activity) });
}

/**
 * Catalog membership is necessary but not sufficient: the host must explicitly list mounted targets.
 * Caller supplies the already-validated catalog and deployment path. Never derive either from the URL.
 */
export function createAcademyResourceNavigation(
  catalog: Catalog, mounted: readonly AcademyResourceTarget[], basePath: string,
) {
  if (!basePattern.test(basePath)) throw new Error('Invalid Academy base path');
  const byKey = new Map<string, AcademyResourceTarget>();
  for (const target of mounted) {
    const key = encode(target);
    if (byKey.has(key) || !isInCatalog(catalog, target)) throw new Error('Invalid Academy mounted target: ' + key);
    byKey.set(key, copyTarget(target));
  }

  const resolve = (target: AcademyResourceTarget) => {
    try { return byKey.get(encode(target)); } catch { return undefined; }
  };

  function read(location: LinkLocation): LinkRead {
    if (location.pathname !== basePath || location.search.length > 4096) return { status: 'invalid' };
    const params = new URLSearchParams(location.search);
    const targets = params.getAll(TARGET);
    const origins = params.getAll(RETURN);
    if (targets.length === 0) return { status: origins.length ? 'invalid' : 'absent' };
    if (targets.length !== 1) return { status: 'invalid' };
    const target = byKey.get(targets[0]);
    if (!target || location.hash !== '#' + SURFACE[target.kind]) return { status: 'invalid' };
    const origin = origins.length === 1 ? byKey.get(origins[0]) : undefined;
    const route = origin && canReturn(target, origin) ? { target, returnTo: origin } : { target };
    return { status: 'resolved', route };
  }

  function write(target: AcademyResourceTarget, returnTo?: AcademyResourceTarget): string | undefined {
    const canonical = resolve(target);
    if (!canonical) return;
    const params = new URLSearchParams([[TARGET, encode(canonical)]]);
    const origin = returnTo ? resolve(returnTo) : undefined;
    if (origin && canReturn(canonical, origin)) params.set(RETURN, encode(origin));
    return academyPathHref(basePath, params, SURFACE[canonical.kind]);
  }

  function returnHref(route: AcademyResourceRoute): string | undefined {
    const current = resolve(route.target);
    const origin = route.returnTo ? resolve(route.returnTo) : undefined;
    return current && origin && canReturn(current, origin) ? write(origin) : undefined;
  }

  return { read, write, returnHref };
}
