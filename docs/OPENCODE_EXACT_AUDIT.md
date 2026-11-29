# OpenCode exact-checkout audits (#616)

This is infrastructure only. No course/design changes, merge, deploy, or production activation.
The initial failure in mirror #615 spent quota on mirror `ab939930...` instead of Academy PR #4.
Prose URLs now fail closed when they point outside the host repository without explicit metadata.
The existing same-repository Audit-SHA + Audit-Source packet route remains supported.

## Setup and activation

Each repository needs its **own** Actions repository secret `ZAI_CODING_API_KEY`:
Settings → Secrets and variables → Actions → New repository secret. Enter the owner's
Z.AI **Coding Plan** key there; do not paste it into an issue, a PR, logs, or chat.
The trusted step maps it to OpenCode's `ZHIPU_API_KEY`. There is no paid API fallback.
The owner's Coding Plan must permit this CI use. Missing keys fail before model invocation.
Secret names/values were not accessible to the implementation session (GitHub returned 403).
No secrets were copied between repositories.

The audit workflow accepts only owner `apotet`, first attempt, runtime from `main`,
and owner-authored task issues (not PR comments). Opening `[OPENCODE] ...` runs only a dry-run.
An exact `/opencode run zai-coding-plan glm-5.4 confirm-ci-terms` comment reserves one
quota-consuming attempt. `workflow_dispatch` needs `issue`, `paid=true` and
`ci_terms_confirmed=true`; default `paid=false` never starts OpenCode or reads a key.
A durable bot marker prevents a second attempt on the same issue, including uncertain failures.
Do not rerun #615 or remove its marker. No automatic retry, merge or deploy.

**Academy activation requires separate owner approval.** This infrastructure PR targets
`develop`. Merging it there does not activate issue events: GitHub needs the workflow on
the default branch (`main`). Do not merge to main or change the default branch to test it.
The PR-only `opencode-offline.yml` validates tests and a detached dry-run without secrets;
this is the safe pre-activation check. After review, the owner can separately approve
an infrastructure-only activation on main (not the Academy course/progress changes).
The mirror also requires review/merge of its infrastructure PR before using the new route.
Existing main audit behavior has not been changed by preparing these branches.

## Exact target and one approved Academy audit

Use a **new**, owner-authored issue after infrastructure activation, with these literal lines:

```text
Audit-Repository: apotet/netops-academy
Audit-Ref: refs/pull/4/head
Audit-PR: 4
Audit-SHA: 73522acdb50b5656664235f39b7894ff3043327d
Audit-Tree: 69bcf42936cd898a921648aadce591e4a625f39a
```

Task: independently audit the action/reset journal, revision compatibility, A→C, A→B→C,
C→A→C with actions during rollback, resets before/after rollback, repeated imports,
corrupt data, F5, competing writes, and no false skill confirmation. Inspect source and
PR diff rather than relying on Fedot's report (#613). Historical `4389bd3` cannot read
the journal and must not be declared compatible. Return PASS/FIX/REVIEW with file:line
evidence and explicitly UNVERIFIED items. No edits, execution, merge, deploy or delegation.
The model is read-only: it cannot itself execute browser/tests; any dynamic checks it cannot
substantiate must remain UNVERIFIED, and incomplete scope must not be reported complete.

The REST preflight resolves the ref and validates SHA/tree and same-repository PR head;
fork heads and targets outside the two explicit repositories are rejected. A changed PR
head requires agreement on a new target, not an automatic update. The checkout uses the
pinned SHA, fetches history, and verifies detached HEAD, canonical origin, tree and cleanliness
before any model call. The PR base SHA is captured and `git diff base...head` archived as
`target.diff`; `checkout.json` records the verified identity. Runtime always comes from the
host workflow checkout, never the target. No target dependencies, hooks, tests, shell, or
OpenCode plugins/config are executed with secrets. OpenCode runs `--pure` in an isolated
workspace, with only read/search tools and the pinned target path allowed externally.

Both repositories are public; the host GITHUB_TOKEN suffices for this route. A private
cross-repository target without read access fails closed; do not broaden credentials silently.

## Verification evidence

At implementation time GitHub API confirmed PR #4 remains open at the SHA above, base
`1948ef211a62129227436a188a0e40fa1b5b6c60`. Its local Git tree matched exactly.
Each repository: 19 Python tests + 11 Node policy tests passed, including real Git fixture
mismatches (repo/SHA/tree/dirty checkout) rejecting before any OpenCode invocation.
Both runtimes completed credential-free dry-runs on detached clones: mirror
`ab939930ca76ef41b42b07326cb76a8ac662ec10`, and Academy PR #4 above with its full PR diff.
These are **dry_run**, not a model audit or PASS. YAML parsed offline.

Commands (from each repository):

```sh
python3 -m unittest discover -s tests -p 'test_opencode*.py'
node tests/opencode_control.test.cjs
```

No live model call was made: this environment has no bound Z.AI credential, GitHub does
not expose secret values, and the new trusted main workflow is not activated. Do not
claim a live run or independent acceptance of PR #4 until an actual result artifact exists.
