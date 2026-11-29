import {
  CONTRACT_SCHEMA_VERSION,
  validateCatalog,
  type Assessment,
  type Catalog,
  type Course,
  type CourseModule,
  type ModuleProgress,
  type Practice,
} from '../contracts/index.ts';
import { createModuleEngine, type ModuleSession } from '../engine/module.ts';
import { createModuleSessionStore, objectRecord, onlyStrings, type ModuleStorageCodec, type StoragePort } from '../engine/storage.ts';

/**
 * Isolated demonstration module for NET-05 (IP-адресация).
 * It is intentionally kept outside EMPTY_CATALOG so Stage 1 production contracts
 * stay empty until curated topics are formally migrated one by one.
 */

export interface DemoMarginNote {
  readonly label: string;
  readonly text: string;
}

export interface DemoLessonSection {
  readonly id: string;
  readonly revision: number;
  readonly contentKey: string;
  readonly sectionCode: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly readingTime: string;
  readonly lead: string;
  readonly pullQuote: string;
  readonly plainParagraphs: readonly string[];
  readonly engineeringParagraphs: readonly string[];
  readonly practicalRule: string;
  readonly marginNotes: readonly DemoMarginNote[];
  readonly showSubnetWorkbench?: boolean;
}

export interface DemoAssessmentQuestion {
  readonly id: string;
  readonly sectionId: string;
  readonly prompt: string;
  readonly options: readonly string[];
  readonly correctIndex: number;
  readonly explanation: string;
}

export interface DemoPracticeObjective {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly prompt: string;
}

export const DEMO_LESSONS: readonly DemoLessonSection[] = [
  {
    id: 'demo-net05-l1',
    revision: 1,
    contentKey: 'demo-net05-logical-boundary',
    sectionCode: '§ 5.1',
    title: 'Логическая адресация и граница сети',
    shortTitle: 'Граница сети',
    readingTime: '6 мин',
    lead: 'Почему IP-адрес без маски бесполезен и как хост решает — отправить пакет напрямую по L2 или передать шлюзу по умолчанию.',
    pullQuote: 'Маска сети — это не суффикс для красоты, а единственное правило, по которому хост отличает соседа от внешнего мира.',
    plainParagraphs: [
      'Когда узел отправляет пакет на целевой IP-адрес, он сначала выполняет побитовое «И» между своим адресом и собственной маской, а затем — между адресом получателя и той же самой маской. Если префиксы совпали, получатель находится в том же широковещательном домене, и узел ищет его MAC через ARP.',
      'Если префиксы различаются, узел даже не пытается спрашивать ARP для конечного адреса. Вместо этого он инкапсулирует пакет в Ethernet-кадр с MAC-адресом шлюза по умолчанию, оставляя IP получателя неизменным.',
    ],
    engineeringParagraphs: [
      'В стеке ядра Linux решение о локальной доставке принимается при поиске в FIB (Forwarding Information Base): маршрут directly connected (scope link) порождает запись в таблице соседей (neigh/ARP или NDP), тогда как маршрут via gateway отправляет кадр на L2-адрес следующего хопа.',
      'Если на одном хосте в VLAN настроена маска /24, а на шлюзе — /25, возникает асимметричная связность: часть адресов верхнего диапазона хост считает локальными и безуспешно шлёт ARP-запросы вместо обращения к маршрутизатору (если на шлюзе не включён Proxy ARP).',
    ],
    practicalRule: 'Всегда проверяйте совпадение маски на хосте и на интерфейсе шлюза: одиночная ошибка в длине префикса ломает только часть диапазона и маскируется под «плавающий» сбой.',
    marginNotes: [
      {
        label: 'ARP и L2-домен',
        text: 'Широковещательные ARP-запросы не пересекают маршрутизатор — именно маска определяет, когда они вообще имеют смысл.',
      },
      {
        label: 'Проверка в Linux',
        text: 'Команда ip route get <dst> мгновенно показывает, сочло ли ядро адрес локальным или отправило его через шлюз.',
      },
    ],
  },
  {
    id: 'demo-net05-l2',
    revision: 1,
    contentKey: 'demo-net05-cidr-subnetting',
    sectionCode: '§ 5.2',
    title: 'Маски CIDR и расчёт подсетей без таблицы',
    shortTitle: 'CIDR и подсети',
    readingTime: '9 мин',
    lead: 'Как за десять секунд определить адрес сети, широковещательный адрес и число рабочих хостов для любого префикса от /16 до /30.',
    pullQuote: 'Каждый дополнительный бит маски делит адресный блок ровно пополам — это вся арифметика VLSM.',
    plainParagraphs: [
      'Запись CIDR (например, /26) показывает, сколько старших битов из 32 отведено под номер сети. Оставшиеся 32 − N битов принадлежат хостам. Для /26 остаётся 6 хостовых битов: размер блока равен 2⁶ = 64 адреса.',
      'Первый адрес блока всегда обозначает саму сеть, последний — широковещательный адрес (broadcast). Поэтому рабочих адресов для устройств в IPv4 на два меньше размера блока: 64 − 2 = 62.',
    ],
    engineeringParagraphs: [
      'Для быстрого устного расчёта в последнем октете (префиксы /24–/30) найдите «шаг подсети» = 256 − последний октет маски. Для /26 маска заканчивается на 192, шаг равен 64, а границы подсетей всегда кратны шагу: .0, .64, .128, .192.',
      'Исключение — транзитные каналы точка-точка по RFC 3021 (/31): в них отсутствуют сетевой и широковещательный адреса, что экономит 50% адресного пространства на магистральных линках между маршрутизаторами.',
    ],
    practicalRule: 'Не заучивайте десятки таблиц наизусть: запомните степени двойки от 2¹ до 2⁸ и считайте шаг блока от границы ближайшего октета.',
    marginNotes: [
      {
        label: 'Интерактивный разбор',
        text: 'Изменяйте префикс в схеме ниже: обратите внимание, как граница битов смещается в 32-битной записи.',
      },
      {
        label: 'RFC 3021 (/31)',
        text: 'На стыках маршрутизаторов /31 даёт 2 полезных адреса без потерь на network/broadcast.',
      },
    ],
    showSubnetWorkbench: true,
  },
  {
    id: 'demo-net05-l3',
    revision: 1,
    contentKey: 'demo-net05-address-spaces',
    sectionCode: '§ 5.3',
    title: 'Частные, служебные и транзитные диапазоны',
    shortTitle: 'Спецдиапазоны',
    readingTime: '6 мин',
    lead: 'Разграничение RFC 1918, APIPA 169.254.0.0/16, CGNAT 100.64.0.0/10 и петлевых адресов при проектировании корпоративной и облачной сети.',
    pullQuote: 'Грамотный адресный план предотвращает конфликты перекрытия задолго до первого VPN-туннеля в филиал или облако.',
    plainParagraphs: [
      'Частные диапазоны RFC 1918 (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16) не маршрутизируются в публичном интернете. Их главная проблема на практике — пересечение при слиянии филиалов, подключении подрядчиков или связывании локального ЦОД с облачным VPC.',
      'Диапазон 169.254.0.0/16 (APIPA / Link-Local) назначается операционной системой автоматически, если DHCP-сервер не ответил. Увидеть такой адрес на рабочей станции — мгновенный диагностический признак проблемы на уровне DHCP или VLAN.',
    ],
    engineeringParagraphs: [
      'Провайдерский NAT (CGNAT, RFC 6598) использует выделенный блок 100.64.0.0/10, чтобы не конфликтовать с домашними роутерами 192.168.0.0/16 и корпоративными сетями 10.0.0.0/8. Этот же диапазон часто применяют для оверлейных сетей WireGuard/Tailscale и системных пулов.',
      'При проектировании адресного плана оставляйте запас для суммаризации (route aggregation): последовательные блоки /24 из единого /20 позволяют анонсировать филиал одной строкой в OSPF и BGP.',
    ],
    practicalRule: 'Никогда не разворачивайте новую площадку в 192.168.0.0/24 или 192.168.1.0/24 — эти подсети гарантированно совпадут с домашними маршрутизаторами удалённых сотрудников при подключении по VPN.',
    marginNotes: [
      {
        label: 'APIPA · 169.254.x.x',
        text: 'Сигнал о сбое DHCP: проверьте access VLAN, DHCP Snooping и ip helper-address на шлюзе.',
      },
      {
        label: 'Bogon-фильтрация',
        text: 'Служебные и немаршрутизируемые префиксы должны отсекаться на границе периметра.',
      },
    ],
  },
  {
    id: 'demo-net05-l4',
    revision: 1,
    contentKey: 'demo-net05-ipv6-slaac',
    sectionCode: '§ 5.4',
    title: 'IPv6, сокращение записи и автонастройка SLAAC',
    shortTitle: 'IPv6 и SLAAC',
    readingTime: '7 мин',
    lead: 'Как устроен 128-битный адрес IPv6, зачем интерфейсу одновременно несколько адресов и почему в IPv6 исчез широковещательный трафик.',
    pullQuote: 'В IPv6 интерфейс не «получает один адрес» — он одновременно живёт с link-local fe80:: и глобальным префиксом /64.',
    plainParagraphs: [
      'Адрес IPv6 состоит из 128 бит, записанных как восемь 16-битных групп в шестнадцатеричной системе. Для удобства ведущие нули в каждой группе опускаются, а одну (самую длинную) серию нулевых групп можно заменить на двойное двоеточие ::.',
      'Стандартный размер пользовательской подсети в IPv6 — /64. При автонастройке SLAAC хост слушает сообщения Router Advertisement (RA) от маршрутизатора, берёт сетевой префикс /64 и формирует собственный 64-битный идентификатор интерфейса.',
    ],
    engineeringParagraphs: [
      'Вместо ARP протокол IPv6 использует Neighbor Discovery Protocol (NDP) поверх ICMPv6 и мультикаст-группы Solicited-Node (ff02::1:ff00:0/104). Отсутствие broadcast заметно снижает фоновый шум в крупных Wi-Fi и кампусных сегментах.',
      'С точки зрения безопасности L2 механизм SLAAC требует защиты RA Guard на портах доступа коммутатора: иначе злоумышленник в локальной сети сможет рассылать поддельные Router Advertisement и перехватывать трафик.',
    ],
    practicalRule: 'Не блокируйте ICMPv6 «целиком» на межсетевом экране: без него перестанут работать NDP, SLAAC и определение максимального размера пакета (PMTUD).',
    marginNotes: [
      {
        label: 'Link-Local · fe80::/10',
        text: 'Присутствует на каждом IPv6-интерфейсе и служит адресом следующего хопа в таблицах маршрутизации.',
      },
      {
        label: 'Сквозная безопасность',
        text: 'На коммутаторах доступа для IPv6 обязательно включают RA Guard и DHCPv6 Guard.',
      },
    ],
  },
];

export const DEMO_PRACTICE_OBJECTIVES: readonly DemoPracticeObjective[] = [
  {
    id: 'obj-subnet-split',
    code: 'ЗАДАЧА 01',
    title: 'Выделение подсети /26 для офисного сегмента',
    prompt: 'Подберите длину префикса для сети 192.168.40.0, чтобы разместить 50 рабочих станций с минимальным расходом адресов, и укажите широковещательный адрес первой подсети.',
  },
  {
    id: 'obj-gateway-mismatch',
    code: 'ЗАДАЧА 02',
    title: 'Диагностика неверной маски на хосте',
    prompt: 'Изучите диагностический вывод Linux-узла 10.12.4.18/24, который не может связаться со шлюзом 10.12.5.1, и определите точную инженерную причину отказа.',
  },
  {
    id: 'obj-route-lpm',
    code: 'ЗАДАЧА 03',
    title: 'Выбор маршрута по Longest Prefix Match',
    prompt: 'Определите, какую запись из таблицы маршрутизации выберет маршрутизатор для пакета с адресом назначения 10.20.4.77.',
  },
];

export const DEMO_ASSESSMENT_QUESTIONS: readonly DemoAssessmentQuestion[] = [
  {
    id: 'demo-q1',
    sectionId: 'demo-net05-l2',
    prompt: 'Сколько полезных IPv4-адресов для хостов содержит стандартная подсеть с префиксом /26?',
    options: ['62 рабочих адреса', '64 рабочих адреса', '30 рабочих адресов', '126 рабочих адресов'],
    correctIndex: 0,
    explanation: 'Префикс /26 оставляет 6 хостовых битов: 2⁶ = 64 адреса в блоке, минус адрес сети и broadcast = 62 рабочих адреса.',
  },
  {
    id: 'demo-q2',
    sectionId: 'demo-net05-l1',
    prompt: 'Хост 10.40.12.19/24 отправляет пакет на 10.40.13.5. Чей MAC-адрес он поместит в заголовок Ethernet-кадра?',
    options: [
      'MAC-адрес конечного узла 10.40.13.5, узнанный через ARP',
      'MAC-адрес своего шлюза по умолчанию',
      'Широковещательный адрес ff:ff:ff:ff:ff:ff',
      'Собственный MAC-адрес интерфейса',
    ],
    correctIndex: 1,
    explanation: 'При маске /24 адреса 10.40.12.19 и 10.40.13.5 лежат в разных подсетях, поэтому кадр направляется на MAC-адрес шлюза по умолчанию.',
  },
  {
    id: 'demo-q3',
    sectionId: 'demo-net05-l3',
    prompt: 'На рабочей станции в корпоративном VLAN появился адрес 169.254.84.12/16. Что это означает в первую очередь?',
    options: [
      'Станция получила адрес из пула провайдерского CGNAT',
      'Узел не получил ответ от DHCP-сервера и назначил Link-Local адрес (APIPA)',
      'Маршрутизатор переключил порт в резервный VLAN управления',
      'Активирован туннель NAT64 поверх IPv6',
    ],
    correctIndex: 1,
    explanation: '169.254.0.0/16 — служебный диапазон APIPA (RFC 3927), назначаемый при отсутствии ответа от DHCP.',
  },
  {
    id: 'demo-q4',
    sectionId: 'demo-net05-l2',
    prompt: 'Какой диапазон адресов соответствует подсети 172.16.8.128/25?',
    options: [
      '172.16.8.128 – 172.16.8.255 (broadcast .255)',
      '172.16.8.128 – 172.16.8.191 (broadcast .191)',
      '172.16.8.0 – 172.16.8.127 (broadcast .127)',
      '172.16.8.128 – 172.16.9.127 (broadcast 9.127)',
    ],
    correctIndex: 0,
    explanation: 'Шаг блока для /25 равен 128 адресам: от .128 до .255 включительно (хосты .129–.254).',
  },
  {
    id: 'demo-q5',
    sectionId: 'demo-net05-l4',
    prompt: 'Почему полная блокировка ICMPv6 на корпоративном межсетевом экране нарушает работу IPv6-сети?',
    options: [
      'ICMPv6 переносит таблицы маршрутизации OSPF и BGP',
      'На ICMPv6 работают поиск соседей (NDP), SLAAC и определение MTU пути (PMTUD)',
      'Без ICMPv6 невозможно сокращать нули в записи адресов',
      'ICMPv6 шифрует служебный трафик DHCPv6',
    ],
    correctIndex: 1,
    explanation: 'В IPv6 протокол ICMPv6 является обязательной частью базового функционирования (NDP, Router Advertisement / SLAAC, PMTUD).',
  },
];

export const DEMO_PRACTICE: Practice = {
  id: 'demo-practice-net05',
  revision: 1,
  runner: 'simulator',
  scenarioKey: 'net05-subnet-and-lpm-lab',
  objectives: DEMO_PRACTICE_OBJECTIVES.map((o) => o.id),
};

export const DEMO_ASSESSMENT: Assessment = {
  id: 'demo-assessment-net05',
  revision: 1,
  bankKey: 'demo-bank-net05',
  questionIds: DEMO_ASSESSMENT_QUESTIONS.map((q) => q.id),
  passingCorrect: 4,
};

export const DEMO_MODULE: CourseModule = {
  id: 'demo-module-net05-core',
  revision: 1,
  title: 'IP-адресация: образец модульного подключения',
  prerequisiteModuleIds: [],
  lessons: DEMO_LESSONS.map((l) => ({
    id: l.id,
    revision: l.revision,
    contentKey: l.contentKey,
  })),
  practice: { id: DEMO_PRACTICE.id, revision: DEMO_PRACTICE.revision },
  assessment: { id: DEMO_ASSESSMENT.id, revision: DEMO_ASSESSMENT.revision },
};

export const DEMO_COURSE: Course = {
  id: 'demo-course-net05',
  revision: 1,
  directionId: 'ip-addressing',
  title: 'IP-адресация (демонстрационный образец формата)',
  modules: [DEMO_MODULE],
};

export const DEMO_CATALOG: Catalog = {
  schemaVersion: CONTRACT_SCHEMA_VERSION,
  courses: [DEMO_COURSE],
  practices: [DEMO_PRACTICE],
  assessments: [DEMO_ASSESSMENT],
};

// Self-validate demonstration catalog against real Stage 1 contract rules.
validateCatalog(DEMO_CATALOG, new Set(['ip-addressing']));

export interface DemoSessionEvidence {
  readonly readLessonIds: readonly string[];
  readonly completedObjectiveIds: readonly string[];
  readonly assessmentAnswers: Readonly<Record<string, number>>;
  readonly assessmentSubmitted: boolean;
  readonly isSimulatedPreset: boolean;
}

export const CLEAN_DEMO_SESSION: DemoSessionEvidence = {
  readLessonIds: [],
  completedObjectiveIds: [],
  assessmentAnswers: {},
  assessmentSubmitted: false,
  isSimulatedPreset: false,
};

export const PRESET_DEMO_SESSION: DemoSessionEvidence = {
  readLessonIds: ['demo-net05-l1', 'demo-net05-l2'],
  completedObjectiveIds: ['obj-subnet-split'],
  assessmentAnswers: {},
  assessmentSubmitted: false,
  isSimulatedPreset: true,
};

export type HonestMasteryStage = 'Не начато' | 'Изучено' | 'Практика' | 'Подтверждено';

/** The existing demo bank's v1 display order is also legacy answer order.
 * A future changed bank gets a new assessment revision and the versioned store, not this adapter.
 */
export const DEMO_ENGINE = createModuleEngine(DEMO_CATALOG, DEMO_COURSE, DEMO_MODULE, {
  kind: 'demo',
  bank: {
    key: DEMO_ASSESSMENT.bankKey,
    items: DEMO_ASSESSMENT_QUESTIONS.map(question => {
      const optionIds = question.options.map((_option, index) => `choice-${index + 1}`);
      return { id: question.id, optionIds, correctOptionId: optionIds[question.correctIndex] };
    }),
  },
});

export function demoOptionId(id: string, optionIndex: number): string | undefined {
  return Number.isSafeInteger(optionIndex) && optionIndex >= 0
    ? DEMO_ENGINE.questions.get(id)?.optionIds[optionIndex] : undefined;
}

export function toDemoEngineSession(value: DemoSessionEvidence): ModuleSession {
  const assessmentAnswers: Record<string, string> = {};
  for (const [question, index] of Object.entries(value.assessmentAnswers)) {
    const option = demoOptionId(question, index);
    if (option) assessmentAnswers[question] = option;
  }
  return DEMO_ENGINE.normalize({ ...value, assessmentAnswers });
}

export function fromDemoEngineSession(value: ModuleSession): DemoSessionEvidence {
  const assessmentAnswers: Record<string, number> = {};
  for (const [id, option] of Object.entries(value.assessmentAnswers)) {
    const index = DEMO_ENGINE.questions.get(id)?.optionIds.indexOf(option) ?? -1;
    if (index > -1) assessmentAnswers[id] = index;
  }
  return { ...value, assessmentAnswers };
}

// Preserve the published build's exact storage shape. This is the only storage
// source for the unchanged demo, so reads/writes work in either deployment,
// and a failed write has no partial migration to recover.
export const DEMO_SESSION_STORAGE_KEY = 'netops-academy-demo-session-v2';
const demoLegacyVersion =
  'demo/demo-course-net05.1/demo-module-net05-core.1/l.demo-net05-l1.1/l.demo-net05-l2.1/l.demo-net05-l3.1/l.demo-net05-l4.1/p.demo-practice-net05.1/a.demo-assessment-net05.1';

export function createDemoSessionStore(storage: StoragePort) {
  const codec: ModuleStorageCodec = {
    versionKey: demoLegacyVersion,
    key: DEMO_SESSION_STORAGE_KEY,
    decode(raw) {
      const value: unknown = JSON.parse(raw);
      if (!objectRecord(value) || !onlyStrings(value.readLessonIds) || !onlyStrings(value.completedObjectiveIds) ||
        !objectRecord(value.assessmentAnswers) || !Object.values(value.assessmentAnswers).every(Number.isSafeInteger) ||
        typeof value.assessmentSubmitted !== 'boolean' || typeof value.isSimulatedPreset !== 'boolean') {
        throw new Error('Unrecognized legacy demo progress; keeping the raw record unchanged');
      }
      return toDemoEngineSession({
        readLessonIds: value.readLessonIds,
        completedObjectiveIds: value.completedObjectiveIds,
        assessmentAnswers: value.assessmentAnswers as Record<string, number>,
        assessmentSubmitted: value.assessmentSubmitted,
        isSimulatedPreset: value.isSimulatedPreset,
      });
    },
    encode: state => JSON.stringify(fromDemoEngineSession(state)),
  };
  return createModuleSessionStore(storage, DEMO_ENGINE, { codec });
}

export function buildDemoModuleProgress(session: DemoSessionEvidence): ModuleProgress {
  return DEMO_ENGINE.evaluate(toDemoEngineSession(session)).progress;
}

export function evaluateDemoMastery(session: DemoSessionEvidence): {
  contractStatus: ReturnType<typeof DEMO_ENGINE.evaluate>['contractStatus'];
  honestStage: HonestMasteryStage;
  correctCount: number;
  assessmentPassed: boolean;
} {
  const normalized = toDemoEngineSession(session);
  const { contractStatus, correctCount, assessmentPassed } = DEMO_ENGINE.evaluate(normalized);
  let honestStage: HonestMasteryStage = 'Не начато';
  if (contractStatus === 'completed') honestStage = 'Подтверждено';
  else if (normalized.completedObjectiveIds.length > 0 || normalized.assessmentSubmitted) honestStage = 'Практика';
  else if (normalized.readLessonIds.length > 0) honestStage = 'Изучено';
  return { contractStatus, honestStage, correctCount, assessmentPassed };
}
