import { validLabId } from '../laboratories/core/topology.ts';
import type { PracticeAttempt, PracticeInspection, PracticeReceipt } from '../laboratories/core/practice-receipt.ts';
import type { StoragePort } from './storage.ts';

export const STUDIO_PRACTICE_JOURNAL_SCOPE = 'netops-academy-practice-receipts-v1:';

type Save = { readonly ok: true; readonly effect: 'recorded' | 'reset' | 'no-op' } |
  { readonly ok: false; readonly reason: 'invalid-attempt' | 'incomplete' | 'reset' | 'unreadable' | 'write-failed' | 'unconfirmed' };
type Reset = PracticeAttempt & { readonly schema: 1; readonly kind: 'practice-reset' };
const refKey = (ref: PracticeAttempt['scenario']) => ref.id + '.' + ref.revision;
const attemptKey = (a: PracticeAttempt) => [
  a.scenario, a.practice, a.adapter, a.topology,
].map(refKey).join(':') + ':' + a.attemptId + ':' + a.resetIndex;
const rowKey = (row: PracticeReceipt | Reset) =>
  STUDIO_PRACTICE_JOURNAL_SCOPE + (row.kind === 'practice-reset' ? 'x:' : 'r:') + attemptKey(row);
const resetOf = (attempt: PracticeAttempt): Reset => ({ ...attempt, schema: 1, kind: 'practice-reset' });
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const positiveRevision = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const exactRef = (value: unknown) => object(value) && exact(value, ['id', 'revision']) &&
  validLabId(value.id) && positiveRevision(value.revision);
const fields = ['attemptId', 'resetIndex', 'scenario', 'practice', 'adapter', 'topology', 'schema', 'kind'];

function decode(raw: string, key: string): PracticeReceipt | Reset {
  const val: unknown = JSON.parse(raw.length <= 12_000 ? raw : 'invalid');
  if (!object(val) || val.schema !== 1 || !validLabId(val.attemptId) ||
      typeof val.resetIndex !== 'number' || !Number.isSafeInteger(val.resetIndex) || val.resetIndex < 0 ||
      ![val.scenario, val.practice, val.adapter, val.topology].every(exactRef)) throw new Error('Invalid practice journal row');
  if (val.kind === 'practice-reset') {
    if (!exact(val, fields)) throw new Error('Invalid practice reset row');
  } else if (val.kind !== 'practice-receipt' || !exact(val, [...fields, 'execution', 'outcome', 'credit', 'goalIds']) ||
      val.execution !== 'simulation' || val.outcome !== 'passed' || val.credit !== 'none' || !Array.isArray(val.goalIds) ||
      !val.goalIds.length || !val.goalIds.every(validLabId) || new Set(val.goalIds).size !== val.goalIds.length) {
    throw new Error('Invalid practice receipt row');
  }
  const row = val as unknown as PracticeReceipt | Reset;
  if (rowKey(row) !== key) throw new Error('Practice row does not match key');
  return row;
}

/**
 * Side journal, never part of ModuleProgress/recovery. Trusted app code binds the
 * inspector from its live registry; no action takes a stored or caller-built receipt.
 */
export function createStudioPracticeJournal<Session>(
  storage: StoragePort & Pick<Storage, 'length' | 'key'>,
  inspect: (session: Session) => PracticeInspection | undefined,
) {
  function write(session: Session, kind: 'receipt' | 'reset'): Save {
    let checked;
    try { checked = inspect(session); } catch { return { ok: false, reason: 'invalid-attempt' }; }
    if (!checked) return { ok: false, reason: 'invalid-attempt' };
    const reset = resetOf(checked.attempt);
    const resetKey = rowKey(reset);
    const receipt = checked.receipt;
    if (kind === 'receipt' && !receipt) return { ok: false, reason: 'incomplete' };
    const row = kind === 'reset' ? reset : receipt!;
    const key = rowKey(row);
    const intended = JSON.stringify(row);
    try {
      const existingReset = storage.getItem(resetKey);
      if (existingReset !== null) {
        decode(existingReset, resetKey);
        if (kind === 'receipt') return { ok: false, reason: 'reset' };
      }
      if (kind === 'reset') {
        const receiptKey = STUDIO_PRACTICE_JOURNAL_SCOPE + 'r:' + attemptKey(checked.attempt);
        const previousReceipt = storage.getItem(receiptKey);
        if (previousReceipt !== null) decode(previousReceipt, receiptKey);
      }
      const prior = storage.getItem(key);
      if (prior !== null) {
        decode(prior, key);
        if (prior !== intended) return { ok: false, reason: 'unreadable' };
        if (kind === 'receipt') {
          const concurrentReset = storage.getItem(resetKey);
          if (concurrentReset !== null) {
            decode(concurrentReset, resetKey);
            return { ok: false, reason: 'reset' };
          }
        }
        return { ok: true, effect: 'no-op' };
      }
    } catch { return { ok: false, reason: 'unreadable' }; }
    try { storage.setItem(key, intended); }
    catch {
      try {
        if (storage.getItem(key) === null) return { ok: false, reason: 'write-failed' };
      } catch { /* a failed read cannot establish whether anything was written */ }
      return { ok: false, reason: 'unconfirmed' };
    }
    try {
      if (storage.getItem(key) !== intended) return { ok: false, reason: 'unconfirmed' };
      if (kind === 'receipt') {
        const concurrentReset = storage.getItem(resetKey);
        if (concurrentReset !== null) {
          decode(concurrentReset, resetKey);
          return { ok: false, reason: 'reset' };
        }
      }
    } catch { return { ok: false, reason: 'unconfirmed' }; }
    return { ok: true, effect: kind === 'reset' ? 'reset' : 'recorded' };
  }

  /** Readable local history only; stored bytes are not authentication or credit. */
  function history(): { readonly available: true; readonly receipts: readonly PracticeReceipt[] } |
    { readonly available: false } {
    try {
      const keys = () => Array.from({ length: storage.length }, (_, index) => storage.key(index))
        .filter((key): key is string => !!key && key.startsWith(STUDIO_PRACTICE_JOURNAL_SCOPE)).sort();
      const before = keys();
      const rows = before.map(key => decode(storage.getItem(key) ?? 'invalid', key));
      const after = keys();
      if (before.length !== after.length || !before.every((key, i) => key === after[i])) return { available: false };
      const resets = new Set(rows.filter(row => row.kind === 'practice-reset').map(attemptKey));
      return { available: true, receipts: rows.filter((row): row is PracticeReceipt =>
        row.kind === 'practice-receipt' && !resets.has(attemptKey(row))) };
    } catch { return { available: false }; }
  }
  return {
    record: (session: Session) => write(session, 'receipt'),
    reset: (session: Session) => write(session, 'reset'),
    history,
  };
}
