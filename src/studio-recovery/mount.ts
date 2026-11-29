import '../academy.css';
import './recovery.css';
import {
  allowsRecoveryPage, createStudioRecoveryFlow, MAX_RECOVERY_FILE_BYTES, STUDIO_BACKUP_FILENAME,
} from './flow.ts';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = byId<HTMLParagraphElement>('recovery-status');
const tell = (message: string) => { status.textContent = message; };

function explain(reason: string) {
  switch (reason) {
    case 'wrong-profile': return 'Этот профиль не пуст или не соответствует указанному карантину. Ничего не перезаписано. Откройте новый отдельный профиль для создания копии.';
    case 'invalid-plan': return 'Введённые данные не соответствуют известной области и ревизии журнала. Запись не начата.';
    case 'invalid-package':
    case 'invalid-copy':
    case 'incompatible-copy': return 'Архив повреждён или содержит неизвестный формат, ревизию либо историю. Копия не принята.';
    case 'digest-mismatch': return 'Хеш архива не совпал с доверенным SHA‑256. Копия не принята.';
    case 'integrity-unavailable': return 'Браузер не смог проверить целостность. Запись не выполнена.';
    case 'backup-mismatch': return 'Открытая копия отличается от проверенного файла. Скачайте её заново и повторите сверку.';
    case 'empty': return 'В этом подготовленном профиле нет проверенной карантинной копии.';
    case 'busy': return 'В этой вкладке или локальном профиле уже выполняется проверка. Дождитесь результата.';
    default: return 'Подтвердить операцию не удалось. Проверьте сохранённый карантин без записи. Не повторяйте запись автоматически.';
  }
}

async function readBytes(input: HTMLInputElement) {
  const file = input.files?.[0];
  if (!file || !file.size || file.size > MAX_RECOVERY_FILE_BYTES) throw new Error('Unsupported file size');
  return new Uint8Array(await file.arrayBuffer());
}

function mount() {
  const flow = createStudioRecoveryFlow(window.localStorage);
  const form = byId<HTMLFormElement>('recovery-form');
  const source = byId<HTMLInputElement>('recovery-source');
  const backup = byId<HTMLInputElement>('recovery-backup');
  const backupStep = byId<HTMLFieldSetElement>('recovery-backup-step');
  const confirmStep = byId<HTMLFieldSetElement>('recovery-confirm-step');
  const consent = byId<HTMLInputElement>('recovery-consent');
  const confirm = byId<HTMLButtonElement>('recovery-confirm');
  const planField = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const getPlan = () => ({
    scope: planField('scope').value.trim(),
    versionKey: planField('versionKey').value.trim(),
    expectedSha256: planField('expectedSha256').value.trim(),
    quarantineId: planField('quarantineId').value.trim(),
    profileToken: planField('profileToken').value.trim(),
  });
  let change = 0, saving = false;
  function clearSteps() {
    backupStep.disabled = true;
    backup.disabled = true;
    backup.value = '';
    confirmStep.disabled = true;
    confirm.disabled = true;
    consent.checked = false;
  }
  function invalidate() {
    change += 1;
    flow.invalidate();
    clearSteps();
  }
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => {
    if (event.target === backup || event.target === consent) return;
    invalidate();
    tell('Параметры изменились. Пройдите предварительную проверку заново.');
  });
  // Some browsers dispatch only change for a file picker.
  source.addEventListener('change', invalidate);
  consent.addEventListener('change', () => { confirm.disabled = !consent.checked || confirmStep.disabled; });
  window.addEventListener('storage', () => {
    if (saving) return;
    invalidate();
    tell('Хранилище изменилось в другой вкладке. Повторите предварительную проверку.');
  });
  byId('recovery-plan-id').addEventListener('click', () => {
    invalidate();
    planField('quarantineId').value = 'recovery-' + crypto.randomUUID();
    planField('profileToken').value = crypto.randomUUID();
    tell('Новый ID и код созданы. Сохраните их отдельно. Записей в профиле ещё нет.');
  });
  byId('recovery-preflight').addEventListener('click', async () => {
    invalidate();
    const started = change;
    const plan = getPlan();
    try {
      const bytes = await readBytes(source);
      if (started !== change) return;
      const result = await flow.preflight(plan, bytes);
      if (started !== change) return;
      if (!result.ok) { tell(explain(result.reason)); return; }
      backupStep.disabled = false;
      tell('Область, ревизия и целостность проверены. В профиль ничего не записано. Сохраните копию перед записью.');
    } catch {
      if (started === change) tell('Выберите читаемый JSON-файл до 2 МБ. Запись не начата.');
    }
  });
  byId('recovery-export').addEventListener('click', () => {
    const bytes = flow.exportBackup();
    if (!bytes) return;
    backup.disabled = true;
    backup.value = '';
    confirmStep.disabled = true;
    confirm.disabled = true;
    consent.checked = false;
    try {
      const link = document.createElement('a');
      const href = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
      link.href = href;
      link.download = STUDIO_BACKUP_FILENAME;
      document.body.append(link);
      try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(href), 1000); }
      backup.disabled = false;
      tell('Откройте только что скачанную копию. Браузер не подтверждает, куда был сохранён файл.');
    } catch { tell('Скачивание не началось. Повторите экспорт; запись не разрешена.'); }
  });
  backup.addEventListener('change', async () => {
    const started = change;
    const chosen = backup.files?.[0];
    flow.clearBackupProof();
    confirmStep.disabled = true;
    confirm.disabled = true;
    consent.checked = false;
    try {
      const bytes = await readBytes(backup);
      if (change !== started || chosen !== backup.files?.[0]) return;
      const checked = flow.verifySavedBackup(bytes);
      if (!checked.ok) { tell(explain(checked.reason)); return; }
      confirmStep.disabled = false;
      tell('Сохранённая копия побайтно совпадает. Запись в карантин начнётся только после подтверждения.');
    } catch {
      if (change === started) tell('Не удалось прочитать сохранённую копию.');
    }
  });
  confirm.addEventListener('click', async () => {
    if (saving || confirmStep.disabled || !consent.checked) return;
    if (!navigator.locks) { tell('Браузер не поддерживает блокировку локального профиля. Запись не начата.'); return; }
    saving = true;
    confirm.disabled = true;
    const started = change;
    try {
      const result = await navigator.locks.request('academy-studio-recovery-ui', { ifAvailable: true }, lock =>
        lock && started === change ? flow.confirm(consent.checked) : { ok: false as const, reason: 'busy' });
      clearSteps();
      tell(result.ok ? 'Копия записана и повторно проверена в карантине. Журнал, старый прогресс и зачёт не изменены.' :
        explain(result.reason));
    } catch {
      clearSteps();
      tell(explain('write-unconfirmed'));
    } finally { saving = false; }
  });
  byId('recovery-inspect').addEventListener('click', async () => {
    invalidate();
    const started = change;
    try {
      const checked = await flow.inspect(getPlan());
      if (started !== change) return;
      tell(checked.ok ? 'Карантинная копия цела и соответствует доверенному SHA‑256. Данные не активированы.' :
        explain(checked.reason));
    } catch {
      if (started === change) tell(explain('storage-unavailable'));
    }
  });

  const theme = matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => { document.documentElement.dataset.theme = theme.matches ? 'dark' : 'light'; };
  theme.addEventListener('change', applyTheme);
  applyTheme();
  form.hidden = false;
  tell('Работайте в новом отдельном профиле браузера и не открывайте в нём Studio до проверки. На этой странице активный журнал не запускается.');
}

if (status && allowsRecoveryPage(window.location, window.isSecureContext, window.top === window.self)) {
  try { mount(); } catch { tell('Нельзя открыть локальный операторский профиль. Запись не начата.'); }
}
