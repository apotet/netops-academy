import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const directory = new URL('../.github/workflows/', import.meta.url);
const workflow = readFileSync(new URL('academy.yml', directory), 'utf8');
const mainOnly = "if: github.event_name == 'push' && github.ref == 'refs/heads/main'";

test('workflow publishes only a verified main artifact, without external notifications', () => {
  assert.deepEqual(readdirSync(directory), ['academy.yml']);
  assert.deepEqual([...workflow.matchAll(/^\s+uses: ([^\s]+)$/gm)].map(m => m[1]), [
    'actions/checkout@v4', 'actions/setup-node@v4', 'actions/upload-pages-artifact@v3', 'actions/deploy-pages@v4',
  ]);
  assert.deepEqual([...workflow.matchAll(/^\s+(\w+(?:-\w+)?): write$/gm)].map(m => m[1]), ['pages', 'id-token']);
  assert.equal(workflow.split(mainOnly).length - 1, 3, 'provenance, upload and deploy must each be main-only');
  assert.match(workflow, /^    needs: verify$/m);
  assert.match(workflow, /persist-credentials: false/);
  assert.doesNotMatch(workflow, /\bsecrets\b|^\s*token:|https?:\/\/|pull_request_target|workflow_dispatch/m);
});
