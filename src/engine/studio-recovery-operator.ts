import { createBoundStudioQuarantine } from './studio-journal.ts';
import type { JournalPort } from './progress-journal.ts';

const markerPrefix = 'netops-academy-recovery-profile-v1:';
const quarantinePrefix = 'netops-academy-recovery-quarantine-v1:';
const tokenPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[a-zA-Z0-9-]{1,80}$/;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value: Record<string, unknown>, fields: readonly string[]) =>
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
const rejected = (reason: 'invalid-plan' | 'wrong-profile' | 'invalid-package' | 'digest-mismatch') =>
  ({ ok: false as const, reason });

export interface StudioRecoveryPlan {
  readonly scope: string;
  readonly versionKey: string;
  readonly quarantineId: string;
  /** Designates the already inspected, disposable target profile. Never comes from the archive. */
  readonly profileToken: string;
  /** Must be recorded and authenticated independently of the copy that will be supplied. */
  readonly expectedSha256: string;
}

function identifiedPlan(input: unknown): StudioRecoveryPlan | undefined {
  if (!record(input) || !exact(input, ['scope', 'versionKey', 'quarantineId', 'profileToken', 'expectedSha256'])) return;
  const { scope, versionKey, quarantineId, profileToken, expectedSha256 } = input;
  if (typeof scope !== 'string' || typeof versionKey !== 'string' || typeof quarantineId !== 'string' ||
      typeof profileToken !== 'string' || typeof expectedSha256 !== 'string' || !idPattern.test(quarantineId) ||
      !tokenPattern.test(profileToken) || !digestPattern.test(expectedSha256)) return;
  return { scope, versionKey, quarantineId, profileToken, expectedSha256 };
}

/**
 * Explicitly unmounted. The supplied port must be native localStorage of a NEW isolated browser profile.
 * Returned methods have no active-reader, import-to-active, journal-dispatch or delete operation.
 */
export function createStudioRecoveryOperator(storage: JournalPort) {
  // The binding instance computes exact identity without consulting live source data.
  const { scope, versionKey } = createBoundStudioQuarantine(storage);

  function connect(input: unknown, prepareEmpty: boolean) {
    let plan: StudioRecoveryPlan | undefined;
    try { plan = identifiedPlan(input); } catch { return rejected('invalid-plan'); }
    if (!plan || plan.scope !== scope || plan.versionKey !== versionKey) return rejected('invalid-plan');
    const { profileToken, expectedSha256, quarantineId } = plan;
    const target = Object.freeze({ scope, versionKey, quarantineId });
    const encodedTarget = encodeURIComponent(scope) + ':' + encodeURIComponent(versionKey) + ':' + quarantineId + ':';
    const marker = markerPrefix + profileToken + ':' + encodedTarget + expectedSha256;
    const expectedMarker = JSON.stringify(plan);
    const allowedQuarantineKey = (key: string) => key === quarantinePrefix + encodedTarget + expectedSha256;

    function hasOnlyOwnKeys(permitEmpty = false) {
      try {
        const size = storage.length;
        const before = storage.getItem(marker);
        if (permitEmpty && size === 0 && before === null) return storage.length === 0;
        if (before !== expectedMarker || size !== 1 && size !== 2) return false;
        const found = new Set<string>();
        for (let i = 0; i < size; i++) {
          const key = storage.key(i);
          if (key === null || key !== marker && !allowedQuarantineKey(key)) return false;
          found.add(key);
        }
        return found.has(marker) && found.size === size && storage.length === size && storage.getItem(marker) === expectedMarker;
      } catch { return false; }
    }

    // Preparation is allowed only as an explicit operation on an empty isolated profile.
    // Competing plans have different marker keys, then both fail closed; no marker is deleted.
    try {
      if (!hasOnlyOwnKeys(prepareEmpty)) return rejected('wrong-profile');
      if (prepareEmpty && storage.getItem(marker) === null) storage.setItem(marker, expectedMarker);
      if (!hasOnlyOwnKeys()) return rejected('wrong-profile');
    } catch { return rejected('wrong-profile'); }

    function visibleKeys() {
      if (!hasOnlyOwnKeys()) throw new Error('Wrong isolation profile');
      const key = quarantinePrefix + encodedTarget + expectedSha256;
      return storage.getItem(key) === null ? [] : [key];
    }

    // This extra port is incapable of reading or writing an active Academy key even if a caller misuses the API.
    const confined: JournalPort = {
      get length() { return visibleKeys().length; },
      key: i => visibleKeys()[i] ?? null,
      getItem(key) {
        if (!hasOnlyOwnKeys() || !allowedQuarantineKey(key)) throw new Error('Wrong isolation profile or key');
        return storage.getItem(key);
      },
      setItem(key, value) {
        if (!hasOnlyOwnKeys() || !allowedQuarantineKey(key)) throw new Error('Wrong isolation profile or key');
        storage.setItem(key, value);
      },
    };
    const { inspectQuarantine, restoreQuarantine } = createBoundStudioQuarantine(confined);

    return {
      ok: true as const,
      async inspect() {
        if (!hasOnlyOwnKeys()) return rejected('wrong-profile');
        const result = await inspectQuarantine(target);
        return hasOnlyOwnKeys() ? result : rejected('wrong-profile');
      },
      async checkCopy(input: unknown) {
        if (!hasOnlyOwnKeys()) return rejected('wrong-profile');
        let archive: unknown;
        try {
          if (!record(input) || !exact(input, ['ok', 'archive', 'sha256']) || input.ok !== true ||
              typeof input.sha256 !== 'string' || !digestPattern.test(input.sha256)) return rejected('invalid-package');
          if (input.sha256 !== expectedSha256) return rejected('digest-mismatch');
          archive = input.archive;
        } catch { return rejected('invalid-package'); }
        const result = await restoreQuarantine(target, archive, expectedSha256);
        return hasOnlyOwnKeys() ? result : rejected('wrong-profile');
      },
    };
  }

  return {
    scope,
    versionKey,
    prepare(input: unknown) {
      const result = connect(input, true);
      return result.ok ? { ok: true as const } : result;
    },
    open(input: unknown) { return connect(input, false); },
  };
}
