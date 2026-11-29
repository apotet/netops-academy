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
