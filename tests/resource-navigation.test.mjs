import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAcademyResourceNavigation } from '../src/engine/resource-navigation.ts';
import { readAcademyRoute, navigateAcademy, writeAcademyRoute, returnAcademy } from '../src/engine/navigation.ts';
import {
  DEMO_CATALOG, DEMO_COURSE, DEMO_MODULE, DEMO_PRACTICE, DEMO_ASSESSMENT,
} from '../src/demo/ipDemoModule.ts';

const ref = ({ id, revision }) => ({ id, revision });
const course = { kind: 'course', course: ref(DEMO_COURSE) };
const module = { ...course, kind: 'module', module: ref(DEMO_MODULE) };
const activity = (kind, value, owner = module) => ({ ...owner, kind, activity: ref(value) });
const lesson = activity('lesson', DEMO_MODULE.lessons[3]);
const anotherLesson = activity('lesson', DEMO_MODULE.lessons[1]);
const practice = activity('practice', DEMO_PRACTICE);
const assessment = activity('assessment', DEMO_ASSESSMENT);
const base = '/netops-academy/';
const url = href => new URL(href, 'https://example.test');
const fakeMounts = [course, module, lesson, practice, assessment];
const navigation = createAcademyResourceNavigation(DEMO_CATALOG, fakeMounts, base);
const read = href => navigation.read(url(href));
const targetValue = href => url(href).searchParams.get('academy-target');
const invalid = { status: 'invalid' };

test('same static Pages pathname; typed targets and revisions survive rereading a browser URL', () => {
  const hashes = ['#overview', '#overview', '#textbook', '#practice', '#progress'];
  for (const [i, target] of fakeMounts.entries()) {
    const href = navigation.write(target);
    assert.ok(href.startsWith(base + '?academy-target=v1.'));
    assert.equal(url(href).hash, hashes[i]);
    assert.deepEqual(read(href), { status: 'resolved', route: { target } });
  }
  assert.equal(navigation.write({ ...lesson, activity: { ...lesson.activity, revision: 999 } }), undefined);
  assert.deepEqual(read(navigation.write(lesson).replace(/\.\d+#/, '.999#')), invalid);
  assert.equal(navigation.write(anotherLesson), undefined, 'a real catalog entry is not mounted automatically');
});

test('return goes to the exact registered module/course context and drops the consumed return', () => {
  for (const [destination, origin] of [[practice, lesson], [assessment, practice], [lesson, module], [module, course]]) {
    const href = navigation.write(destination, origin);
    const reloaded = read(href);
    assert.deepEqual(reloaded, { status: 'resolved', route: { target: destination, returnTo: origin } });
    assert.equal(navigation.returnHref(reloaded.route), navigation.write(origin));
    assert.equal(navigation.returnHref(read(navigation.returnHref(reloaded.route)).route), undefined);
  }
  assert.equal(navigation.write(lesson, anotherLesson), navigation.write(lesson));
  assert.equal(navigation.write(lesson, lesson), navigation.write(lesson));
  assert.equal(navigation.returnHref({ target: anotherLesson, returnTo: lesson }), undefined);
});

test('shared activity ids do not permit return into a different registered module/course', () => {
  const otherModuleData = { ...DEMO_MODULE, id: 'fixture-second-module' };
  const otherCourseData = { ...DEMO_COURSE, id: 'fixture-second-course' };
  const otherCatalog = {
    ...DEMO_CATALOG,
    courses: [{ ...DEMO_COURSE, modules: [DEMO_MODULE, otherModuleData] }, otherCourseData],
  };
  const otherModule = { ...module, module: ref(otherModuleData) };
  const otherCourse = { ...course, course: ref(otherCourseData) };
  const otherPractice = activity('practice', DEMO_PRACTICE, otherModule);
  const extended = createAcademyResourceNavigation(otherCatalog, [...fakeMounts, otherPractice, otherCourse], base);
  const childHref = extended.write(otherPractice);
  assert.notEqual(childHref, extended.write(practice));
  for (const unrelated of [otherPractice, otherCourse]) {
    const forged = url(extended.write(lesson));
    forged.searchParams.set('academy-return', targetValue(extended.write(unrelated)));
    assert.deepEqual(extended.read(forged), { status: 'resolved', route: { target: lesson } });
    assert.equal(extended.returnHref({ target: lesson, returnTo: unrelated }), undefined);
  }
});

test('unknown, wrong-surface, duplicate, malformed, oversize and external-looking input fail closed', () => {
  const good = navigation.write(lesson);
  const key = targetValue(good);
  for (const href of [
    base + '?academy-return=' + key + '#textbook',
    base + '?academy-target=#textbook',
    base + '?academy-target=unknown#textbook',
    base + '?academy-target=https%3A%2F%2Fevil.test#textbook',
    base + '?academy-target=javascript%3Avoid%280%29#textbook',
    base + '?academy-target=%FF%ZZ#textbook',
    good.replace('v1.', 'v2.'),
    good.replace('#textbook', '#practice'),
    good.replace('#textbook', '#//evil.test'),
    good.replace('#textbook', '&academy-target=' + key + '#textbook'),
    good.replace('#textbook', '&keep=' + 'a'.repeat(4096) + '#textbook'),
    good.replace(base, '/other/'),
  ]) assert.deepEqual(read(href), invalid, href.slice(0, 150));
  for (const badReturn of [
    'academy-return=%2F%2Fevil.test',
    'academy-return=javascript%3Avoid%280%29',
    'academy-return=unknown',
    'academy-return=' + targetValue(navigation.write(module)) + '&academy-return=' + targetValue(navigation.write(course)),
  ]) {
    assert.deepEqual(read(good.replace('#textbook', '&' + badReturn + '#textbook')),
      { status: 'resolved', route: { target: lesson } });
  }
  assert.deepEqual(read(navigation.write(lesson).replace('#textbook', '&keep=ok#textbook')),
    { status: 'resolved', route: { target: lesson } });
});

test('rejects duplicate, stale or uncatalogued mounts and prevents mutable registrations from changing resolution', () => {
  for (const path of ['//evil.test/', 'https://evil.test/', '/a/../', '/a/%2F/', '/a?', 'relative/', '/a']) {
    assert.throws(() => createAcademyResourceNavigation(DEMO_CATALOG, [], path), /base path/);
  }
  assert.throws(() => createAcademyResourceNavigation(DEMO_CATALOG, [lesson, lesson], base), /mounted target/);
  assert.throws(() => createAcademyResourceNavigation(DEMO_CATALOG, [
    { ...practice, activity: { ...practice.activity, revision: 2 } },
  ], base), /mounted target/);
  assert.throws(() => createAcademyResourceNavigation({ ...DEMO_CATALOG, assessments: [] }, [assessment], base),
    /mounted target/);
  assert.throws(() => createAcademyResourceNavigation(DEMO_CATALOG, [
    { ...module, course: { id: 'missing', revision: 1 } },
  ], base), /mounted target/);
  const mutable = structuredClone(lesson);
  const local = createAcademyResourceNavigation(DEMO_CATALOG, [mutable], base);
  mutable.activity.id = 'different';
  const resolved = local.read(url(local.write(lesson)));
  assert.deepEqual(resolved.route.target, lesson);
  assert.ok(Object.isFrozen(resolved.route.target.activity));
  assert.equal(local.write(mutable), undefined);
});

test('legacy lesson/node/role/from remain byte-compatible and are not typed resource targets', () => {
  const legacy = {
    firstLesson: DEMO_MODULE.lessons[0].id, defaultNode: 'ip-addressing',
    lessonIds: new Set(DEMO_MODULE.lessons.map(l => l.id)),
    nodeIds: new Set(['ip-addressing', 'switching']),
    roleIds: new Set(['network-engineer']),
  };
  const start = url(base + '?keep=ok&lesson=' + lesson.activity.id + '&node=switching&role=network-engineer#textbook');
  const ctx = readAcademyRoute(start.hash, start.search, legacy);
  const next = navigateAcademy(ctx, 'practice', legacy, { rememberOrigin: true });
  const written = writeAcademyRoute(start, next, legacy);
  assert.equal(written, base + '?keep=ok&lesson=' + lesson.activity.id +
    '&node=switching&role=network-engineer&from=textbook.' + lesson.activity.id + '.switching.network-engineer#practice');
  const fresh = url(written);
  assert.deepEqual(returnAcademy(readAcademyRoute(fresh.hash, fresh.search, legacy), legacy), ctx);
  assert.deepEqual(read(written), { status: 'absent' });
});
