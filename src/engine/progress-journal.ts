import { sameRef, type ContractRef } from '../contracts/index.ts';
import { EMPTY_MODULE_SESSION, type ModuleAction, type ModuleEngine, type ModuleSession } from './module.ts';
import { objectRecord, versionedCodec, type ModuleLoad, type ModuleSave, type ModuleStorageCodec, type StoragePort } from './storage.ts';

export interface JournalPort extends StoragePort {
  readonly length: number;
  key(index: number): string | null;
}
export interface EvidenceCompatibility {
  readonly kind: 'lesson' | 'practice';
  readonly from: ContractRef;
  readonly to: ContractRef;
}
type HistoricalSnapshot = Readonly<{ engine: ModuleEngine; codec?: ModuleStorageCodec }>;

type TrailAction =
  | { kind: 'lesson'; ref: ContractRef; done: boolean }
  | { kind: 'objective'; ref: ContractRef; id: string }
  | { kind: 'answer'; ref: ContractRef; id: string; option: string }
  | { kind: 'submit'; ref: ContractRef; answers: Record<string, string> }
  | { kind: 'clear-practice' | 'clear-assessment' | 'clear-module' };

interface TrailEvent {
  readonly schema: 1;
  readonly ordinal: number;
  readonly id: string;
  readonly action: TrailAction;
}
interface Seed {
  readonly schema: 1;
  readonly evidence: readonly TrailAction[];
}

const idLike = (s: unknown): s is string => typeof s === 'string' && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(s);
const eventIdLike = (s: unknown): s is string => typeof s === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(s);
const validRef = (v: unknown): v is ContractRef => objectRecord(v) && idLike(v.id) &&
  typeof v.revision === 'number' && Number.isSafeInteger(v.revision) && v.revision > 0;
const refOf = ({ id, revision }: ContractRef): ContractRef => ({ id, revision });
const answersLike = (v: unknown): v is Record<string, string> => objectRecord(v) &&
  Object.entries(v).every(([id, opt]) => idLike(id) && idLike(opt));
const isClear = (action: TrailAction) => action.kind.startsWith('clear-') || action.kind === 'lesson' && !action.done;

function trailAction(v: unknown): v is TrailAction {
  if (!objectRecord(v)) return false;
  if (v.kind === 'clear-practice' || v.kind === 'clear-assessment' || v.kind === 'clear-module') return true;
  if (!validRef(v.ref)) return false;
  switch (v.kind) {
    case 'lesson': return typeof v.done === 'boolean';
    case 'objective': return idLike(v.id);
    case 'answer': return idLike(v.id) && idLike(v.option);
    case 'submit': return answersLike(v.answers);
    default: return false;
  }
}

function snapshotActions(engine: ModuleEngine, value: ModuleSession): TrailAction[] {
  const session = engine.normalize(value);
  const results: TrailAction[] = session.readLessonIds.map(id => ({ kind: 'lesson', ref: engine.lessons.get(id)!, done: true }));
  if (engine.practice) results.push(...session.completedObjectiveIds.map((id): TrailAction =>
    ({ kind: 'objective', ref: refOf(engine.practice!), id })));
  if (engine.assessment) {
    const ref = refOf(engine.assessment);
    if (session.assessmentSubmitted) results.push({ kind: 'submit', ref, answers: { ...session.assessmentAnswers } });
    else results.push(...Object.entries(session.assessmentAnswers).map(([id, option]): TrailAction =>
      ({ kind: 'answer', ref, id, option })));
  }
  return results;
}

/**
 * Logical course/module ID survives revision changes. Every supported release uses the
 * same append-only key namespace. Using separate immutable keys avoids replacing a
 * history snapshot from an older tab. Concurrent clears win ties; causal later work
 * (ordinal assigned after reading a clear) is still kept.
 */
export function createProgressJournal(
  storage: JournalPort,
  engine: ModuleEngine,
  config: {
    readonly compatibility?: readonly EvidenceCompatibility[];
    /** Newest first; import only the newest available historical snapshot. */
    readonly legacy?: readonly HistoricalSnapshot[];
    readonly nextId?: () => string;
  } = {},
) {
  if (engine.kind === 'demo') throw new Error('The published demo retains its historical storage contract');
  const scope = `netops-academy-journal-v1:${engine.kind}:${engine.course.id}:${engine.module.id}:`;
  const seedKey = scope + 'baseline';
  const eventPrefix = scope + 'e:';
  const compatibility = (config.compatibility ?? []).map(({ kind, from, to }) => {
    if (!['lesson', 'practice'].includes(kind) || !validRef(from) || !validRef(to) || from.id !== to.id) {
      throw new Error('Invalid Academy evidence compatibility rule');
    }
    return { kind, from: refOf(from), to: refOf(to) };
  });
  const legacy = (config.legacy ?? []).map(record => {
    const prior = record.engine, codec = record.codec ?? versionedCodec(prior);
    if (prior.course.id !== engine.course.id || prior.module.id !== engine.module.id ||
        prior.kind !== engine.kind || codec.versionKey !== prior.versionKey || codec.key.startsWith(scope)) {
      throw new Error('Historical snapshot belongs to another Academy module or revision');
    }
    return { prior, codec };
  });

  function compatible(kind: 'lesson' | 'practice', from: ContractRef, to: ContractRef) {
    return sameRef(from, to) || compatibility.some(rule => rule.kind === kind && sameRef(rule.from, from) && sameRef(rule.to, to));
  }

  function recoverSeed() {
    const raw = storage.getItem(seedKey);
    if (raw !== null) {
      const seed: unknown = JSON.parse(raw);
      if (!objectRecord(seed) || seed.schema !== 1 || !Array.isArray(seed.evidence) ||
          !seed.evidence.every(e => trailAction(e) && !isClear(e))) throw new Error('Unreadable historical seed');
      return { seed: seed as unknown as Seed, needsImport: false };
    }
    for (const { prior, codec } of legacy) {
      const old = storage.getItem(codec.key);
      if (old !== null) return { seed: { schema: 1, evidence: snapshotActions(prior, codec.decode(old)) } as Seed, needsImport: true };
    }
    return { seed: { schema: 1, evidence: [] } as Seed, needsImport: false };
  }

  function events(): TrailEvent[] {
    const keys = new Set<string>();
    for (let i = 0, len = storage.length; i < len; i++) {
      const key = storage.key(i);
      if (key?.startsWith(eventPrefix)) keys.add(key);
    }
    const list = [...keys].map(key => {
      const raw = storage.getItem(key);
      if (raw === null) throw new Error('Journal changed while reading; retry safely');
      const e: unknown = JSON.parse(raw);
      if (!objectRecord(e) || e.schema !== 1 || !eventIdLike(e.id) || eventPrefix + e.id !== key ||
          typeof e.ordinal !== 'number' || !Number.isSafeInteger(e.ordinal) || e.ordinal <= 0 ||
          !trailAction(e.action)) throw new Error('Unknown or invalid journal record');
      return e as unknown as TrailEvent;
    });
    return list.sort((a, b) => a.ordinal - b.ordinal ||
      Number(isClear(a.action)) - Number(isClear(b.action)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function project(initial: readonly TrailAction[], list: readonly TrailEvent[]): ModuleSession {
    let value = EMPTY_MODULE_SESSION;
    const reduce = (action: ModuleAction) => { value = engine.reduce(value, action); };
    const apply = (e: TrailAction) => {
      switch (e.kind) {
        case 'clear-module': return reduce({ type: 'reset-all' });
        case 'clear-practice': return reduce({ type: 'reset-objectives' });
        case 'clear-assessment': return reduce({ type: 'reset-assessment' });
        case 'lesson': {
          const own = engine.lessons.get(e.ref.id);
          if (!own || e.done && !compatible('lesson', e.ref, own)) return;
          if (value.readLessonIds.includes(own.id) !== e.done) reduce({ type: 'toggle-lesson', id: own.id });
          return;
        }
        case 'objective':
          if (engine.practice && compatible('practice', e.ref, engine.practice)) reduce({ type: 'complete-objective', id: e.id });
          return;
        case 'answer':
          if (engine.assessment && sameRef(e.ref, engine.assessment)) reduce({ type: 'answer', id: e.id, optionId: e.option });
          return;
        case 'submit':
          if (!engine.assessment || !sameRef(e.ref, engine.assessment)) return;
          reduce({ type: 'reset-assessment' });
          for (const [id, optionId] of Object.entries(e.answers)) reduce({ type: 'answer', id, optionId });
          return reduce({ type: 'submit' });
      }
    };
    for (const e of initial) apply(e);
    for (const { action } of list) apply(action);
    return engine.normalize(value);
  }

  function read() {
    const origin = recoverSeed(), list = events();
    return { origin, list, session: project(origin.seed.evidence, list) };
  }

  function load(): ModuleLoad {
    try { return { available: true, session: read().session }; }
    catch { return { available: false, reason: 'unreadable' }; }
  }

  function history(): Readonly<{ available: true; events: readonly TrailEvent[]; baseline: readonly TrailAction[] }> |
                      Readonly<{ available: false }> {
    try {
      const { origin, list } = read();
      return { available: true, events: list, baseline: origin.seed.evidence };
    } catch { return { available: false }; }
  }

  function saveSeed(origin: ReturnType<typeof recoverSeed>) {
    if (origin.needsImport && storage.getItem(seedKey) === null) storage.setItem(seedKey, JSON.stringify(origin.seed));
  }

  function migrate(): ModuleSave {
    let state: ReturnType<typeof read>;
    try { state = read(); } catch { return { saved: false, reason: 'unreadable' }; }
    try {
      saveSeed(state.origin);
      return { saved: true, session: state.session };
    } catch { return { saved: false, reason: 'write-failed', session: state.session }; }
  }

  function dispatch(action: ModuleAction): ModuleSave {
    let state: ReturnType<typeof read>;
    try { state = read(); } catch { return { saved: false, reason: 'unreadable' }; }
    const prev = state.session, next = engine.reduce(prev, action);
    let logical: TrailAction;
    switch (action.type) {
      case 'reset-all': logical = { kind: 'clear-module' }; break;
      case 'reset-objectives': logical = { kind: 'clear-practice' }; break;
      case 'reset-assessment': logical = { kind: 'clear-assessment' }; break;
      case 'toggle-lesson':
        if (next === prev) return { saved: true, session: prev };
        logical = { kind: 'lesson', ref: engine.lessons.get(action.id)!, done: next.readLessonIds.includes(action.id) }; break;
      case 'complete-objective':
        if (next === prev || !engine.practice) return { saved: true, session: prev };
        logical = { kind: 'objective', ref: refOf(engine.practice), id: action.id }; break;
      case 'answer':
        if (next === prev || !engine.assessment) return { saved: true, session: prev };
        logical = { kind: 'answer', ref: refOf(engine.assessment), id: action.id, option: action.optionId }; break;
      case 'submit':
        if (next === prev || !engine.assessment) return { saved: true, session: prev };
        logical = { kind: 'submit', ref: refOf(engine.assessment), answers: { ...next.assessmentAnswers } }; break;
      case 'apply-demo-preset': return { saved: true, session: prev };
    }
    try {
      const id = (config.nextId ?? (() => globalThis.crypto.randomUUID()))();
      const ordinal = (state.list.at(-1)?.ordinal ?? 0) + 1;
      if (!eventIdLike(id) || !Number.isSafeInteger(ordinal) || storage.getItem(eventPrefix + id) !== null) {
        throw new Error('Invalid or colliding Academy event identity');
      }
      saveSeed(state.origin);
      const event: TrailEvent = { schema: 1, id, ordinal, action: logical };
      storage.setItem(eventPrefix + id, JSON.stringify(event));
      return { saved: true, session: next };
    } catch { return { saved: false, reason: 'write-failed', session: prev }; }
  }

  return { scope, load, history, migrate, dispatch };
}
