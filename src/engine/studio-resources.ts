import { DEMO_CATALOG, DEMO_COURSE, DEMO_MODULE } from '../demo/ipDemoModule.ts';
import type { ContractRef } from '../contracts/types.ts';
import { createCurrentCanonicalIndex, STUDIO_DEMO_PRACTICE } from '../registry/current.ts';
import { createAcademyResourceNavigation, type AcademyResourceTarget } from './resource-navigation.ts';

const TARGET = 'academy-target';
const RETURN = 'academy-return';
const locationHasExactLink = (params: URLSearchParams) => params.has(TARGET) || params.has(RETURN);
const ref = ({ id, revision }: ContractRef) => ({ id, revision });

/** Enumerated renderers only, for the existing IP demo. No generic content loader or Lab Core runtime. */
export function createStudioResourceBridge(basePath: string) {
  const course = ref(DEMO_COURSE);
  const module = ref(DEMO_MODULE);
  const lessons = new Map(DEMO_MODULE.lessons.map(lesson =>
    [lesson.id, { kind: 'lesson', course, module, activity: ref(lesson) }] as const));
  const practice = { kind: 'practice', course, module, activity: ref(STUDIO_DEMO_PRACTICE) } as const;
  const mounted = [...lessons.values(), practice];
  const registry = createCurrentCanonicalIndex();
  for (const item of [
    { ...course, kind: 'course' }, { ...module, kind: 'module' },
    ...mounted.map(target => ({ ...target.activity, kind: target.kind })),
  ] as const) {
    if (!registry.resolve({ namespace: 'demo', ...item })) throw new Error('Studio resource is not registered');
  }
  const codec = createAcademyResourceNavigation(DEMO_CATALOG, mounted, basePath);

  return {
    read(location: Pick<URL, 'pathname' | 'search' | 'hash'>) {
      // The legacy router remains authoritative only when neither exact query key is present.
      if (!locationHasExactLink(new URLSearchParams(location.search))) return { status: 'absent' } as const;
      return codec.read(location);
    },
    lessonHref(lessonId: string, origin?: AcademyResourceTarget) {
      const target = lessons.get(lessonId);
      return target ? codec.write(target, origin) : undefined;
    },
    practiceHref(origin?: AcademyResourceTarget) {
      return codec.write(practice, origin);
    },
    returnHref: codec.returnHref,
  };
}

/** Explicit user navigation can leave exact mode; plain legacy URLs keep all other query behavior. */
export function withoutStudioResourceLink(url: URL): URL {
  const clean = new URL(url.href);
  if (locationHasExactLink(clean.searchParams)) {
    clean.searchParams.delete(TARGET);
    clean.searchParams.delete(RETURN);
  }
  return clean;
}
