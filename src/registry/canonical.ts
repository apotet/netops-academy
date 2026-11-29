/** Stable Academy vocabulary. Neither namespace nor kind is inferred from an ID or a URL. */
export const CANONICAL_NAMESPACES = ['academy', 'demo'] as const;
export const CANONICAL_KINDS = [
  'direction', 'role', 'skill', 'course', 'module', 'lesson', 'practice',
  'practice-scenario', 'practice-objective', 'assessment', 'assessment-bank', 'assessment-question',
] as const;
export type CanonicalNamespace = (typeof CANONICAL_NAMESPACES)[number];
export type CanonicalKind = (typeof CANONICAL_KINDS)[number];

export interface CanonicalTarget {
  readonly namespace: CanonicalNamespace;
  readonly kind: CanonicalKind;
  readonly id: string;
  /** Unversioned lookup is accepted only if exactly one revision is present. */
  readonly revision?: number;
}

export interface CanonicalRef extends CanonicalTarget {
  readonly revision: number;
}

export interface CanonicalDefinition extends CanonicalRef {
  /**
   * Optional stable source identity where known to be one-to-one (e.g. lesson contentKey).
   * Multiple revisions of the same canonical ID may own it, never a different ID.
   * Do not use this for a shared scenario, excerpt or asset.
   */
  readonly sourceKey?: string;
}

export interface CanonicalAlias {
  readonly from: CanonicalRef;
  readonly to: CanonicalTarget;
}

export const CANONICAL_ERROR_CODES = [
  'invalid-reference', 'definition-conflict', 'source-conflict', 'alias-conflict',
  'alias-shadow', 'alias-boundary', 'ambiguous-target', 'missing-target', 'alias-cycle',
] as const;
export type CanonicalErrorCode = (typeof CANONICAL_ERROR_CODES)[number];

export class CanonicalIndexError extends Error {
  readonly code: CanonicalErrorCode;

  constructor(code: CanonicalErrorCode, subject: string) {
    super(`${code}: ${subject}`);
    this.name = 'CanonicalIndexError';
    this.code = code;
  }
}

export interface CanonicalIndex {
  /** Exact canonical definitions; excludes aliases. */
  readonly definitions: readonly CanonicalDefinition[];
  /** Returns undefined for a well-formed missing lookup; rejects an ambiguous lookup. */
  resolve(target: CanonicalTarget): CanonicalDefinition | undefined;
}

const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const validId = (input: unknown): input is string => typeof input === 'string' && idPattern.test(input);
const validRevision = (input: unknown): input is number =>
  typeof input === 'number' && Number.isSafeInteger(input) && input > 0;

const group = (item: CanonicalTarget) => `${item.namespace}:${item.kind}:${item.id}`;
const exact = (item: CanonicalRef) => `${group(item)}@${item.revision}`;
const label = (item: CanonicalTarget) => item.revision === undefined ? group(item) : `${group(item)}@${item.revision}`;
const problem = (code: CanonicalErrorCode, subject: string): never => { throw new CanonicalIndexError(code, subject); };

function validate(target: CanonicalTarget, requireRevision: boolean): void {
  if (!target || !CANONICAL_NAMESPACES.includes(target.namespace) || !CANONICAL_KINDS.includes(target.kind) ||
      !validId(target.id) || ((requireRevision || target.revision !== undefined) && !validRevision(target.revision))) {
    problem('invalid-reference', 'expected explicit namespace, kind, stable id and a positive revision when required');
  }
}

/** No registrations, storage, network, content loaders or UI; fail closed at assembly. */
export function createCanonicalIndex(
  definitions: readonly CanonicalDefinition[],
  aliases: readonly CanonicalAlias[] = [],
): CanonicalIndex {
  const byExact = new Map<string, CanonicalDefinition>();
  const aliasTargets = new Map<string, CanonicalTarget>();
  const groupMembers = new Map<string, Set<string>>();
  const sourceOwners = new Map<string, string>();
  const resolvedAliases = new Map<string, CanonicalDefinition>();

  function member(ref: CanonicalRef) {
    const key = group(ref);
    const members = groupMembers.get(key) ?? new Set<string>();
    members.add(exact(ref));
    groupMembers.set(key, members);
  }

  for (const candidate of definitions) {
    validate(candidate, true);
    const { namespace, kind, id, revision, sourceKey } = candidate;
    const definition = Object.freeze({ namespace, kind, id, revision, ...(sourceKey === undefined ? {} : { sourceKey }) });
    const key = exact(definition);
    if (byExact.has(key)) problem('definition-conflict', key);
    if (sourceKey !== undefined) {
      if (!validId(sourceKey)) problem('invalid-reference', `invalid source key for ${key}`);
      const source = `${namespace}:${kind}:${sourceKey}`;
      const owner = sourceOwners.get(source);
      if (owner !== undefined && owner !== id) problem('source-conflict', source);
      sourceOwners.set(source, id);
    }
    byExact.set(key, definition);
    member(definition);
  }

  for (const alias of aliases) {
    validate(alias?.from, true);
    validate(alias?.to, false);
    const key = exact(alias.from);
    const { namespace, kind, id, revision } = alias.to;
    if (alias.from.namespace !== namespace || alias.from.kind !== kind) problem('alias-boundary', key);
    if (byExact.has(key)) problem('alias-shadow', key);
    if (aliasTargets.has(key)) problem('alias-conflict', key);
    aliasTargets.set(key, Object.freeze({ namespace, kind, id, revision }));
    member(alias.from);
  }

  function lookupKey(target: CanonicalTarget): string | undefined {
    const base = group(target);
    if (target.revision !== undefined) {
      const key = label(target);
      return groupMembers.get(base)?.has(key) ? key : undefined;
    }
    const members = groupMembers.get(base);
    if (!members) return;
    if (members.size !== 1) problem('ambiguous-target', base);
    return members.values().next().value;
  }

  for (const start of aliasTargets.keys()) {
    if (resolvedAliases.has(start)) continue;
    const seen = new Set<string>();
    let current = start;
    for (;;) {
      const terminal = byExact.get(current) ?? resolvedAliases.get(current);
      if (terminal) {
        for (const alias of seen) resolvedAliases.set(alias, terminal);
        break;
      }
      if (seen.has(current)) problem('alias-cycle', current);
      seen.add(current);
      const target = aliasTargets.get(current) ?? problem('missing-target', current);
      current = lookupKey(target) ?? problem('missing-target', label(target));
    }
  }

  return Object.freeze({
    definitions: Object.freeze([...byExact.values()]),
    resolve(target: CanonicalTarget) {
      validate(target, false);
      const key = lookupKey(target);
      if (key !== undefined) return byExact.get(key) ?? resolvedAliases.get(key);
    },
  });
}
