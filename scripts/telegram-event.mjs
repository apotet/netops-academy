// Pure metadata classifier. Does not send messages or read secrets.
const REPO = 'apotet/netops-academy';
const WORKFLOW = 'Academy CI and Pages';
const SITE = 'https://apotet.github.io/netops-academy/';
const numeric = (value) => Number.isSafeInteger(value) && value > 0;

export function classifyAcademyNotification(repo, run, jobs) {
  if (repo?.id !== 1476216199 || repo.full_name !== REPO ||
      run?.name !== WORKFLOW || run.event !== 'push' || run.status !== 'completed' ||
      !numeric(run.id) || !numeric(run.run_attempt) || !/^[a-f0-9]{40}$/.test(run.head_sha ?? '')) return null;
  if (!Array.isArray(jobs) || jobs.some(job => job?.run_id !== run.id || job.run_attempt !== run.run_attempt ||
      job.status !== 'completed')) return null;
  const verifyJobs = jobs.filter(job => job.name === 'verify');
  const deployJobs = jobs.filter(job => job.name === 'deploy');
  if (verifyJobs.length !== 1 || deployJobs.length !== 1) return null;
  const [verify] = verifyJobs;
  const [deploy] = deployJobs;
  const link = 'https://github.com/' + REPO + '/actions/runs/' + run.id + '/attempts/' + run.run_attempt;
  const shortSha = run.head_sha.slice(0, 8);
  const make = (kind, text) => ({ key: [repo.id, run.id, run.run_attempt, kind].join(':'), kind, text });
  if (run.head_branch === 'main' && verify.conclusion === 'success' &&
      deploy.conclusion === 'success' && run.conclusion === 'success') {
    return make('release', 'Academy опубликована (' + shortSha + '): ' + SITE + '\n' + link);
  }
  if (run.head_branch === 'main' && run.conclusion === 'failure' &&
      (verify.conclusion === 'failure' || deploy.conclusion === 'failure')) {
    return make('release-failed', 'Academy: публикация не подтверждена (' + shortSha + ')\n' + link);
  }
  if (run.head_branch === 'develop' && deploy.conclusion === 'skipped' &&
      ['success','failure'].includes(run.conclusion) && verify.conclusion === run.conclusion) {
    const result = verify.conclusion === 'success' ? 'проверка develop прошла' : 'проверка develop не прошла';
    return make('ci', 'Academy: ' + result + ' (' + shortSha + ')\n' + link);
  }
  return null;
}

export function validTelegramReceipt(receipt, approvedChatId) {
  return typeof approvedChatId === 'string' && /^-?[1-9]\d*$/.test(approvedChatId) &&
    receipt?.ok === true && numeric(receipt.result?.message_id) &&
    Number.isSafeInteger(receipt.result?.chat?.id) && String(receipt.result.chat.id) === approvedChatId;
}
