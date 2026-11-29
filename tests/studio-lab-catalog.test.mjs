import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createAcademyPrototypeLabRegistry } from '../src/laboratories/engines/index.ts';

let server, Review, cacheDir;
before(async () => {
  // Load the actual review component through the existing local TSX transform. No browser or HTTP listener.
  cacheDir = await mkdtemp(join(tmpdir(), 'academy-studio-catalog-'));
  server = await createServer({ cacheDir, appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
  ({ StudioLabReviewSlot: Review } = await server.ssrLoadModule('/src/studio-review/StudioLabReview.tsx'));
});
after(async () => {
  try { await server?.close(); } finally { if (cacheDir) await rm(cacheDir, { recursive: true, force: true }); }
});

const initial = {
  surface: 'practice', search: '', practiceHref: '/netops-academy/#practice', returnHref: undefined,
  origin: undefined, navigationSpec: {}, navigateExact() { assert.fail('Must not navigate when rendering'); },
};
const render = props => renderToStaticMarkup(createElement(Review, { ...initial, ...props }));
const fixtures = createAcademyPrototypeLabRegistry().list().map(({ scenario }) => scenario);

test('the Studio catalogue exposes six named labs, their learning aims and a button for every registered scenario', () => {
  const markup = render();
  assert.match(markup, /Тестовый прототип/);
  assert.ok(markup.includes('Лаборатории: 6 · Сценарии: ' + fixtures.length + '.'));
  assert.equal([...markup.matchAll(/<article /g)].length, 6);
  assert.equal([...markup.matchAll(/<button /g)].length, fixtures.length);
  for (const title of ['Network CLI', 'Linux Lab', 'Packet Lab', 'Network Builder', 'Code Lab', 'Cloud Lab']) {
    assert.ok(markup.includes('>' + title + '</h3>'), title);
  }
  for (const aim of [/access VLAN/, /права на учебный файл/, /IP получателя/, /какие порты/,
    /входных данных и результата/, /вымышленные ресурсы/]) assert.match(markup, aim);
  for (const { title } of fixtures) assert.ok(markup.includes(title), title);
  assert.doesNotMatch(markup, /<select|Запустить сценарий|data-review-result/);
});

test('a pinned scenario retains its separate manual start, and stale pins cannot start', () => {
  const fixture = fixtures[0];
  const exact = '?academy-lab-review=' + fixture.id + '.' + fixture.revision + '.' + fixture.topology.revision;
  const enabled = render({ search: exact });
  assert.match(enabled, /Запустить сценарий/);
  assert.match(enabled, /Вернуться к выбору сценария/);
  assert.doesNotMatch(enabled, /data-review-result/);
  const stale = render({ search: exact + '99' });
  assert.match(stale, /role="alert"/);
  assert.doesNotMatch(stale, /Запустить сценарий|data-review-result/);
});
