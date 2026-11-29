import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CanonicalIndexError, createCanonicalIndex } from '../src/registry/canonical.ts';
import { createCurrentCanonicalIndex } from '../src/registry/current.ts';
import { ACADEMY_NODES, CAREER_ROLES } from '../src/topology.ts';
import {
  DEMO_ASSESSMENT, DEMO_COURSE, DEMO_LESSONS, DEMO_MODULE, DEMO_PRACTICE, DEMO_SESSION_STORAGE_KEY,
} from '../src/demo/ipDemoModule.ts';
import { EMPTY_CATALOG } from '../src/contracts/catalog.ts';
import { readAcademyRoute } from '../src/engine/navigation.ts';

const ref = (id, revision = 1, kind = 'lesson', namespace = 'academy') => ({ namespace, kind, id, revision });
const alias = (from, to) => ({ from, to });
const code = (expected) => (error) => error instanceof CanonicalIndexError && error.code === expected;

test('current index registers only existing definitions and does not fill the empty catalog', () => {
  const index = createCurrentCanonicalIndex();
  const select = (kind) => index.definitions.filter((definition) => definition.kind === kind).map(({id}) => id);
  assert.deepEqual(select('direction'), ACADEMY_NODES.map(({id}) => id));
  assert.deepEqual(select('role'), CAREER_ROLES.map(({id}) => id));
  assert.deepEqual(select('skill'), []);
  assert.deepEqual(select('course'), [DEMO_COURSE.id]);
  assert.deepEqual(select('module'), [DEMO_MODULE.id]);
  assert.deepEqual(select('lesson'), DEMO_LESSONS.map(({id}) => id));
  assert.deepEqual(select('practice'), [DEMO_PRACTICE.id]);
  assert.deepEqual(select('practice-scenario'), [DEMO_PRACTICE.scenarioKey]);
  assert.deepEqual(select('practice-objective'), DEMO_PRACTICE.objectives);
  assert.deepEqual(select('assessment'), [DEMO_ASSESSMENT.id]);
  assert.deepEqual(select('assessment-bank'), [DEMO_ASSESSMENT.bankKey]);
  assert.deepEqual(select('assessment-question'), DEMO_ASSESSMENT.questionIds);
  for (const lesson of DEMO_LESSONS) {
    assert.equal(index.resolve(ref(lesson.id, lesson.revision, 'lesson', 'demo'))?.sourceKey, lesson.contentKey);
    assert.equal(index.resolve(ref(lesson.id, lesson.revision)), undefined, 'no demo to Academy namespace bleed');
  }
  assert.deepEqual(EMPTY_CATALOG, { schemaVersion: 1, courses: [], practices: [], assessments: [] });
});

test('snapshot does not rewrite a current demo deep link, revisions or storage key', () => {
  const lesson = DEMO_LESSONS[1];
  const route = readAcademyRoute('#textbook', `?lesson=${lesson.id}&node=ip-addressing&role=network-engineer`, {
    firstLesson: DEMO_LESSONS[0].id,
    defaultNode: 'net-basics',
    lessonIds: new Set(DEMO_LESSONS.map(({id}) => id)),
    nodeIds: new Set(ACADEMY_NODES.map(({id}) => id)),
    roleIds: new Set(CAREER_ROLES.map(({id}) => id)),
  });
  assert.equal(route.lessonId, 'demo-net05-l2');
  assert.equal(route.nodeId, 'ip-addressing');
  assert.equal(route.roleId, 'network-engineer');
  assert.equal(DEMO_SESSION_STORAGE_KEY, 'netops-academy-demo-session-v2');
  assert.equal(createCurrentCanonicalIndex().resolve(ref(route.lessonId, lesson.revision, 'lesson', 'demo'))?.id, route.lessonId);
});

test('explicit kind and namespace can distinguish the same ID; never infer a lens or an activity', () => {
  const lesson = ref('common');
  const skill = ref('common', 1, 'skill');
  const demoLesson = ref('common', 1, 'lesson', 'demo');
  const index = createCanonicalIndex([lesson, skill, demoLesson]);
  for (const item of [lesson, skill, demoLesson]) assert.deepEqual(index.resolve(item), item);
  assert.throws(() => index.resolve({ id: 'common' }), code('invalid-reference'));
  for (const revision of [0, -1, Infinity, 1.5, '1']) {
    assert.throws(() => createCanonicalIndex([{ ...lesson, revision }]), code('invalid-reference'));
  }
  assert.throws(() => createCanonicalIndex([{...lesson, id:'https://example.invalid/x'}]), code('invalid-reference'));
});

test('runs collect each definition once and reject two IDs for one source within a namespace', () => {
  const lesson = ref('first');
  const same = { ...lesson, sourceKey: 'first-content' };
  assert.throws(() => createCanonicalIndex([lesson, lesson]), code('definition-conflict'));
  assert.throws(() => createCanonicalIndex([same, {...same, sourceKey:'other-content'}]), code('definition-conflict'));
  assert.throws(() => createCanonicalIndex([same, {...same, id:'other-id'}]), code('source-conflict'));
  const defs = [same, {...same, revision:2}, {...same, id:'second', namespace:'demo'}];
  const index = createCanonicalIndex(defs);
  assert.equal(index.resolve({...lesson, revision:2})?.sourceKey, 'first-content');
  assert.equal(index.resolve(ref('second',1,'lesson','demo'))?.sourceKey, 'first-content');
});

test('lookups and alias targets without a revision fail closed instead of guessing latest', () => {
  const one = ref('current');
  const two = {...one, revision:2};
  const legacy = ref('legacy');
  const { revision: _, ...group } = one;
  const index = createCanonicalIndex([one, two], [alias(legacy, two)]);
  assert.deepEqual(index.resolve(one), one);
  assert.deepEqual(index.resolve(legacy), two);
  assert.throws(() => index.resolve(group), code('ambiguous-target'));
  assert.throws(() => createCanonicalIndex([one, two], [alias(legacy, group)]), code('ambiguous-target'));
  assert.equal(index.resolve(ref('unknown')), undefined);
  assert.equal(index.resolve({...one, revision:3}), undefined);
});

test('aliases reject shadowing, repeated sources and boundaries even with present targets', () => {
  const a = ref('canonical');
  const b = ref('canonical-two');
  const old = ref('old');
  assert.throws(() => createCanonicalIndex([a,b], [alias(a,b)]), code('alias-shadow'));
  assert.throws(() => createCanonicalIndex([a,b], [alias(old,a),alias(old,b)]), code('alias-conflict'));
  assert.throws(() => createCanonicalIndex([a], [alias(ref('old',1,'practice'),a)]), code('alias-boundary'));
  assert.throws(() => createCanonicalIndex([a], [alias(ref('old',1,'lesson','demo'),a)]), code('alias-boundary'));
});

test('missing, self and indirect cyclic aliases fail before returning the index', () => {
  const a = ref('a'), b = ref('b'), c = ref('c');
  assert.throws(() => createCanonicalIndex([], [alias(a,b)]), code('missing-target'));
  assert.throws(() => createCanonicalIndex([b], [alias(a,{...b,revision:2})]), code('missing-target'));
  assert.throws(() => createCanonicalIndex([], [alias(a,a)]), code('alias-cycle'));
  assert.throws(() => createCanonicalIndex([], [alias(a,b),alias(b,c),alias(c,a)]), code('alias-cycle'));
});

test('alias chains resolve to one immutable canonical definition without copying resource content', () => {
  const a = ref('a'), b = ref('b'), c = {...ref('target',2),sourceKey:'published-content'};
  const first = alias(a,b), second = alias(b,c);
  const index = createCanonicalIndex([c], [first,second]);
  assert.equal(index.resolve(a), index.resolve(c));
  assert.equal(index.resolve(b), index.resolve(c));
  assert.deepEqual(index.definitions, [c]);
  const registered = index.resolve(a);
  c.sourceKey = 'outside-mutation';
  first.to = ref('not-registered');
  assert.equal(registered.sourceKey,'published-content');
  assert.throws(() => { registered.id = 'changed'; }, TypeError);
  assert.throws(() => index.definitions.push(a), TypeError);
});
