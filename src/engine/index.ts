// Public persistence entry point for new Academy modules. The old snapshot store
// remains internal to the already published demo and legacy import fixtures.
export { createModuleEngine, COURSE_FINAL_POLICY } from './module.ts';
export { createProgressJournal } from './progress-journal.ts';
export type { EvidenceCompatibility, JournalPort } from './progress-journal.ts';
export type {
  JournalQuarantineRead, JournalQuarantineResult, JournalQuarantineTarget,
  JournalRecoveryArchive, JournalRecoveryDiagnosis, JournalRecoveryExport,
} from './progress-recovery.ts';
