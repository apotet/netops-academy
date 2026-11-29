import type { AcademyNavigationSpec } from '../../engine/navigation.ts';
import type { LabReturnContext } from './types.ts';

export interface LabNavigation {
  readonly spec: AcademyNavigationSpec;
  readonly origin?: unknown;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reuse Academy's allowlisted identities, never an arbitrary URL or DOM selector. */
export function createLabReturnContext({ origin, spec }: LabNavigation): LabReturnContext {
  if (!spec.lessonIds.has(spec.firstLesson) || !spec.nodeIds.has(spec.defaultNode)) {
    throw new Error('Invalid Academy navigation defaults');
  }
  if (record(origin) && origin.surface === 'textbook' && typeof origin.lessonId === 'string' &&
    spec.lessonIds.has(origin.lessonId) && typeof origin.nodeId === 'string' && spec.nodeIds.has(origin.nodeId) &&
    (origin.roleId === null || typeof origin.roleId === 'string' && spec.roleIds.has(origin.roleId))) {
    return Object.freeze({
      safeLanding: 'textbook',
      frame: Object.freeze({ surface: 'textbook' as const, lessonId: origin.lessonId, nodeId: origin.nodeId, roleId: origin.roleId }),
    });
  }
  return Object.freeze({
    safeLanding: 'practice',
    frame: Object.freeze({ surface: 'practice' as const, lessonId: spec.firstLesson, nodeId: spec.defaultNode, roleId: null }),
  });
}
