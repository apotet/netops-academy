import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_COURSE, DEMO_LESSONS, DEMO_MODULE, DEMO_PRACTICE } from '../src/demo/ipDemoModule.ts';
import { createStudioResourceBridge, withoutStudioResourceLink } from '../src/engine/studio-resources.ts';

const base = '/netops-academy/';
const site = 'https://example.invalid';
const bridge = createStudioResourceBridge(base);
const request = href => new URL(href, site);
const selected = DEMO_LESSONS[1];
const ref = ({ id, revision }) => ({ id, revision });

test('Studio exact opt-in mounts existing demo lessons plus native IP practice, not arbitrary resources', () => {
  for (const item of DEMO_LESSONS) {
    const exact = request(bridge.lessonHref(item.id));
    assert.equal(exact.pathname, base);
    assert.equal(exact.hash, '#textbook');
    const result = bridge.read(exact);
    assert.equal(result.status, 'resolved');
    assert.deepEqual(result.route.target, {
      kind: 'lesson', course: ref(DEMO_COURSE), module: ref(DEMO_MODULE), activity: ref(item),
    });
  }
  const loaded = bridge.read(request(bridge.practiceHref()));
  assert.equal(loaded.status, 'resolved');
  assert.deepEqual(loaded.route.target.activity, ref(DEMO_PRACTICE));
  assert.equal(bridge.lessonHref('some-unmounted-id'), undefined);
  const seed = request(bridge.lessonHref(selected.id));
  seed.searchParams.set('academy-target', `v1.course.${DEMO_COURSE.id}.${DEMO_COURSE.revision}`);
  seed.hash = '#overview';
  assert.deepEqual(bridge.read(seed), { status: 'invalid' }, 'catalog membership alone does not mount an overview');
});

test('exact practice returns to the exact lesson and rejects an unknown return revision', () => {
  const original = request(bridge.lessonHref(selected.id));
  const lesson = bridge.read(original).route.target;
  const practice = request(bridge.practiceHref(lesson));
  const fresh = bridge.read(new URL(practice.href));
  assert.deepEqual(fresh.route.returnTo, lesson);
  assert.equal(bridge.returnHref(fresh.route), original.pathname + original.search + original.hash);
  practice.searchParams.set('academy-return', practice.searchParams.get('academy-return').replace(/\.\d+$/, '.99'));
  const rejectedOrigin = bridge.read(practice);
  assert.equal(rejectedOrigin.status, 'resolved');
  assert.equal(rejectedOrigin.route.returnTo, undefined);
  assert.equal(bridge.returnHref(rejectedOrigin.route), undefined);
});

test('an invalid exact link is not a legacy lesson request, but plain legacy addresses remain byte-stable', () => {
  const legacy = request(base + '?mode=a%20b&lesson=' + selected.id + '&node=ip-addressing#textbook');
  assert.deepEqual(bridge.read(legacy), { status: 'absent' });
  assert.equal(withoutStudioResourceLink(legacy).href, legacy.href);
  const malformed = request(bridge.lessonHref(selected.id));
  malformed.searchParams.set('academy-target', malformed.searchParams.get('academy-target').replace(/\.\d+$/, '.99'));
  malformed.searchParams.set('lesson', selected.id);
  assert.deepEqual(bridge.read(malformed), { status: 'invalid' });
  malformed.hash = '#academy-main';
  assert.deepEqual(bridge.read(malformed), { status: 'invalid' });
  const originOnly = request(base + '?academy-return=x&lesson=' + selected.id + '#textbook');
  assert.deepEqual(bridge.read(originOnly), { status: 'invalid' });
  assert.deepEqual(bridge.read(withoutStudioResourceLink(originOnly)), { status: 'absent' });
  assert.equal(withoutStudioResourceLink(originOnly).searchParams.get('lesson'), selected.id);
});

test('exact links fail closed outside the installed Pages path, or with a wrong hash or repeated query', () => {
  const href = bridge.lessonHref(selected.id);
  const elsewhere = request(href.replace(base, '/different/'));
  assert.deepEqual(bridge.read(elsewhere), { status: 'invalid' });
  const wrongHash = request(href); wrongHash.hash = '#practice';
  assert.deepEqual(bridge.read(wrongHash), { status: 'invalid' });
  const duplicated = request(href);
  duplicated.searchParams.append('academy-target', duplicated.searchParams.get('academy-target'));
  assert.deepEqual(bridge.read(duplicated), { status: 'invalid' });
});
