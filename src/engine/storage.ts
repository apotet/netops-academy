import { carryForward, EMPTY_MODULE_SESSION, type ModuleAction, type ModuleEngine, type ModuleSession } from './module.ts';

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ModuleStorageCodec {
  readonly key: string;
  readonly versionKey: string;
  decode(raw: string): ModuleSession;
  encode(session: ModuleSession): string;
}

const storageSchema = 1;
export const progressKey = (engine: ModuleEngine) => `netops-academy-progress-v1:${engine.versionKey}`;

export const objectRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const onlyStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every(item => typeof item === 'string');

function readSession(value: unknown): ModuleSession {
  if (!objectRecord(value) || !onlyStrings(value.readLessonIds) || !onlyStrings(value.completedObjectiveIds) ||
    !objectRecord(value.assessmentAnswers) || !Object.values(value.assessmentAnswers).every(v => typeof v === 'string') ||
    typeof value.assessmentSubmitted !== 'boolean' || typeof value.isSimulatedPreset !== 'boolean') {
    throw new Error('Invalid Academy progress record');
  }
  return {
    readLessonIds: value.readLessonIds,
    completedObjectiveIds: value.completedObjectiveIds,
    assessmentAnswers: value.assessmentAnswers as Record<string, string>,
    assessmentSubmitted: value.assessmentSubmitted,
    isSimulatedPreset: value.isSimulatedPreset,
  };
}

export function versionedCodec(engine: ModuleEngine): ModuleStorageCodec {
  return {
    key: progressKey(engine),
    versionKey: engine.versionKey,
    decode(raw) {
      const record: unknown = JSON.parse(raw);
      if (!objectRecord(record) || record.schema !== storageSchema || record.version !== engine.versionKey) {
        throw new Error('Incompatible Academy progress version');
      }
      return engine.normalize(readSession(record.session));
    },
    encode(session) {
      return JSON.stringify({ schema: storageSchema, version: engine.versionKey, session: engine.normalize(session) });
    },
  };
}

export type ModuleLoad =
  | { readonly available: true; readonly session: ModuleSession }
  | { readonly available: false; readonly reason: 'unreadable' };
export type ModuleSave =
  | { readonly saved: true; readonly session: ModuleSession }
  | { readonly saved: false; readonly reason: 'unreadable' | 'write-failed'; readonly session?: ModuleSession };

export function createModuleSessionStore(
  storage: StoragePort,
  engine: ModuleEngine,
  config: {
    readonly codec?: ModuleStorageCodec;
    readonly predecessor?: { readonly engine: ModuleEngine; readonly codec?: ModuleStorageCodec };
  } = {},
) {
  const codec = config.codec ?? versionedCodec(engine);
  const prior = config.predecessor;
  const priorCodec = prior && (prior.codec ?? versionedCodec(prior.engine));
  if (codec.versionKey !== engine.versionKey || priorCodec && (
    codec.key === priorCodec.key || !prior || priorCodec.versionKey !== prior.engine.versionKey
  )) throw new Error('Academy progress codec is bound to the wrong module revision');

  function load(): ModuleLoad {
    try {
      const current = storage.getItem(codec.key);
      if (current !== null) return { available: true, session: engine.normalize(codec.decode(current)) };
      if (prior && priorCodec) {
        const old = storage.getItem(priorCodec.key);
        if (old !== null) {
          return { available: true, session: carryForward(engine, prior.engine, priorCodec.decode(old)) };
        }
      }
      return { available: true, session: EMPTY_MODULE_SESSION };
    } catch {
      // Preserve raw bytes; a failed read is never treated as a blank record to write over.
      return { available: false, reason: 'unreadable' };
    }
  }

  function dispatch(action: ModuleAction): ModuleSave {
    const current = load();
    if (!current.available) return { saved: false, reason: current.reason };
    const next = engine.reduce(current.session, action);
    if (next === current.session) return { saved: true, session: current.session };
    try {
      storage.setItem(codec.key, codec.encode(next));
      return { saved: true, session: next };
    } catch {
      return { saved: false, reason: 'write-failed', session: current.session };
    }
  }

  return { key: codec.key, load, dispatch };
}

export type ModuleSessionStore = ReturnType<typeof createModuleSessionStore>;
