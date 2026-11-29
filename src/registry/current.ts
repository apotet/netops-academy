import { ACADEMY_NODES, CAREER_ROLES } from '../topology.ts';
import {
  DEMO_ASSESSMENT, DEMO_COURSE, DEMO_LESSONS, DEMO_MODULE, DEMO_PRACTICE,
} from '../demo/ipDemoModule.ts';
import {
  createCanonicalIndex, type CanonicalAlias, type CanonicalDefinition, type CanonicalKind,
} from './canonical.ts';

function demo(kind: CanonicalKind, id: string, revision: number): CanonicalDefinition {
  return { namespace: 'demo', kind, id, revision };
}

/**
 * Existing factual definitions only. Directions and roles predate revisions; 1 is
 * the initial registry revision for their existing navigation IDs and changes no link.
 * No skill definitions, aliases, active curriculum, or future lab registrations are invented.
 */
const CURRENT_CANONICAL_DEFINITIONS = [
  ...ACADEMY_NODES.map(({ id }) => ({ namespace: 'academy', kind: 'direction', id, revision: 1 } as const)),
  ...CAREER_ROLES.map(({ id }) => ({ namespace: 'academy', kind: 'role', id, revision: 1 } as const)),
  demo('course', DEMO_COURSE.id, DEMO_COURSE.revision),
  demo('module', DEMO_MODULE.id, DEMO_MODULE.revision),
  ...DEMO_LESSONS.map(({ id, revision, contentKey }) => ({ ...demo('lesson', id, revision), sourceKey: contentKey })),
  demo('practice', DEMO_PRACTICE.id, DEMO_PRACTICE.revision),
  demo('practice-scenario', DEMO_PRACTICE.scenarioKey, DEMO_PRACTICE.revision),
  ...DEMO_PRACTICE.objectives.map(id => demo('practice-objective', id, DEMO_PRACTICE.revision)),
  demo('assessment', DEMO_ASSESSMENT.id, DEMO_ASSESSMENT.revision),
  demo('assessment-bank', DEMO_ASSESSMENT.bankKey, DEMO_ASSESSMENT.revision),
  ...DEMO_ASSESSMENT.questionIds.map(id => demo('assessment-question', id, DEMO_ASSESSMENT.revision)),
] satisfies readonly CanonicalDefinition[];

const CURRENT_CANONICAL_ALIASES = Object.freeze([] as CanonicalAlias[]);

export function createCurrentCanonicalIndex() {
  return createCanonicalIndex(CURRENT_CANONICAL_DEFINITIONS, CURRENT_CANONICAL_ALIASES);
}
