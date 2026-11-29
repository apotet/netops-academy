import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const directory = new URL('../.github/workflows/', import.meta.url);
const workflow = readFileSync(new URL('academy.yml', directory), 'utf8');
const mainOnly = "if: github.event_name == 'push' && github.ref == 'refs/heads/main'";

test('only verified main pushes can publish to production Pages', () => {
  assert.deepEqual(readdirSync(directory).sort(), ['academy.yml', 'opencode-audit.yml', 'opencode-offline.yml']);
  for (const name of ['opencode-audit.yml', 'opencode-offline.yml']) {
    const audit = readFileSync(new URL(name, directory), 'utf8');
    assert.doesNotMatch(audit, /actions\/(?:deploy-pages|upload-pages-artifact)|pages: write|id-token: write|pull_request_target/);
  }
  const [verify, deploy] = workflow.split(/^  deploy:\s*$/m);
  assert.equal(workflow.split(mainOnly).length - 1, 2, 'Pages upload and deploy must each be main-only');
  assert.ok(verify.includes(mainOnly));
  assert.ok(deploy.trimStart().startsWith(mainOnly));
  assert.match(deploy, /^    needs: verify$/m);
  assert.match(deploy, /actions\/deploy-pages@v4/);
  assert.doesNotMatch(verify, /actions\/deploy-pages|pages: write|id-token: write/);
  assert.match(verify, /persist-credentials: false/);
  assert.doesNotMatch(workflow, /\bsecrets\b|^\s*token:|https?:\/\/|pull_request_target|workflow_dispatch/m);
});

test('develop review build is a separate SHA-stamped artifact; release PR requires local develop', () => {
  assert.match(workflow, /pull_request:\n    branches: \[main, develop\]/);
  assert.match(workflow, /push:\n    branches: \[main, develop\]/);
  assert.match(workflow, /github.event_name == 'pull_request' && github.base_ref == 'main'/);
  assert.match(workflow, /test "\$RELEASE_SOURCE" = develop && test "\$RELEASE_REPO" = "\$GITHUB_REPOSITORY"/);
  assert.match(workflow, /node scripts\/write-release.mjs/);
  assert.match(workflow, /github.ref == 'refs\/heads\/develop'\) \|\| \(github.event_name == 'pull_request' && github.base_ref == 'develop'\)/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
  assert.match(workflow, /name: academy-preview-\$\{\{ github.sha \}\}/);
  assert.deepEqual([...workflow.matchAll(/^\s+(\w+(?:-\w+)?): write$/gm)].map(m => m[1]), ['pages', 'id-token']);
});
