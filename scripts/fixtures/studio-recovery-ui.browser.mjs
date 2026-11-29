import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL(process.argv[2] || 'http://127.0.0.1:8893/netops-academy/');
assert.equal(root.hostname, '127.0.0.1');
assert.equal(root.pathname, '/netops-academy/');
const ui = new URL('scripts/fixtures/studio-recovery-ui.html', root).href;
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.ACADEMY_CHROMIUM, args: ['--no-sandbox'] });
const storage = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)])));
const fill = async (page, values) => {
  for (const [field, value] of Object.entries(values)) await page.locator('[name="' + field + '"]').fill(value);
};
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const status = (page, pattern) => page.locator('[role="status"]').filter({ hasText: pattern }).waitFor();
const inputFile = (page, selector, buffer, name = 'archive.json') => page.locator(selector)
  .setInputFiles({ name, mimeType: 'application/json', buffer });
const escape = [];
async function profile(width, theme) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: theme, acceptDownloads: true });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === root.origin) return route.continue();
    escape.push(route.request().url());
    return route.abort();
  });
  return context;
}

try {
  for (const [width, theme] of [[390, 'dark'], [1440, 'light']]) {
    const source = await profile(width, theme), target = await profile(width, theme), broken = await profile(width, theme);
    const a = await source.newPage(), b = await target.newPage(), c = await broken.newPage();
    const errors = [];
    [a,b,c].forEach(page => page.on('pageerror', error => errors.push(String(error))));
    await a.goto(root.href + '#progress');
    await a.evaluate(async base => {
      const { createStudioJournal } = await import(base + 'src/engine/studio-journal.ts');
      localStorage.setItem('netops-academy-demo-session-v2',
        ' {"readLessonIds":["demo-net05-l2"],"completedObjectiveIds":["obj-subnet-split"],"assessmentAnswers":{"demo-q1":0},"assessmentSubmitted":false,"isSimulatedPreset":false} ');
      const journal = createStudioJournal(localStorage, { nextId: () => 'recovery-ui-synthetic-mark' });
      if (!journal.dispatch({ type: 'toggle-lesson', id: 'demo-net05-l3' }).saved) throw Error('Source setup failed');
    }, root.href);
    await a.reload();
    const [archiveDownload] = await Promise.all([a.waitForEvent('download'), click(a, 'Скачать архив журнала')]);
    const raw = await readFile(await archiveDownload.path());
    const trusted = JSON.parse(raw);
    const independent = { scope: trusted.archive.scope, versionKey: trusted.archive.versionKey, expectedSha256: trusted.sha256 };
    const sourceBefore = await storage(a);
    // Real-profile rejection, including legacy and runtime markers.
    await a.goto(ui);
    await fill(a, independent);
    await click(a, 'Создать ID и код для нового профиля');
    await inputFile(a, '#recovery-source', raw);
    await click(a, 'Проверить без записи');
    await status(a, /Этот профиль не пуст/);
    assert.deepEqual(await storage(a), sourceBefore);

    await c.goto(ui);
    await fill(c, { ...independent, versionKey: 'unknown-revision' });
    await click(c, 'Создать ID и код для нового профиля');
    await inputFile(c, '#recovery-source', raw);
    await click(c, 'Проверить без записи');
    await status(c, /не соответствуют известной области и ревизии/);
    await fill(c, independent);
    await inputFile(c, '#recovery-source', Buffer.from('{'));
    await click(c, 'Проверить без записи');
    await status(c, /Архив повреждён/);
    assert.deepEqual(await storage(c), {});

    await b.goto(ui);
    await b.locator('[data-theme="' + theme + '"]').waitFor();
    await fill(b, independent);
    await click(b, 'Создать ID и код для нового профиля');
    const localPlan = {
      ...independent, quarantineId: await b.locator('[name="quarantineId"]').inputValue(),
      profileToken: await b.locator('[name="profileToken"]').inputValue(),
    };
    await inputFile(b, '#recovery-source', raw);
    await click(b, 'Проверить без записи');
    await status(b, /В профиль ничего не записано/);
    assert.deepEqual(await storage(b), {});
    assert.equal(await b.locator('#recovery-confirm').isDisabled(), true);
    const [backup] = await Promise.all([b.waitForEvent('download'), click(b, 'Скачать проверенную копию')]);
    const backupBytes = await readFile(await backup.path());
    assert.deepEqual(backupBytes, raw);
    await inputFile(b, '#recovery-backup', Buffer.concat([backupBytes, Buffer.from(' ')]));
    await status(b, /Открытая копия отличается/);
    assert.equal(await b.locator('#recovery-confirm').isDisabled(), true);
    await inputFile(b, '#recovery-backup', backupBytes, backup.suggestedFilename());
    await status(b, /побайтно совпадает/);
    assert.equal(await b.locator('#recovery-confirm').isDisabled(), true);
    assert.deepEqual(await storage(b), {});
    await b.locator('#recovery-consent').check();
    await click(b, 'Поместить копию в карантин');
    await status(b, /Копия записана и повторно проверена/);
    const final = await storage(b);
    assert.equal(Object.keys(final).length, 2);
    assert.ok(Object.keys(final).every(k => /^netops-academy-recovery-(profile|quarantine)-v1:/.test(k)));
    await b.reload();
    await fill(b, localPlan);
    await click(b, 'Проверить сохранённый карантин');
    await status(b, /Карантинная копия цела/);
    assert.deepEqual(await storage(b), final);
    const dimensions = await b.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    assert.equal(dimensions[0], dimensions[1]);
    await b.goto(root.href + '#progress');
    const progress = await b.evaluate(async base => {
      const { createStudioJournal } = await import(base + 'src/engine/studio-journal.ts');
      return createStudioJournal(localStorage).load();
    }, root.href);
    assert.equal(progress.available, true);
    assert.deepEqual(progress.session.readLessonIds, []);
    assert.deepEqual(progress.session.completedObjectiveIds, []);
    assert.deepEqual(progress.session.assessmentAnswers, {});
    assert.equal(progress.session.assessmentSubmitted, false);
    for (const [key, value] of Object.entries(final)) assert.equal((await storage(b))[key], value);
    assert.deepEqual(await storage(a), sourceBefore);
    assert.deepEqual(errors, []);
    console.log('PASS', width, theme, 'actual Studio export → isolated UI preflight → backup download/readback → explicit quarantine → F5 inspect; no active/legacy mutation or credit');
    await source.close();
    await target.close();
    await broken.close();
  }
  assert.deepEqual(escape, []);
} finally { await browser.close(); }
