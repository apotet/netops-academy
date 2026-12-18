import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const root = resolve('dist');
const prefix = '/netops-academy/';
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const generatedAssets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]);
if (!generatedAssets.some(url => url.startsWith(prefix + 'assets/') && url.endsWith('.js'))) {
  throw new Error('Pages smoke: no project-relative JS entry in dist/index.html');
}
for (const url of generatedAssets) {
  if (url.startsWith('//') || /^https?:/i.test(url)) {
    throw new Error(`Pages smoke: external asset ${url}`);
  }
  if (url.startsWith('#')) continue;
  if (!url.startsWith(prefix)) throw new Error(`Pages smoke: invalid base path: ${url}`);
  const path = resolve(root, url.slice(prefix.length));
  if (!path.startsWith(root + sep) || !existsSync(path)) throw new Error(`Pages smoke: missing asset: ${url}`);
}
console.log('Pages smoke: entry and generated assets resolve under /netops-academy/');

for (const path of ['assets/practice-studio.js','assets/practice-studio.css','net-05/index.html',
  'net-05/vlsm.html','net-05/special-ipv4.html','net-05/ipv6.html']) {
  if (!existsSync(resolve(root,path))) throw new Error('Academy release: missing ' + path);
}
for (const path of ['vm-labs','automation-labs','telemetry-pilot']) {
  if (existsSync(resolve(root,path))) throw new Error('Standalone practicum is not in this release: ' + path);
}
for (const path of ['assets/practice-studio.js','net-05/index.html','net-05/special-ipv4.html','net-05/ipv6.html']) {
  const value = readFileSync(resolve(root,path),'utf8');
  if (value.includes('/netops-academy-mirror/')) throw new Error('Mirror path in production: ' + path);
}
console.log('PASS: NET-05 and Studio present; separate practicums absent; no mirror paths in release entries');
