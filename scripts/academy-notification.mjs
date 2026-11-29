// Disabled producer contract only. No network, environment, credentials or transport.
import { classifyAcademyNotification, validTelegramReceipt } from './telegram-event.mjs';

export const ACADEMY_NOTIFICATION_SCHEMA = 1;
const repoId = 1476216199;
const repoName = 'apotet/netops-academy';
const workflowId = 434286086; // GitHub workflow .github/workflows/academy.yml
const workflowName = 'Academy CI and Pages';
const siteRoot = 'https://apotet.github.io/netops-academy/';
const releaseUrl = siteRoot + 'release.json';
const repoUrl = 'https://github.com/' + repoName;
const isId = (value) => Number.isSafeInteger(value) && value > 0;
const isSha = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isChat = (value) => typeof value === 'string' && /^-?[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
const isRepo = (repo) => repo?.id === repoId && repo.full_name === repoName;
const runLink = (run) => repoUrl + '/actions/runs/' + run.id + '/attempts/' + run.run_attempt;

function exactRun(repo, run) {
  return isRepo(repo) && isRepo(run?.repository) && isRepo(run?.head_repository) &&
    run.workflow_id === workflowId && run.name === workflowName &&
    run.status === 'completed' && isId(run.id) && isId(run.run_attempt) && isSha(run.head_sha);
}

function internalDevelopPull(pull) {
  return pull?.state === 'open' && pull.merged === false && isId(pull.number) && isId(pull.user?.id) &&
    isRepo(pull.base?.repo) && pull.base.ref === 'develop' &&
    isRepo(pull.head?.repo) && typeof pull.head.ref === 'string' && isSha(pull.head.sha) &&
    pull.head.ref !== 'main' && pull.head.ref !== 'develop';
}

function completedPullVerify(repo, pull, run, jobs) {
  if (!exactRun(repo, run) || run.event !== 'pull_request' || run.conclusion !== 'success' ||
    run.head_sha !== pull.head.sha || run.head_branch !== pull.head.ref || !Array.isArray(run.pull_requests)) return false;
  const links = run.pull_requests.filter(link => link?.number === pull.number &&
    link.head?.sha === pull.head.sha && link.head?.ref === pull.head.ref && link.head?.repo?.id === repoId &&
    link.base?.ref === 'develop' && link.base?.repo?.id === repoId);
  if (links.length !== 1 || !Array.isArray(jobs) || jobs.some(job =>
    job?.run_id !== run.id || job.run_attempt !== run.run_attempt || job.status !== 'completed')) return false;
  const verify = jobs.filter(job => job.name === 'verify');
  const deploy = jobs.filter(job => job.name === 'deploy');
  return verify.length === 1 && verify[0].conclusion === 'success' &&
    deploy.length === 1 && deploy[0].conclusion === 'skipped';
}

// No identity is approved by default. An allowlist comes from protected sender configuration,
// never the payload. Record fields must be normalized from an independently verified source.
function matchingFinalAudit(policy, pull, audit) {
  return audit?.repoId === repoId && isId(audit.recordId) && isId(audit.actorId) &&
    audit.actorId !== pull.user.id && Array.isArray(policy?.auditActorIds) &&
    policy.auditActorIds.includes(audit.actorId) && audit.pullNumber === pull.number &&
    audit.sha === pull.head.sha && audit.status === 'final' &&
    ['pass', 'fix', 'blocked'].includes(audit.verdict);
}

const envelope = (kind, sha, suffix, text) => Object.freeze({
  schema: ACADEMY_NOTIFICATION_SCHEMA,
  project: 'Academy',
  kind,
  sha,
  key: ['academy', 'v1', repoId, kind, ...suffix].join(':'),
  text: '[Academy] ' + text,
});

/**
 * Called exclusively with metadata independently read by the protected sender.
 * This is field consistency and fail-closed qualification, not webhook or actor authentication.
 * Nobody may inject arbitrary text or a destination into the resulting envelope.
 */
export function classifyAcademyEnvelope(evidence, policy = {}) {
  const { topic, repo, run, jobs, publication, pull, audit, branchHead } = evidence ?? {};
  if (!isRepo(repo)) return null;

  if (topic === 'ci' || topic === 'published') {
    if (!exactRun(repo, run)) return null;
    const ready = classifyAcademyNotification(repo, run, jobs);
    const sha = run.head_sha;
    const short = sha.slice(0, 8);
    if (topic === 'ci' && ready?.kind === 'ci' && branchHead === sha) {
      const result = run.conclusion === 'success' ? 'прошла' : 'не прошла';
      return envelope('ci', sha, ['develop', sha, run.conclusion],
        'Проверка develop ' + result + ' (' + short + ')\n' + runLink(run));
    }
    if (topic === 'published' && ready?.kind === 'release' &&
      publication?.url === releaseUrl && publication.httpStatus === 200 &&
      publication.data?.schemaVersion === 1 && publication.data.commit === sha) {
      return envelope('published', sha, ['main', sha],
        'Опубликовано (' + short + '): ' + siteRoot + '\n' + runLink(run));
    }
    return null;
  }

  if ((topic === 'audit' || topic === 'ready') && internalDevelopPull(pull) && matchingFinalAudit(policy, pull, audit)) {
    const sha = pull.head.sha;
    const short = sha.slice(0, 8);
    const link = repoUrl + '/pull/' + pull.number;
    const id = [pull.number, sha];
    if (topic === 'audit') {
      const label = { pass: 'PASS', fix: 'FIX', blocked: 'BLOCKED' }[audit.verdict];
      return envelope('audit', sha, [...id, audit.verdict],
        'Независимый аудит PR #' + pull.number + ': ' + label + ' (' + short + ')\n' + link);
    }
    if (pull.draft === false && audit.verdict === 'pass' && completedPullVerify(repo, pull, run, jobs)) {
      return envelope('ready', sha, id, 'PR #' + pull.number + ' готов к приёмке (' + short + ')\n' + link);
    }
  }
  return null;
}

/**
 * Pure interpretation of the one transport attempt attached to a reserved key.
 * A missing, malformed or different-chat receipt cannot confirm delivery.
 * Never retry automatically after a request may have started.
 */
export function academyDeliveryStatus({ attempt, approvedChatId, receipt } = {}) {
  if (attempt !== 'not-started' && attempt !== 'started') {
    return { state: 'unavailable', retryAutomatically: false };
  }
  if (attempt === 'not-started') {
    return { state: isChat(approvedChatId) && receipt === undefined ? 'not-attempted' : 'unavailable', retryAutomatically: false };
  }
  if (!validTelegramReceipt(receipt, approvedChatId)) {
    return { state: 'ambiguous', retryAutomatically: false };
  }
  return { state: 'confirmed', messageId: receipt.result.message_id, retryAutomatically: false };
}
