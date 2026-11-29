import type { JournalPort } from '../engine/progress-journal.ts';
import { createStudioRecoveryOperator, type StudioRecoveryPlan } from '../engine/studio-recovery-operator.ts';

export const STUDIO_BACKUP_FILENAME = 'netops-academy-recovery-backup.json';
export const MAX_RECOVERY_FILE_BYTES = 2 * 1024 * 1024;
const no = <R extends string>(reason: R) => ({ ok: false as const, reason });
const yes = { ok: true as const };
const empty = (port: JournalPort) => {
  try { return port.length === 0; } catch { return false; }
};

function ephemeralPort(): JournalPort {
  const rows = new Map<string, string>();
  return {
    get length() { return rows.size; },
    key: i => [...rows.keys()][i] ?? null,
    getItem: key => rows.get(key) ?? null,
    setItem: (key, value) => { rows.set(key, value); },
  };
}

type Stage = {
  readonly plan: StudioRecoveryPlan;
  readonly bytes: Uint8Array;
  readonly contents: unknown;
  exported: boolean;
  backupVerified: boolean;
};

/** All preflight writes target a separate throwaway map, never the supplied port. */
export function createStudioRecoveryFlow(storage: JournalPort) {
  const operator = createStudioRecoveryOperator(storage);
  let stage: Stage | undefined, flight = false, epoch = 0;

  return {
    invalidate() { ++epoch; stage = undefined; },

    async preflight(plan: StudioRecoveryPlan, uploaded: Uint8Array) {
      const version = ++epoch;
      stage = undefined;
      if (flight) return no('busy');
      if (!empty(storage)) return no('wrong-profile');
      if (uploaded.length === 0 || uploaded.length > MAX_RECOVERY_FILE_BYTES) return no('invalid-file');
      const bytes = new Uint8Array(uploaded);
      let contents: unknown;
      try { contents = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
      catch { return no('invalid-package'); }

      // Keep trusted, independently supplied metadata in memory; never replace it with archive fields.
      const pinnedPlan: StudioRecoveryPlan = { ...plan };
      const validator = createStudioRecoveryOperator(ephemeralPort());
      const prepare = validator.prepare(pinnedPlan);
      if (!prepare.ok) return prepare;
      const handle = validator.open(pinnedPlan);
      if (!handle.ok) return handle;
      const verified = await handle.checkCopy(contents);
      if (!verified.ok) return verified;
      if (epoch !== version) return no('inputs-changed');
      if (!empty(storage)) return no('wrong-profile');
      stage = { plan: pinnedPlan, bytes, contents, exported: false, backupVerified: false };
      return yes;
    },

    exportBackup() {
      if (!stage || flight) return;
      stage.exported = true;
      stage.backupVerified = false;
      return new Uint8Array(stage.bytes);
    },

    clearBackupProof() { if (stage && !flight) stage.backupVerified = false; },

    verifySavedBackup(bytes: Uint8Array) {
      if (!stage || flight || !stage.exported) return no('backup-required');
      stage.backupVerified = bytes.length === stage.bytes.length &&
        bytes.every((byte, index) => byte === stage!.bytes[index]);
      return stage.backupVerified ? yes : no('backup-mismatch');
    },

    async confirm(explicitConsent: boolean) {
      if (flight) return no('busy');
      if (!stage?.backupVerified) return no('backup-required');
      if (explicitConsent !== true) return no('confirmation-required');
      if (!empty(storage)) { stage = undefined; return no('wrong-profile'); }
      flight = true;
      const { plan, contents } = stage;
      // Never retry a native write automatically if a browser failure leaves its result uncertain.
      stage = undefined;
      try {
        const prepared = operator.prepare(plan);
        if (!prepared.ok) return prepared;
        const opened = operator.open(plan);
        if (!opened.ok) return opened;
        const saved = await opened.checkCopy(contents);
        if (!saved.ok) return saved;
        const inspection = await opened.inspect();
        return inspection.ok && inspection.sha256 === plan.expectedSha256 ? yes :
          inspection.ok ? no('write-unconfirmed') : inspection;
      } finally { flight = false; }
    },

    async inspect(plan: StudioRecoveryPlan) {
      if (flight) return no('busy');
      const opened = operator.open(plan);
      if (!opened.ok) return opened;
      const result = await opened.inspect();
      // The read-only UI never receives historical content, outcomes, or practice evidence.
      return result.ok ? yes : result;
    },
  };
}

/** Review entry is not a Pages route and may only operate top-level on loopback. */
export function allowsRecoveryPage(location: Pick<Location, 'hostname' | 'protocol' | 'pathname'>, secure: boolean, topLevel: boolean) {
  return secure && topLevel && (location.protocol === 'http:' || location.protocol === 'https:') &&
    ['127.0.0.1', '[::1]', 'localhost'].includes(location.hostname) &&
    location.pathname === '/netops-academy/scripts/fixtures/studio-recovery-ui.html';
}
