import { writeFileSync } from 'node:fs';

const sha = process.env.GITHUB_SHA;
if (!sha || !/^[0-9a-f]{40}$/.test(sha)) {
  throw new Error('Pages provenance: a validated GitHub commit SHA is required');
}
writeFileSync(new URL('../dist/release.json', import.meta.url),
  JSON.stringify({ schemaVersion: 1, commit: sha }, null, 2) + '\n');
