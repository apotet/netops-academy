import { createRecoveryTools, isRecoveryQuarantineKey, type JournalRecoveryDiagnosis } from './progress-recovery.ts';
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

interface SeedSource {
  readonly courseRevision: number;
  readonly moduleRevision: number;
  readonly versionKey: string;
}
interface SeedCandidate extends Seed {
  readonly id: string;
  readonly source: SeedSource;
}
interface Origin {
  readonly seed: Seed;
  readonly source?: SeedSource;
  readonly needsImport: boolean;
}

type ReadingIssue = Extract<JournalRecoveryDiagnosis, { available: false }>['issue'];
export type JournalSave =
  | (Extract<ModuleSave, { saved: true }> & { readonly effect: 'recorded' | 'no-op' })
  | Extract<ModuleSave, { saved: false }>;

class ReadIssue extends Error {
  readonly issue: ReadingIssue;
  readonly key?: string;
  constructor(issue: ReadingIssue, key?: string) {
    super(issue);
    this.issue = issue;
    this.key = key;
  }
}

const positiveInt = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const rank = (a: SeedSource, b: SeedSource) => a.courseRevision - b.courseRevision || a.moduleRevision - b.moduleRevision;
function newer(a: Origin, b: Origin, key: string): Origin {
  if (!a.source || !b.source) throw new ReadIssue('baseline', key);
  const order = rank(a.source, b.source);
  if (order) return order > 0 ? a : b;
  if (a.source.versionKey !== b.source.versionKey || JSON.stringify(a.seed.evidence) !== JSON.stringify(b.seed.evidence)) {
    throw new ReadIssue('ambiguous-baseline', key);
  }
  // Identical same-source candidates may race, but existing materialized evidence is preferred.
  return a.needsImport ? b : a;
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
    /** Only explicitly admitted historical snapshots are candidates for import. */
    readonly legacy?: readonly HistoricalSnapshot[];
    readonly nextId?: () => string;
  } = {},
) {
  if (engine.kind === 'demo') throw new Error('The published demo retains its historical storage contract');
  const scope = `netops-academy-journal-v1:${engine.kind}:${engine.course.id}:${engine.module.id}:`;
  const seedKey = scope + 'baseline';
  const eventPrefix = scope + 'e:';
  const candidatePrefix = scope + 'b:';
  const compatibility = (config.compatibility ?? []).map(({ kind, from, to }) => {
    if (!['lesson', 'practice'].includes(kind) || !validRef(from) || !validRef(to) || from.id !== to.id) {
      throw new Error('Invalid Academy evidence compatibility rule');
    }
    return { kind, from: refOf(from), to: refOf(to) };
  });
  function sourceOf(prior: ModuleEngine): SeedSource {
    return { courseRevision: prior.course.revision, moduleRevision: prior.module.revision, versionKey: prior.versionKey };
  }

  function validSource(value: unknown): value is SeedSource {
    if (!objectRecord(value) || !positiveInt(value.courseRevision) || !positiveInt(value.moduleRevision) ||
        typeof value.versionKey !== 'string') return false;
    const [kind, course, module] = value.versionKey.split('/');
    return kind === engine.kind && course === `${engine.course.id}.${value.courseRevision}` &&
      module === `${engine.module.id}.${value.moduleRevision}`;
  }

  const legacy = (config.legacy ?? []).map(record => {
    const prior = record.engine, codec = record.codec ?? versionedCodec(prior), source = sourceOf(prior);
    if (prior.course.id !== engine.course.id || prior.module.id !== engine.module.id ||
        prior.kind !== engine.kind || codec.versionKey !== prior.versionKey || (codec.key.startsWith(scope) || isRecoveryQuarantineKey(codec.key)) || !validSource(source)) {
      throw new Error('Historical snapshot belongs to another Academy module or revision');
    }
    return { prior, codec, source };
  }).sort((a, b) => rank(b.source, a.source));

  function compatible(kind: 'lesson' | 'practice', from: ContractRef, to: ContractRef) {
    return sameRef(from, to) || compatibility.some(rule => rule.kind === kind && sameRef(rule.from, from) && sameRef(rule.to, to));
  }

  function decodeSeed(raw: string, key: string): Seed {
    try {
      const seed: unknown = JSON.parse(raw);
      if (!objectRecord(seed) || seed.schema !== 1 || !Array.isArray(seed.evidence) ||
          !seed.evidence.every(e => trailAction(e) && !isClear(e))) throw new Error();
      return seed as unknown as Seed;
    } catch { throw new ReadIssue('baseline', key); }
  }

  function recoverSeed(rows: ReadonlyMap<string, string>, port: JournalPort): Origin {
    const bare = rows.get(seedKey);
    const previous = bare === undefined ? undefined : decodeSeed(bare, seedKey);
    const candidates: [string, Origin][] = [];
    for (const [key, raw] of rows) {
      if (!key.startsWith(candidatePrefix)) continue;
      const candidate = decodeSeed(raw, key) as Partial<SeedCandidate> & Seed;
      if (!eventIdLike(candidate.id) || candidatePrefix + candidate.id !== key || !validSource(candidate.source)) {
        throw new ReadIssue('baseline', key);
      }
      candidates.push([key, { seed: candidate, source: candidate.source, needsImport: false }]);
    }
    let selected: Origin | undefined;
    // Highest-first enables a valid newer snapshot to supersede lower evidence without mixing flags.
    candidates.sort((a, b) => rank(b[1].source!, a[1].source!));
    for (const [key, current] of candidates) selected = selected ? newer(selected, current, key) : current;
    // If only the original unranked seed exists, honor it as previously committed. Its source cannot be inferred.
    if (previous && !selected) return { seed: previous, needsImport: false };
    for (const { prior, codec, source } of legacy) {
      if (selected?.source && rank(source, selected.source) < 0) break;
      if (selected?.source?.versionKey === source.versionKey && !selected.needsImport) continue;
      const old = port.getItem(codec.key);
      if (old === null) continue;
      let seed: Seed;
      try { seed = { schema: 1, evidence: snapshotActions(prior, codec.decode(old)) }; }
      catch { throw new ReadIssue('legacy', codec.key); }
      const pending = { seed, source, needsImport: true };
      selected = selected ? newer(selected, pending, codec.key) : pending;
    }
    return selected ?? { seed: { schema: 1, evidence: [] }, needsImport: false };
  }

  function scopedKeys(port: JournalPort): string[] {
    const keys = new Set<string>();
    for (let i = 0, len = port.length; i < len; i++) {
      const key = port.key(i);
      if (key?.startsWith(scope)) keys.add(key);
    }
    return [...keys].sort();
  }

  function events(rows: ReadonlyMap<string, string>): TrailEvent[] {
    const list: TrailEvent[] = [];
    for (const [key, raw] of rows) {
      if (key === seedKey || key.startsWith(candidatePrefix)) continue;
      try {
        const e: unknown = JSON.parse(raw);
        if (!key.startsWith(eventPrefix) || !objectRecord(e) || e.schema !== 1 || !eventIdLike(e.id) ||
            eventPrefix + e.id !== key || !positiveInt(e.ordinal) || !trailAction(e.action)) throw new Error();
        list.push(e as unknown as TrailEvent);
      } catch { throw new ReadIssue('journal', key); }
    }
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

  function read(port: JournalPort = storage) {
    const keys = scopedKeys(port);
    const rows = new Map(keys.map(key => {
      const raw = port.getItem(key);
      if (raw === null) throw new ReadIssue('storage', key);
      return [key, raw] as const;
    }));
    const origin = recoverSeed(rows, port), list = events(rows);
    const after = scopedKeys(port);
    if (keys.length !== after.length || keys.some((key, i) => key !== after[i])) throw new ReadIssue('storage');
    return { origin, list, rows, session: project(origin.seed.evidence, list) };
  }

  function load(): ModuleLoad {
    try { return { available: true, session: read().session }; }
    catch { return { available: false, reason: 'unreadable' }; }
  }

  /** Read-only diagnosis: distinguish a broken snapshot from storage denial without returning its value. */
  function diagnoseStorage(port: JournalPort): JournalRecoveryDiagnosis {
    try { read(port); return { available: true }; }
    catch (err) {
      return err instanceof ReadIssue ? { available: false, issue: err.issue, ...(err.key && { key: err.key }) } :
        { available: false, issue: 'storage' };
    }
  }

  function diagnose(): JournalRecoveryDiagnosis { return diagnoseStorage(storage); }

  function history(): Readonly<{ available: true; events: readonly TrailEvent[]; baseline: readonly TrailAction[] }> |
                      Readonly<{ available: false }> {
    try {
      const { origin, list } = read();
      return { available: true, events: list, baseline: origin.seed.evidence };
    } catch { return { available: false }; }
  }

  const nextId = config.nextId ?? (() => globalThis.crypto.randomUUID());
  type Written = readonly [string, string];
  function append(key: string, record: SeedCandidate | TrailEvent): Written {
    if (!eventIdLike(record.id) || storage.getItem(key) !== null) throw new Error('Invalid or colliding Academy record identity');
    const raw = JSON.stringify(record);
    storage.setItem(key, raw);
    return [key, raw];
  }

  function saveSeed(origin: Origin, id: string): Written | undefined {
    if (!origin.needsImport) return;
    if (!origin.source) throw new Error('Missing historical source');
    return append(candidatePrefix + id, { schema: 1, evidence: origin.seed.evidence, id, source: origin.source });
  }

  function confirm(...written: (Written | undefined)[]): JournalSave {
    try {
      const fresh = read();
      if (!written.every(entry => !entry || fresh.rows.get(entry[0]) === entry[1])) {
        return { saved: false, reason: 'unreadable' };
      }
      return { saved: true, effect: written.some(Boolean) ? 'recorded' : 'no-op', session: fresh.session };
    } catch { return { saved: false, reason: 'unreadable' }; }
  }

  function writeFailure(): JournalSave {
    const fresh = load();
    return { saved: false, reason: 'write-failed', ...(fresh.available && { session: fresh.session }) };
  }

  function migrate(): JournalSave {
    let state: ReturnType<typeof read>;
    try { state = read(); } catch { return { saved: false, reason: 'unreadable' }; }
    if (!state.origin.needsImport) return confirm();
    try {
      const added = saveSeed(state.origin, nextId());
      return confirm(added);
    } catch { return writeFailure(); }
  }

  function dispatch(action: ModuleAction): JournalSave {
    let state: ReturnType<typeof read>;
    try { state = read(); } catch { return { saved: false, reason: 'unreadable' }; }
    const prev = state.session, next = engine.reduce(prev, action);
    let logical: TrailAction;
    switch (action.type) {
      case 'reset-all': logical = { kind: 'clear-module' }; break;
      case 'reset-objectives': logical = { kind: 'clear-practice' }; break;
      case 'reset-assessment': logical = { kind: 'clear-assessment' }; break;
      case 'toggle-lesson':
        if (next === prev) return confirm();
        logical = { kind: 'lesson', ref: engine.lessons.get(action.id)!, done: next.readLessonIds.includes(action.id) }; break;
      case 'complete-objective':
        if (next === prev || !engine.practice) return confirm();
        logical = { kind: 'objective', ref: refOf(engine.practice), id: action.id }; break;
      case 'answer':
        if (next === prev || !engine.assessment) return confirm();
        logical = { kind: 'answer', ref: refOf(engine.assessment), id: action.id, option: action.optionId }; break;
      case 'submit':
        if (next === prev || !engine.assessment) return confirm();
        logical = { kind: 'submit', ref: refOf(engine.assessment), answers: { ...next.assessmentAnswers } }; break;
      case 'apply-demo-preset': return confirm();
    }
    try {
      const id = nextId();
      const ordinal = (state.list.at(-1)?.ordinal ?? 0) + 1;
      if (!eventIdLike(id) || !positiveInt(ordinal) || storage.getItem(eventPrefix + id) !== null) {
        throw new Error('Invalid or colliding Academy event identity');
      }
      const seed = saveSeed(state.origin, id);
      const event = append(eventPrefix + id, { schema: 1, id, ordinal, action: logical });
      return confirm(seed, event);
    } catch { return writeFailure(); }
  }

  const recovery = createRecoveryTools(storage, {
    scope,
    versionKey: engine.versionKey,
    // Bind exact assessment options and admission rules, including when a caller
    // mistakenly reused an assessment revision after altering the bank.
    bindingData: JSON.stringify([
      scope, engine.versionKey, engine.assessment ?? null, engine.practice ?? null,
      [...engine.questions].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
      compatibility, legacy.map(({ codec }) => [codec.key, codec.versionKey]),
    ]),
    legacyKeys: legacy.map(({ codec }) => codec.key),
    diagnoseRows(rows) {
      const values = new Map(rows);
      const frozen: JournalPort = {
        length: rows.length,
        key: i => rows[i]?.[0] ?? null,
        getItem: key => values.get(key) ?? null,
        setItem: () => { throw new Error('Recovery preflight is read-only'); },
      };
      return diagnoseStorage(frozen);
    },
  });

  return { scope, load, diagnose, history, migrate, dispatch, ...recovery };
}
