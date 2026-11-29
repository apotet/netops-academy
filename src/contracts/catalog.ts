import { CONTRACT_SCHEMA_VERSION } from './types.ts';
import type { Catalog, ContractId, ContractRef, CourseModule } from './types.ts';

export const EMPTY_CATALOG: Catalog = Object.freeze({
  schemaVersion: CONTRACT_SCHEMA_VERSION,
  courses: Object.freeze([]),
  practices: Object.freeze([]),
  assessments: Object.freeze([]),
});

function must(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const validId = (id: string) => typeof id === 'string' && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id);
const text = (value: string) => typeof value === 'string' && value.trim().length > 0;
const unique = (values: readonly string[]) => new Set(values).size === values.length;

function checkRef(ref: ContractRef, context: string) {
  must(validId(ref.id), `${context}: invalid id ${ref.id}`);
  must(Number.isSafeInteger(ref.revision) && ref.revision > 0, `${context}: invalid revision`);
}

export function sameRef(left: ContractRef, right: ContractRef): boolean {
  return left.id === right.id && left.revision === right.revision;
}

function indexUnique<T extends ContractRef>(values: readonly T[], context: string) {
  const index = new Map<ContractId, T>();
  for (const value of values) {
    checkRef(value, context);
    must(!index.has(value.id), `${context}: duplicate id ${value.id}`);
    index.set(value.id, value);
  }
  return index;
}

function checkIdList(ids: readonly ContractId[], context: string) {
  must(ids.every(validId) && unique(ids), `${context}: invalid or duplicate ids`);
}

function checkPrerequisites(modules: ReadonlyMap<ContractId, CourseModule>, context: string) {
  const visited = new Set<ContractId>();
  const active = new Set<ContractId>();
  function visit(id: ContractId) {
    must(!active.has(id), `${context}: prerequisite cycle at ${id}`);
    if (visited.has(id)) return;
    const module = modules.get(id);
    must(module, `${context}: missing prerequisite ${id}`);
    active.add(id);
    for (const dependency of module.prerequisiteModuleIds) visit(dependency);
    active.delete(id);
    visited.add(id);
  }
  for (const id of modules.keys()) visit(id);
}

/** Fail closed before exposing a catalog with ambiguous, orphaned or stale references. */
export function validateCatalog(catalog: Catalog, directions: ReadonlySet<ContractId>): void {
  must(catalog.schemaVersion === CONTRACT_SCHEMA_VERSION, 'catalog: unsupported schema version');
  const courses = indexUnique(catalog.courses, 'courses');
  const practices = indexUnique(catalog.practices, 'practices');
  const assessments = indexUnique(catalog.assessments, 'assessments');

  for (const p of practices.values()) {
    must(p.runner === 'simulator' || p.runner === 'cli', `practice ${p.id}: unsupported runner`);
    must(validId(p.scenarioKey) && p.objectives.length > 0, `practice ${p.id}: missing scenario or objectives`);
    checkIdList(p.objectives, `practice ${p.id}`);
  }
  for (const a of assessments.values()) {
    must(validId(a.bankKey), `assessment ${a.id}: invalid bank key`);
    checkIdList(a.questionIds, `assessment ${a.id}`);
    must(a.questionIds.length >= 5, `assessment ${a.id}: at least five questions required`);
    must(Number.isSafeInteger(a.passingCorrect) && a.passingCorrect > 0 && a.passingCorrect <= a.questionIds.length,
      `assessment ${a.id}: invalid passing threshold`);
  }
  for (const course of courses.values()) {
    must(text(course.title) && directions.has(course.directionId), `course ${course.id}: missing title or direction`);
    must(course.modules.length > 0, `course ${course.id}: no accepted module`);
    const modules = indexUnique(course.modules, `course ${course.id}`);
    for (const module of modules.values()) {
      must(text(module.title), `module ${module.id}: missing title`);
      must(module.lessons.length > 0 || module.practice || module.assessment, `module ${module.id}: no completable activity`);
      checkIdList(module.prerequisiteModuleIds, `module ${module.id}: prerequisites`);
      for (const l of indexUnique(module.lessons, `module ${module.id}: lessons`).values()) {
        must(validId(l.contentKey), `lesson ${l.id}: invalid content key`);
      }
      if (module.practice) {
        const p = practices.get(module.practice.id);
        must(p && sameRef(module.practice, p), `module ${module.id}: missing or stale practice`);
      }
      if (module.assessment) {
        const a = assessments.get(module.assessment.id);
        must(a && sameRef(module.assessment, a), `module ${module.id}: missing or stale assessment`);
      }
    }
    checkPrerequisites(modules, `course ${course.id}`);
  }
}
