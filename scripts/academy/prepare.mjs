import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const base = '/netops-academy/';
const scratch = mkdtempSync(join(tmpdir(), 'academy-release-'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const cache = process.env.ACADEMY_ARCHIVE_CACHE;
const inputs = {
  mirror: {
    sha: '2ba0d4a482d3d9265e2edf743ad1d15946abc745',
    digest: '4c52d24f62c0736306f07d4c05f4019ff5676e4f5d63dd618e285ba115cbff86',
  },
  studio: {
    sha: '3149d2db113492ad06e019261f366d30b17ca89f',
    digest: 'b3db05e4567cdfc2c76802b1cb1af7a2d40f274fbf9d4732c007cadfc5edf4a7',
  },
};

function run(file, args, cwd = root, env = process.env) {
  execFileSync(file, args, { cwd, env, stdio: 'inherit', timeout: 180_000 });
}
function extract(name) {
  const {sha,digest} = inputs[name];
  const archive = cache ? resolve(cache, name + '.tgz') : join(scratch, name + '.tgz');
  if (!cache) run('curl', [
    '--fail', '--location', '--silent', '--show-error', '--retry', '2', '--max-time', '70',
    '--output', archive, 'https://codeload.github.com/apotet/netops-academy-mirror/tar.gz/' + sha,
  ]);
  if (createHash('sha256').update(readFileSync(archive)).digest('hex') !== digest) {
    throw new Error('Unverified archive for ' + name + ' at ' + sha);
  }
  const dest = join(scratch, name);
  mkdirSync(dest);
  run('tar', ['-xzf', archive, '--strip-components=1', '-C', dest]);
  return dest;
}
function replaceOnce(path, before, after) {
  const current = readFileSync(path, 'utf8');
  if (current.split(before).length !== 2) throw new Error('Unexpected upstream content: ' + path);
  writeFileSync(path, current.replace(before, () => after));
}

try {
  const mirror = extract('mirror');
  const studio = extract('studio');
  const src = join(root, 'src');
  const publicDir = join(root, 'public');
  for (const asset of ['textbook-catalog.js', 'textbook-catalog.css', 'studio-cli-hud.js', 'studio-cli-hud.css']) {
    cpSync(join(mirror, 'assets', asset), join(src, asset));
  }
  replaceOnce(join(src,'textbook-catalog.js'), "import('./practice-studio.js?v=20261210-stage4-clean')",
    "import(/* @vite-ignore */ import.meta.env.BASE_URL + 'assets/practice-studio.js?v=20261218')");
  for (const dir of ['net-05', 'net05-5-1-preview-v2']) {
    cpSync(join(mirror, dir), join(publicDir, dir), {
      recursive: true, filter: path => !path.endsWith('.md'),
    });
  }
  replaceOnce(join(publicDir,'net-05/index.html'),
    'https://apotet.github.io/netops-academy-mirror/?academy-target=',
    '../?academy-target=');
  replaceOnce(join(publicDir,'net-05/special-ipv4.html'),
    '<button type="button" class="btn-secondary" id="read-54"',
    '<a class="btn-secondary" data-lab data-preprod-linux href="../?tab=linux-lab&amp;lab=5.3&amp;from=net05-5.4#practice">Открыть Linux Lab 5.3</a>\n            <button type="button" class="btn-secondary" id="read-54"');
  const navigation = join(publicDir,'net-05/paragraph-navigation.js');
  replaceOnce(navigation, `    saved = value;
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
      isPersisted = true;
    } catch { isPersisted = false; }`, `    try {
      const expected = value ? JSON.stringify(value) : null;
      if (expected !== null) localStorage.setItem(key, expected);
      else localStorage.removeItem(key);
      isPersisted = localStorage.getItem(key) === expected;
    } catch { isPersisted = false; }
    if (isPersisted) saved = value;`);
  replaceOnce(navigation, 'Браузер не сохранил выбор. Он действует только на открытой странице.',
    'Браузер не сохранил выбор. Предыдущая отметка не изменена.');
  replaceOnce(navigation, 'saved = read(); render();', 'saved = read(); isPersisted = true; render();');
  const app = join(studio, 'src/labs-workbench/LabsStudioApp.tsx');
  const marker = '        {/* Single-line Studio Lab Sub-Navigation Bar */}';
  replaceOnce(app, marker, `        {isConsoleLab && effectiveLessonReturn && (
          <nav aria-label="Возврат к параграфу" className="px-3 py-1 md:hidden">
            <a href={effectiveLessonReturn.href} title={effectiveLessonReturn.title}
              data-lesson-return="true" className="inline-flex items-center min-h-9 rounded px-2 text-sm font-medium text-[#1e3a8a] dark:text-[#93c5fd]">
              {effectiveLessonReturn.label}
            </a>
          </nav>
        )}
` + marker);
  run(npm, ['ci', '--no-audit', '--no-fund'], studio);
  run(npm, ['exec', '--', 'vite', 'build', '-c', 'vite.practice-embed.config.ts'], studio,
    {...process.env, VITE_BASE_PATH: base});
  mkdirSync(join(publicDir, 'assets'), {recursive:true});
  for (const name of ['practice-studio.js','practice-studio.css']) {
    cpSync(join(studio,'dist-practice-embed',name), join(publicDir,'assets',name));
  }
} finally {
  rmSync(scratch, {recursive:true, force:true});
}
