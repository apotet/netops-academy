import type { JournalPort } from './progress-journal.ts';

export type JournalRecoveryDiagnosis =
  | { readonly available: true }
  | { readonly available: false; readonly issue: 'baseline' | 'legacy' | 'journal' | 'ambiguous-baseline' | 'storage'; readonly key?: string };
type Row = readonly [key: string, value: string];
export interface JournalRecoveryArchive {
  readonly format: 'academy-progress-recovery-v1';
  readonly scope: string;
  readonly versionKey: string;
  readonly binding: string;
  readonly rows: readonly Row[];
  readonly diagnosis: JournalRecoveryDiagnosis;
}
export type JournalRecoveryExport =
  | { readonly ok: true; readonly archive: JournalRecoveryArchive; readonly sha256: string }
  | { readonly ok: false; readonly reason: 'unstable-source' | 'integrity-unavailable' };
type Rejected = {
  readonly ok: false;
  readonly reason: 'invalid-target' | 'invalid-copy' | 'digest-mismatch' | 'incompatible-copy' |
    'integrity-unavailable' | 'conflict' | 'empty' | 'write-unconfirmed' | 'storage-unavailable';
};
export type JournalQuarantineTarget = { readonly scope: string; readonly versionKey: string; readonly quarantineId: string };
export type JournalQuarantineResult = Rejected | { readonly ok: true; readonly effect: 'stored' | 'no-op'; readonly sha256: string };
export type JournalQuarantineRead = Rejected |
  { readonly ok: true; readonly archive: JournalRecoveryArchive; readonly sha256: string };

const format = 'academy-progress-recovery-v1';
const quarantinePrefix = 'netops-academy-recovery-quarantine-v1:';
export const isRecoveryQuarantineKey = (key: string) => key.startsWith(quarantinePrefix);
const hashLike = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const quarantineIdLike = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(id);
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function exactKeys(v: Record<string, unknown>, names: readonly string[]) {
  return Object.keys(v).length === names.length && names.every(name => Object.hasOwn(v, name));
}
function keys(storage: JournalPort, member: (key: string) => boolean) {
  const found = new Set<string>();
  for (let i = 0, size = storage.length; i < size; i++) {
    const k = storage.key(i);
    if (k !== null && member(k)) found.add(k);
  }
  return [...found].sort(compare);
}

async function sha(text: string): Promise<string | undefined> {
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch { return undefined; }
}

const rejected = (reason: Rejected['reason']): Rejected => ({ ok: false, reason });

export function createRecoveryTools(
  storage: JournalPort,
  options: {
    scope: string;
    versionKey: string;
    bindingData: string;
    legacyKeys: readonly string[];
    diagnoseRows: (rows: readonly Row[]) => JournalRecoveryDiagnosis;
  },
) {
  const { scope, versionKey, bindingData, diagnoseRows } = options;
  const legacy = new Set(options.legacyKeys);
  const member = (key: string) => key.startsWith(scope) || legacy.has(key);
  function capture(): Row[] {
    return keys(storage, member).map(key => {
      const value = storage.getItem(key);
      if (value === null) throw new Error('Recovery snapshot changed');
      return [key, value];
    });
  }

  function targetPrefix(target: JournalQuarantineTarget): string | undefined {
    if (!record(target) || !exactKeys(target, ['scope', 'versionKey', 'quarantineId']) ||
        target.scope !== scope || target.versionKey !== versionKey || !quarantineIdLike(target.quarantineId)) return;
    return quarantinePrefix + encodeURIComponent(scope) + ':' +
      encodeURIComponent(versionKey) + ':' + target.quarantineId + ':';
  }

  /** Strict canonical envelope; storage strings are never normalized or decoded/re-encoded. */
  function parse(input: unknown): JournalRecoveryArchive | undefined {
    if (!record(input) || !exactKeys(input, ['format', 'scope', 'versionKey', 'binding', 'rows', 'diagnosis']) ||
        input.format !== format || input.scope !== scope || input.versionKey !== versionKey ||
        !hashLike(input.binding) || !Array.isArray(input.rows) ||
        !record(input.diagnosis) || input.diagnosis.available !== true || !exactKeys(input.diagnosis, ['available'])) return;
    const rows: Row[] = [];
    for (const row of input.rows) {
      if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || typeof row[1] !== 'string' ||
          !member(row[0]) || (rows.length && rows[rows.length - 1][0] >= row[0])) return;
      rows.push([row[0], row[1]]);
    }
    return { format, scope, versionKey, binding: input.binding, rows, diagnosis: { available: true } };
  }

  async function verify(input: unknown, expectedSha256: unknown) {
    if (!hashLike(expectedSha256)) return rejected('invalid-copy');
    let archive: JournalRecoveryArchive | undefined;
    try { archive = parse(input); } catch { return rejected('invalid-copy'); }
    if (!archive) return rejected('invalid-copy');
    // Freeze the exact candidate in local memory before the first await.
    const raw = JSON.stringify(archive);
    const [hash, binding] = await Promise.all([sha(raw), sha(bindingData)]);
    if (!hash || !binding) return rejected('integrity-unavailable');
    if (hash !== expectedSha256) return rejected('digest-mismatch');
    if (archive.binding !== binding || !diagnoseRows(archive.rows).available) return rejected('incompatible-copy');
    return { ok: true as const, archive, raw, sha256: hash };
  }

  async function exportRecovery(): Promise<JournalRecoveryExport> {
    let rows: Row[];
    let diagnosis: JournalRecoveryDiagnosis;
    try {
      rows = capture();
      if (JSON.stringify(rows) !== JSON.stringify(capture())) return { ok: false, reason: 'unstable-source' };
      diagnosis = diagnoseRows(rows);
    } catch { return { ok: false, reason: 'unstable-source' }; }
    const binding = await sha(bindingData);
    if (!binding) return { ok: false, reason: 'integrity-unavailable' };
    const archive: JournalRecoveryArchive = { format, scope, versionKey, binding, rows, diagnosis };
    const checksum = await sha(JSON.stringify(archive));
    return checksum ? { ok: true, archive, sha256: checksum } : { ok: false, reason: 'integrity-unavailable' };
  }

  async function inspectQuarantine(target: JournalQuarantineTarget): Promise<JournalQuarantineRead> {
    const prefix = targetPrefix(target);
    if (!prefix) return rejected('invalid-target');
    try {
      const found = keys(storage, k => k.startsWith(prefix));
      if (!found.length) return rejected('empty');
      if (found.length !== 1) return rejected('conflict');
      const [key] = found, raw = storage.getItem(key);
      if (raw === null) return rejected('write-unconfirmed');
      let copy: unknown;
      try { copy = JSON.parse(raw); } catch { return rejected('invalid-copy'); }
      const result = await verify(copy, key.slice(prefix.length));
      if (!result.ok) return result;
      const after = keys(storage, k => k.startsWith(prefix));
      if (after.length !== 1 || after[0] !== key) return rejected('conflict');
      if (raw !== result.raw || storage.getItem(key) !== raw) return rejected('write-unconfirmed');
      return { ok: true, archive: result.archive, sha256: result.sha256 };
    } catch { return rejected('storage-unavailable'); }
  }

  async function restoreQuarantine(
    target: JournalQuarantineTarget,
    input: unknown,
    expectedSha256: string,
  ): Promise<JournalQuarantineResult> {
    const prefix = targetPrefix(target);
    if (!prefix) return rejected('invalid-target');
    const result = await verify(input, expectedSha256);
    if (!result.ok) return result;
    const key = prefix + result.sha256;
    try {
      const found = keys(storage, k => k.startsWith(prefix));
      if (found.length) {
        return found.length === 1 && found[0] === key && storage.getItem(key) === result.raw ?
          { ok: true, effect: 'no-op', sha256: result.sha256 } : rejected('conflict');
      }
      // A single value preserves the whole copy. Different concurrent copies have different
      // keys, so they cannot replace each other even though localStorage has no compare-and-swap.
      const exists = storage.getItem(key);
      if (exists !== null) return exists === result.raw ?
        { ok: true, effect: 'no-op', sha256: result.sha256 } : rejected('conflict');
      try { storage.setItem(key, result.raw); } catch { return rejected('write-unconfirmed'); }
      const after = keys(storage, k => k.startsWith(prefix));
      if (after.length > 1 || (after.length === 1 && after[0] !== key)) return rejected('conflict');
      if (after.length === 0 || storage.getItem(key) !== result.raw) return rejected('write-unconfirmed');
      return { ok: true, effect: 'stored', sha256: result.sha256 };
    } catch { return rejected('storage-unavailable'); }
  }

  return { exportRecovery, inspectQuarantine, restoreQuarantine };
}
