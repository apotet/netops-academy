// Direction, role, dependency and lens metadata only. Source: approved NetOps mirror commit ab939930ca76ef41b42b07326cb76a8ac662ec10.
export type AcademyTierId = 'foundation' | 'core' | 'routing_services' | 'advanced' | 'crosscutting';

export type CareerCategoryId = 'core' | 'growth' | 'specialization' | 'adjacent';

export interface AcademyTierMeta {
  id: Exclude<AcademyTierId, 'crosscutting'>;
  number: string;
  title: string;
  shortTitle: string;
  securityFocus: string;
  diagnosticsFocus: string;
}

export const ACADEMY_TIERS: AcademyTierMeta[] = [
  {
    id: 'foundation',
    number: '01',
    title: 'Фундамент и ОС',
    shortTitle: 'Фундамент',
    securityFocus: 'Физический доступ, SSH вместо Telnet, права и nftables в Linux',
    diagnosticsFocus: 'Кабель-тестер, оптический бюджет, ip/ss/ping, проверка линка',
  },
  {
    id: 'core',
    number: '02',
    title: 'Ядро протоколов',
    shortTitle: 'Ядро L2–L4',
    securityFocus: 'Port Security, DHCP Snooping, DAI, защита STP и VLAN-сегментация',
    diagnosticsFocus: 'Таблицы MAC/ARP, Wireshark, tcpdump, анализ TCP-ретрансмиссий',
  },
  {
    id: 'routing_services',
    number: '03',
    title: 'Маршруты и сервисы',
    shortTitle: 'Маршруты и сервисы',
    securityFocus: 'ACL, Stateful Firewall, IPSec/WireGuard, RPKI, WPA3-Enterprise / 802.1X',
    diagnosticsFocus: 'traceroute/mtr, таблицы OSPF/BGP, dig/DNS, качество голоса и радиоэфир',
  },
  {
    id: 'advanced',
    number: '04',
    title: 'Масштаб и среды',
    shortTitle: 'Масштаб и среды',
    securityFocus: 'Zero Trust, облачные Security Groups, аудит IaC, IDMZ (IEC 62443)',
    diagnosticsFocus: 'Streaming Telemetry (gNMI), NetFlow, Prometheus, RCA и SLO',
  },
];

export interface AcademyNode {
  id: string;
  code: string;
  tier: AcademyTierId;
  tierLabel: string;
  title: string;
  shortTitle: string;
  summary: string;
  whyItMatters: string;
  difficulty: 'Базовый' | 'Углублённый' | 'Прикладной' | 'Архитектурный';



  prerequisites: string[];
  outcomes: string[];

  /** Per-node security practice shown when Security Companion Lens is active */
  securityNote: string;
  /** Per-node diagnostic practice shown when Diagnostics Companion Lens is active */
  diagnosticsNote: string;
  /** Optional cross-cutting stage annotations for SEC-X & OPS-X */
  crosscuttingStages?: string[];
  /** Coordinates in the clean 940x480 Core Map viewBox (zero clipping, generous spacing) */
  corePos: { x: number; y: number };
  /** Coordinates in the 1360x560 Full Panorama viewBox */
  panoramaPos: { x: number; y: number };

  isNewDomain?: boolean;
}

export interface CareerRolePath {
  id: string;
  code: string;
  category: CareerCategoryId;
  categoryLabel: string;
  title: string;
  shortTitle: string;
  tagline: string;
  description: string;
  /** Explicit explanation of what networking covers vs what must be mastered outside NetOps */
  qualificationBoundaryNote: string;
  /** Nodes strictly critical for this role */
  criticalNodeIds: string[];
  /** Supporting / optional bonus nodes */
  supportingNodeIds: string[];
  /** Competencies required OUTSIDE networking to actually qualify for this profession */
  nonNetworkCoreSkills: string[];
  /** Y-coordinate in the Panorama right column (x = 995) */
  panoramaY: number;
  accentHexLight: string;
  accentHexDark: string;
}

export const CAREER_CATEGORIES: Array<{
  id: CareerCategoryId;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'core',
    title: 'Базовая профессия',
    subtitle: 'Базовая сетевая роль; карта показывает направления, а не подтверждает квалификацию',
  },
  {
    id: 'growth',
    title: 'Карьерный рост',
    subtitle: 'Углубление без смены профессии: архитектура крупных сетей и NetDevOps',
  },
  {
    id: 'specialization',
    title: 'Узкие специализации',
    subtitle: 'Отраслевые и защитные ветки на прочном сетевом фундаменте',
  },
  {
    id: 'adjacent',
    title: 'Смежные IT-профессии',
    subtitle: 'Сетевые знания дают опору; профильные навыки осваиваются отдельно',
  },
];

export const ACADEMY_NODES: AcademyNode[] = [
  /* ---------------------- TIER 1: FOUNDATION ---------------------- */
  {
    id: 'net-basics',
    code: 'NET-01',
    tier: 'foundation',
    tierLabel: 'Фундамент и ОС',
    title: 'Основы компьютерных сетей',
    shortTitle: 'Основы сетей',
    summary: 'Узлы, среды передачи, локальные и распределённые сети, базовая логика обмена данными.',
    whyItMatters: 'Формирует точную ментальную модель сети: без неё любая настройка коммутатора или VPC превращается в угадывание.',
    difficulty: 'Базовый',



    prerequisites: [],
    outcomes: [
      'Отличать локальный L2-обмен от маршрутизируемого трафика',
      'Определять роли коммутатора, маршрутизатора и шлюза по умолчанию',
      'Читать логическую схему корпоративной сети',
    ],

    securityNote: 'Границы доверенных и недоверенных сегментов',
    diagnosticsNote: 'Базовая проверка связности: линк → IP → шлюз',
    corePos: { x: 112, y: 112 },
    panoramaPos: { x: 105, y: 120 },
  },
  {
    id: 'cables-optics-poe',
    code: 'NET-02',
    tier: 'foundation',
    tierLabel: 'Фундамент и ОС',
    title: 'Кабели, оптика и PoE',
    shortTitle: 'Кабели, оптика, PoE',
    summary: 'Витая пара, одномод и многомод, оптический бюджет, SFP/QSFP и питание устройств по PoE.',
    whyItMatters: 'Около трети инцидентов на уровне доступа начинаются на физике: тип волокна, грязный коннектор или дефицит бюджета PoE.',
    difficulty: 'Базовый',



    prerequisites: ['net-basics'],
    outcomes: [
      'Подбирать оптический трансивер и патч-корд под дистанцию',
      'Рассчитывать бюджет мощности PoE (802.3af/at/bt)',
      'Диагностировать затухание, CRC-ошибки и деградацию линка',
    ],

    securityNote: 'Контроль физических портов и неиспользуемых розеток',
    diagnosticsNote: 'DOM/DDM уровни оптики, CRC-ошибки, рефлектометрия',
    corePos: { x: 112, y: 242 },
    panoramaPos: { x: 105, y: 270 },
  },
  {
    id: 'linux-net',
    code: 'SYS-01',
    tier: 'foundation',
    tierLabel: 'Фундамент и ОС',
    title: 'Linux для сетевого инженера',
    shortTitle: 'Linux для сетей',
    summary: 'Сетевой стек ядра Linux, iproute2, network namespaces, systemd-networkd, nftables, ss и tcpdump.',
    whyItMatters: 'Современные сетевые ОС, контейнеры, облачные шлюзы и серверы автоматизации работают на Linux — это главный мост к смежным IT-ролям.',
    difficulty: 'Базовый',



    prerequisites: ['net-basics'],
    outcomes: [
      'Настраивать интерфейсы, VLAN и маршруты через iproute2',
      'Анализировать сокеты и пакеты через ss, tcpdump и conntrack',
      'Понимать network namespaces, veth-пары и Linux bridge',
    ],

    securityNote: 'SSH-ключи, nftables, изоляция namespaces',
    diagnosticsNote: 'ip route get, ss -tulnp, tcpdump, conntrack',
    corePos: { x: 112, y: 372 },
    panoramaPos: { x: 105, y: 420 },
    isNewDomain: true,
  },

  /* ---------------------- TIER 2: CORE PROTOCOLS ---------------------- */
  {
    id: 'osi-tcpip',
    code: 'NET-03',
    tier: 'core',
    tierLabel: 'Ядро протоколов',
    title: 'Модели OSI и TCP/IP',
    shortTitle: 'OSI и TCP/IP',
    summary: 'Инкапсуляция, структура заголовков L2–L4, границы ответственности уровней и сквозной путь пакета.',
    whyItMatters: 'Позволяет системно сужать поиск неисправности по уровням вместо хаотичной перезагрузки оборудования.',
    difficulty: 'Базовый',



    prerequisites: ['net-basics'],
    outcomes: [
      'Прослеживать смену MAC и неизменность IP по пути пакета',
      'Сопоставлять протоколы и симптомы сбоев с уровнями стека',
      'Читать дампы заголовков Ethernet, IP и TCP/UDP',
    ],

    securityNote: 'Понимание поверхности атак на каждом уровне стека',
    diagnosticsNote: 'Послойная изоляция сбоев от L1 до L7',
    corePos: { x: 344, y: 82 },
    panoramaPos: { x: 325, y: 90 },
  },
  {
    id: 'switching',
    code: 'NET-04',
    tier: 'core',
    tierLabel: 'Ядро протоколов',
    title: 'Коммутация',
    shortTitle: 'Коммутация',
    summary: 'Таблица MAC, VLAN и 802.1Q trunk, защита от петель STP/RSTP, LACP и сегментация L2.',
    whyItMatters: 'Ошибки в VLAN или STP способны мгновенно остановить весь кампус или цех из-за широковещательного шторма.',
    difficulty: 'Углублённый',



    prerequisites: ['osi-tcpip', 'cables-optics-poe'],
    outcomes: [
      'Проектировать access- и trunk-порты без утечек native VLAN',
      'Определять корневой мост и заблокированные порты RSTP',
      'Настраивать LACP и диагностировать MAC-flapping',
    ],

    securityNote: 'Port Security, BPDU Guard, DHCP Snooping, DAI',
    diagnosticsNote: 'show mac address-table, STP-топология, шторм L2',
    corePos: { x: 344, y: 188 },
    panoramaPos: { x: 325, y: 210 },
  },
  {
    id: 'ip-addressing',
    code: 'NET-05',
    tier: 'core',
    tierLabel: 'Ядро протоколов',
    title: 'IP-адресация',
    shortTitle: 'IP-адресация',
    summary: 'Маски CIDR, частные диапазоны RFC 1918, расчёт подсетей и хостов, IPv6 и автонастройка SLAAC.',
    whyItMatters: 'Базовый язык всех сетевых и облачных технологий: от офисных VLAN до планирования CIDR-блоков в облаках и Kubernetes.',
    difficulty: 'Углублённый',



    prerequisites: ['osi-tcpip'],
    outcomes: [
      'Мгновенно находить сеть, broadcast и число хостов для /24–/30',
      'Отличать частные, служебные (APIPA, CGNAT) и публичные адреса',
      'Проектировать адресный план и понимать IPv6 SLAAC',
    ],

    securityNote: 'RA Guard в IPv6, фильтрация bogon-префиксов',
    diagnosticsNote: 'Поиск перекрытия масок, неверный шлюз, 169.254.x.x',
    corePos: { x: 344, y: 294 },
    panoramaPos: { x: 325, y: 330 },

  },
  {
    id: 'transport-protocols',
    code: 'NET-06',
    tier: 'core',
    tierLabel: 'Ядро протоколов',
    title: 'Транспортные протоколы',
    shortTitle: 'TCP, UDP и QUIC',
    summary: 'Рукопожатие TCP, окно перегрузки, ретрансмиссии, MTU/MSS, порты, UDP и QUIC.',
    whyItMatters: 'Объясняет, почему «пинг проходит, но сервис зависает» — незаменимо для сетевых инженеров, SRE и DevOps.',
    difficulty: 'Углублённый',



    prerequisites: ['osi-tcpip', 'ip-addressing'],
    outcomes: [
      'Находить причины TCP-ретрансмиссий, zero window и PMTUD blackhole',
      'Различать поведение TCP, UDP и QUIC под нагрузкой',
      'Читать флаги SYN/ACK/FIN/RST и состояния соединений',
    ],

    securityNote: 'SYN-flood защита, stateful-инспекция, TLS поверх TCP',
    diagnosticsNote: 'Wireshark TCP stream, потери, MSS clamping',
    corePos: { x: 344, y: 400 },
    panoramaPos: { x: 325, y: 450 },
  },

  /* ---------------- TIER 3: ROUTING, SERVICES & MEDIA ---------------- */
  {
    id: 'routing',
    code: 'NET-07',
    tier: 'routing_services',
    tierLabel: 'Маршруты и сервисы',
    title: 'Маршрутизация',
    shortTitle: 'Маршрутизация',
    summary: 'Longest Prefix Match, статические маршруты, OSPF, отказоустойчивость шлюза VRRP/HSRP и NAT/PAT.',
    whyItMatters: 'Связывает изолированные сегменты в единую предсказуемую инфраструктуру предприятия.',
    difficulty: 'Углублённый',



    prerequisites: ['ip-addressing', 'switching'],
    outcomes: [
      'Читать таблицу маршрутизации с учётом метрик и AD',
      'Строить области OSPF и резервирование шлюза VRRP',
      'Устранять асимметричную маршрутизацию и ошибки NAT',
    ],

    securityNote: 'Аутентификация OSPF, uRPF, зональные ACL',
    diagnosticsNote: 'show ip route, traceroute, петли маршрутизации',
    corePos: { x: 584, y: 66 },
    panoramaPos: { x: 550, y: 74 },
  },
  {
    id: 'bgp-wan',
    code: 'NET-08',
    tier: 'routing_services',
    tierLabel: 'Маршруты и сервисы',
    title: 'BGP, WAN и VPN',
    shortTitle: 'BGP, WAN и VPN',
    summary: 'Автономные системы, атрибуты BGP, резервирование провайдеров, IPSec/WireGuard-туннели и SD-WAN.',
    whyItMatters: 'Связующее звено между локальной корпоративной сетью, филиалами, облаками и внешними операторами.',
    difficulty: 'Архитектурный',



    prerequisites: ['routing'],
    outcomes: [
      'Управлять трафиком между двумя провайдерами через BGP-атрибуты',
      'Настраивать IPSec/WireGuard-туннели и фильтрацию префиксов (RPKI)',
      'Выбирать между MPLS, IPSec и SD-WAN для филиалов',
    ],

    securityNote: 'RPKI, prefix-lists, шифрование IPSec / WireGuard',
    diagnosticsNote: 'BGP session states, looking glass, MTU в туннелях',
    corePos: { x: 584, y: 156 },
    panoramaPos: { x: 550, y: 174 },
    isNewDomain: true,
  },
  {
    id: 'network-services',
    code: 'NET-09',
    tier: 'routing_services',
    tierLabel: 'Маршруты и сервисы',
    title: 'Сетевые сервисы',
    shortTitle: 'DNS, DHCP, NTP',
    summary: 'Иерархия DNS, DHCP и Relay, синхронизация NTP, L4/L7-балансировка и HTTP/TLS.',
    whyItMatters: 'Подавляющая часть обращений «не открывается сайт» упирается в сбой DNS, пул DHCP или рассинхрон времени.',
    difficulty: 'Углублённый',



    prerequisites: ['ip-addressing', 'transport-protocols'],
    outcomes: [
      'Диагностировать цепочку DNS и выдачу адресов через DHCP Relay',
      'Настраивать отказоустойчивый NTP и проверять TLS-сертификаты',
      'Понимать принципы L4/L7-балансировки нагрузки',
    ],

    securityNote: 'DNSSEC, mTLS, защита DHCP и NTP amplification',
    diagnosticsNote: 'dig +trace, проверка TLS-цепочек, логи DHCP',
    corePos: { x: 584, y: 246 },
    panoramaPos: { x: 550, y: 274 },
  },
  {
    id: 'wireless',
    code: 'NET-10',
    tier: 'routing_services',
    tierLabel: 'Маршруты и сервисы',
    title: 'Беспроводные сети',
    shortTitle: 'Беспроводные сети',
    summary: 'Радиопланирование Wi-Fi 6/7, каналы 2,4/5/6 ГГц, контроллеры, роуминг 802.11r/k/v и WPA3-Enterprise.',
    whyItMatters: 'В офисах и на складах Wi-Fi стал основной сетью доступа — без радиоплана и 802.1X сеть деградирует под нагрузкой.',
    difficulty: 'Прикладной',



    prerequisites: ['cables-optics-poe', 'switching', 'network-services'],
    outcomes: [
      'Составлять частотный план без пересечения каналов',
      'Настраивать бесшовный роуминг и авторизацию через RADIUS/802.1X',
      'Выявлять проблемы SNR, перегрузки эфира и роуминга',
    ],

    securityNote: 'WPA3-Enterprise, 802.1X/RADIUS, rogue AP detection',
    diagnosticsNote: 'RSSI/SNR, утилизация эфира, анализ роуминга',
    corePos: { x: 584, y: 336 },
    panoramaPos: { x: 550, y: 374 },
  },
  {
    id: 'ip-telephony',
    code: 'NET-11',
    tier: 'routing_services',
    tierLabel: 'Маршруты и сервисы',
    title: 'IP-телефония и QoS',
    shortTitle: 'IP-телефония и QoS',
    summary: 'Сигнализация SIP, медиапотоки RTP/SRTP, кодеки, прохождение NAT, Voice VLAN и приоритизация QoS (DSCP).',
    whyItMatters: 'Голос мгновенно выявляет джиттер и потери пакетов; навыки QoS и SIP критичны для корпоративных сетей.',
    difficulty: 'Прикладной',



    prerequisites: ['switching', 'transport-protocols', 'network-services'],
    outcomes: [
      'Читать SIP-диалоги и устранять одностороннюю слышимость',
      'Выделять Voice VLAN и настраивать приоритет DSCP EF (QoS)',
      'Решать конфликты SIP ALG и прохождения RTP через NAT',
    ],

    securityNote: 'SIPS/SRTP, защита от SIP-фрода и изоляция Voice VLAN',
    diagnosticsNote: 'Джиттер, потери RTP, Wireshark VoIP Calls',
    corePos: { x: 584, y: 424 },
    panoramaPos: { x: 550, y: 474 },
    isNewDomain: true,
  },

  /* ---------- TIER 4: DESIGN, CLOUD, AUTOMATION & OT ---------- */
  {
    id: 'network-design',
    code: 'ARC-01',
    tier: 'advanced',
    tierLabel: 'Масштаб и среды',
    title: 'Проектирование сетей',
    shortTitle: 'Проектирование сетей',
    summary: 'Топологии Spine-Leaf и 3-tier, домены отказов, расчёт пропускной способности, HLD/LLD-документация.',
    whyItMatters: 'Переводит инженера от настройки отдельных устройств к созданию масштабируемых отказоустойчивых архитектур.',
    difficulty: 'Архитектурный',



    prerequisites: ['switching', 'routing', 'bgp-wan'],
    outcomes: [
      'Проектировать кампусные сети и фабрики ЦОД (Spine-Leaf)',
      'Закладывать резервирование N+1 и оценивать домены отказа',
      'Готовить инженерные HLD/LLD-спецификации и план миграции',
    ],

    securityNote: 'Зонирование безопасности, DMZ, отказоустойчивые NGFW',
    diagnosticsNote: 'Тестирование отказоустойчивости и планов переключения',
    corePos: { x: 822, y: 92 },
    panoramaPos: { x: 785, y: 105 },
    isNewDomain: true,
  },
  {
    id: 'cloud-virtual-net',
    code: 'CLD-01',
    tier: 'advanced',
    tierLabel: 'Масштаб и среды',
    title: 'Виртуальные и облачные сети',
    shortTitle: 'Облачные сети',
    summary: 'VPC, подсети и таблицы маршрутов в облаке, VXLAN/EVPN, гибридные шлюзы, CNI в Kubernetes и Ingress.',
    whyItMatters: 'Соединяет классическую сетевую инженерию с облаками и Kubernetes — главный мост к Cloud, DevOps и SRE.',
    difficulty: 'Архитектурный',



    prerequisites: ['linux-net', 'routing', 'network-services'],
    outcomes: [
      'Проектировать мульти-VPC топологии, пиринг и гибридный доступ в ЦОД',
      'Понимать оверлеи VXLAN/EVPN и сетевую модель Kubernetes CNI',
      'Управлять Security Groups, NACL и облачными балансировщиками',
    ],

    securityNote: 'Security Groups, NACL, PrivateLink, Zero Trust',
    diagnosticsNote: 'VPC Flow Logs, трассировка путей в облаке и CNI',
    corePos: { x: 822, y: 198 },
    panoramaPos: { x: 785, y: 225 },
    isNewDomain: true,
  },
  {
    id: 'net-automation',
    code: 'AUT-01',
    tier: 'advanced',
    tierLabel: 'Масштаб и среды',
    title: 'Автоматизация сетевой инфраструктуры',
    shortTitle: 'Автоматизация сетей',
    summary: 'Python (Netmiko/Nornir), Ansible, NETCONF/RESTCONF, NetBox как Source of Truth и GitOps-проверки.',
    whyItMatters: 'Убирает ручную рутину CLI, снижает число ошибок на изменениях и открывает переход в NetDevOps и DevOps.',
    difficulty: 'Углублённый',



    prerequisites: ['linux-net', 'routing'],
    outcomes: [
      'Описывать конфигурации устройств как код (Jinja2 + Ansible)',
      'Валидировать изменения в CI/CD до выкатки в продакшен',
      'Интегрировать NetBox и телеметрию в единый контур управления',
    ],

    securityNote: 'Хранение секретов (Vault), RBAC, аудит изменений в Git',
    diagnosticsNote: 'Автоматические pre/post-checks и откат конфигураций',
    corePos: { x: 822, y: 304 },
    panoramaPos: { x: 785, y: 345 },
    isNewDomain: true,
  },
  {
    id: 'industrial-networks',
    code: 'OT-01',
    tier: 'advanced',
    tierLabel: 'Масштаб и среды',
    title: 'Промышленные сети',
    shortTitle: 'Промышленные сети',
    summary: 'Кольца MRP и HSR/PRP, точное время PTP (IEEE 1588), Modbus TCP, PROFINET и модель Пердью (IEC 62443).',
    whyItMatters: 'Производство и энергетика требуют миллисекундного переключения и строгой изоляции OT от корпоративной сети.',
    difficulty: 'Прикладной',



    prerequisites: ['cables-optics-poe', 'switching', 'routing'],
    outcomes: [
      'Выбирать между RSTP, MRP и бесшовным HSR/PRP по времени восстановления',
      'Проектировать демилитаризованную зону (IDMZ) между IT и OT',
      'Обеспечивать детерминизм трафика и синхронизацию PTP',
    ],

    securityNote: 'Модель Пердью, IEC 62443, однонаправленные шлюзы и IDMZ',
    diagnosticsNote: 'Контроль джиттера PTP, переключение колец MRP/HSR',
    corePos: { x: 822, y: 410 },
    panoramaPos: { x: 785, y: 465 },
  },

  /* ---------- CROSS-CUTTING COMPANION LAYERS (Lenses, not bulky bars!) ---------- */
  {
    id: 'network-security',
    code: 'SEC-X',
    tier: 'crosscutting',
    tierLabel: 'Сквозная дисциплина',
    title: 'Сетевая безопасность',
    shortTitle: 'Безопасность',
    summary: 'Встроена в каждый этап: от Port Security и DHCP Snooping на L2 до NGFW, IPSec, 802.1X, Zero Trust и OT IDMZ.',
    whyItMatters: 'Безопасность нельзя изучать «в самом конце» — она сопровождает инженера с первого настроенного порта коммутатора.',
    difficulty: 'Углублённый',



    prerequisites: ['osi-tcpip', 'switching', 'ip-addressing'],
    outcomes: [
      'Защищать L2 от ARP-spoofing, rogue DHCP и подмены корневого моста',
      'Проектировать зоны NGFW, ACL, IPSec/WireGuard и 802.1X',
      'Применять Zero Trust в облачных и промышленных сегментах',
    ],

    securityNote: 'Центральная дисциплина защищённой инфраструктуры',
    diagnosticsNote: 'Логи блокировок NGFW, обнаружение аномалий трафика',
    crosscuttingStages: [
      'Этап 01 · Фундамент: физическая защита, SSH, nftables в Linux',
      'Этап 02 · Ядро L2–L4: Port Security, DHCP Snooping, DAI, RA Guard',
      'Этап 03 · Маршруты и сервисы: ACL, NGFW, IPSec/WireGuard, RPKI, 802.1X',
      'Этап 04 · Масштаб и среды: Zero Trust, Cloud Security Groups, OT IDMZ',
    ],
    corePos: { x: 0, y: 0 },
    panoramaPos: { x: 0, y: 0 },
  },
  {
    id: 'monitoring-diagnostics',
    code: 'OPS-X',
    tier: 'crosscutting',
    tierLabel: 'Сквозная дисциплина',
    title: 'Мониторинг и диагностика',
    shortTitle: 'Диагностика',
    summary: 'Непрерывная инженерная практика: от проверки кабеля, ping и Wireshark до SNMP, NetFlow, gNMI Telemetry и SLO.',
    whyItMatters: 'Диагностика растёт вместе с уровнем инженера: на старте вы ищете обрыв линка, а на уровне архитектора и SRE расследуете деградацию глобальной сети.',
    difficulty: 'Углублённый',



    prerequisites: ['net-basics', 'osi-tcpip'],
    outcomes: [
      'Проводить методичный траблшутинг с Wireshark, mtr и tcpdump',
      'Собирать метрики и потоки через SNMP, Syslog, NetFlow и gNMI',
      'Выстраивать наблюдаемость без ложных тревог и расследовать инциденты (RCA)',
    ],

    securityNote: 'SNMPv3, защищённый Syslog (TLS), целостность логов',
    diagnosticsNote: 'Системная методика траблшутинга на всех уровнях',
    crosscuttingStages: [
      'Этап 01 · Фундамент: линк, оптический бюджет, ping, ip/ss в Linux',
      'Этап 02 · Ядро L2–L4: таблицы MAC/ARP, Wireshark, tcpdump, TCP-потери',
      'Этап 03 · Маршруты и сервисы: mtr, таблицы OSPF/BGP, dig, VoIP/Wi-Fi',
      'Этап 04 · Масштаб и среды: NetFlow, Streaming Telemetry (gNMI), RCA и SLO',
    ],
    corePos: { x: 0, y: 0 },
    panoramaPos: { x: 0, y: 0 },
  },
];

export const ACADEMY_EDGES: Array<{ from: string; to: string }> = ACADEMY_NODES.filter(
  (n) => n.tier !== 'crosscutting'
).flatMap((node) =>
  node.prerequisites
    .filter((pre) => {
      const target = ACADEMY_NODES.find((x) => x.id === pre);
      return target && target.tier !== 'crosscutting';
    })
    .map((pre) => ({ from: pre, to: node.id }))
);

/* -------------------------------------------------------------------------- */
/* CAREER EVOLUTION TAXONOMY (9 roles across 4 honest structural categories)  */
/* -------------------------------------------------------------------------- */
export const CAREER_ROLES: CareerRolePath[] = [
  /* 1. CORE PROFESSION */
  {
    id: 'network-engineer',
    code: 'ROLE-NET',
    category: 'core',
    categoryLabel: 'Базовая профессия',
    title: 'Сетевой инженер',
    shortTitle: 'Сетевой инженер',
    tagline: 'Уверенная эксплуатация, настройка и диагностика корпоративных сетей L1–L7',
    description:
      'Основная профессия Академии: полный цикл от физики кабелей, Linux и VLAN до IP-адресации, маршрутизации OSPF, базовых сервисов, Wi-Fi, безопасности и системного траблшутинга.',
    qualificationBoundaryNote:
      'Карта связывает сетевые компетенции, но не подтверждает квалификацию. Нужны практический опыт и независимая оценка навыков.',
    criticalNodeIds: [
      'net-basics',
      'cables-optics-poe',
      'linux-net',
      'osi-tcpip',
      'switching',
      'ip-addressing',
      'transport-protocols',
      'routing',
      'network-services',
      'wireless',
      'network-security',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['bgp-wan', 'ip-telephony'],
    nonNetworkCoreSkills: [],
    panoramaY: 54,
    accentHexLight: '#0f766e',
    accentHexDark: '#2dd4bf',
  },

  /* 2. CAREER GROWTH INSIDE NETWORKING */
  {
    id: 'network-architect',
    code: 'ROLE-ARC',
    category: 'growth',
    categoryLabel: 'Карьерный рост',
    title: 'Сетевой архитектор',
    shortTitle: 'Сетевой архитектор',
    tagline: 'Проектирование отказоустойчивых сетей предприятий, ЦОД и мультиоблака',
    description:
      'Старшая ступень сетевой профессии: переход от настройки отдельных узлов к фабрикам Spine-Leaf, BGP multihoming, гибридным облачным сетям и архитектурному планированию.',
    qualificationBoundaryNote:
      'Кроме сетей и проектирования, нужны защита архитектурных решений (ADR/HLD), работа с SLA и экономика инфраструктуры.',
    criticalNodeIds: [
      'net-basics',
      'osi-tcpip',
      'switching',
      'ip-addressing',
      'routing',
      'bgp-wan',
      'network-design',
      'cloud-virtual-net',
      'network-security',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['cables-optics-poe', 'net-automation', 'network-services'],
    nonNetworkCoreSkills: [
      'Оформление HLD/LLD и защита архитектурных решений (ADR)',
      'Оценка TCO, SLA операторов и планирование ёмкости на 3–5 лет',
    ],
    panoramaY: 112,
    accentHexLight: '#1d4ed8',
    accentHexDark: '#38bdf8',
  },
  {
    id: 'net-automation-eng',
    code: 'ROLE-AUT',
    category: 'growth',
    categoryLabel: 'Карьерный рост',
    title: 'Инженер по автоматизации сетей',
    shortTitle: 'Автоматизация сетей',
    tagline: 'NetDevOps: конфигурации как код, CI/CD-валидация и NetBox',
    description:
      'Рост сетевого инженера в NetDevOps: перенос сетевого опыта в Python, Ansible, NETCONF/gNMI и автоматическое тестирование топологий перед выкаткой.',
    qualificationBoundaryNote:
      'Кроме сетевых знаний и автоматизации, нужны разработка на Python, работа с Git и тестирование в CI/CD.',
    criticalNodeIds: [
      'net-basics',
      'linux-net',
      'osi-tcpip',
      'switching',
      'ip-addressing',
      'routing',
      'bgp-wan',
      'net-automation',
      'cloud-virtual-net',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['network-design', 'network-security'],
    nonNetworkCoreSkills: [
      'Инженерный Python (тестирование, API, типизация, Git-flow)',
      'CI/CD-пайплайны и автотесты топологий (Containerlab / Batfish)',
    ],
    panoramaY: 170,
    accentHexLight: '#0369a1',
    accentHexDark: '#60a5fa',
  },

  /* 3. SPECIALIZATIONS */
  {
    id: 'netsec',
    code: 'ROLE-SEC',
    category: 'specialization',
    categoryLabel: 'Специализация',
    title: 'Network Security Engineer',
    shortTitle: 'Network Security',
    tagline: 'Защита периметра, микросегментация, Zero Trust и расследование сетевых атак',
    description:
      'Узкая защитная специализация: глубокое знание L2–L4, маршрутизации и облачных сетей дополняется NGFW, IDS/IPS, криптографией и анализом инцидентов.',
    qualificationBoundaryNote:
      'Кроме сетевой безопасности, нужны SIEM/SOAR, PKI, криптография, поиск угроз и процессы SOC.',
    criticalNodeIds: [
      'net-basics',
      'linux-net',
      'osi-tcpip',
      'switching',
      'ip-addressing',
      'routing',
      'transport-protocols',
      'network-services',
      'cloud-virtual-net',
      'network-security',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['bgp-wan', 'wireless', 'net-automation'],
    nonNetworkCoreSkills: [
      'Корреляция событий в SIEM, сигнатуры IDS/IPS (Suricata / Zeek)',
      'Прикладная криптография, управление PKI и реагирование на инциденты',
    ],
    panoramaY: 228,
    accentHexLight: '#be123c',
    accentHexDark: '#fb7185',
  },
  {
    id: 'ot-engineer',
    code: 'ROLE-OT',
    category: 'specialization',
    categoryLabel: 'Специализация',
    title: 'Инженер промышленных сетей / OT',
    shortTitle: 'Пром. сети / OT',
    tagline: 'Заводы, энергетика, кольца MRP/HSR, точное время PTP и защита АСУ ТП',
    description:
      'Отраслевая сетевая специализация: промышленная оптика и PoE, детерминированные кольца с миллисекундным переключением и изоляция сегментов АСУ ТП.',
    qualificationBoundaryNote:
      'Кроме промышленных сетей, нужны практические навыки АСУ ТП, ПЛК/SCADA, применение IEC 62443 и пусконаладка на объектах.',
    criticalNodeIds: [
      'net-basics',
      'cables-optics-poe',
      'osi-tcpip',
      'switching',
      'ip-addressing',
      'routing',
      'industrial-networks',
      'network-security',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['wireless'],
    nonNetworkCoreSkills: [
      'Архитектура ПЛК / SCADA и протоколы полевого уровня',
      'Стандарты безопасности АСУ ТП (IEC 62443) и требования ЭМС',
    ],
    panoramaY: 286,
    accentHexLight: '#c2410c',
    accentHexDark: '#fb923c',
  },

  /* 4. ADJACENT IT PROFESSIONS (Honest bounded network contribution!) */
  {
    id: 'sysadmin',
    code: 'ROLE-SYS',
    category: 'adjacent',
    categoryLabel: 'Смежная профессия',
    title: 'Системный администратор',
    shortTitle: 'Системный админ',
    tagline: 'Серверная инфраструктура, офисные сети, каталоги пользователей и сервисы',
    description:
      'Переход в универсальную эксплуатацию: сети доступа, Linux, DNS/DHCP, Wi-Fi и телефония дают сильную половину профессии, но не заменяют администрирование серверов и виртуализации.',
    qualificationBoundaryNote:
      'Кроме сетей, нужны серверные ОС, каталоги AD/FreeIPA, виртуализация, хранилища и резервное копирование.',
    criticalNodeIds: [
      'net-basics',
      'linux-net',
      'osi-tcpip',
      'switching',
      'ip-addressing',
      'network-services',
      'wireless',
      'ip-telephony',
      'network-security',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['routing', 'net-automation'],
    nonNetworkCoreSkills: [
      'Администрирование Linux/Windows Server, Active Directory / FreeIPA',
      'Виртуализация (Proxmox/VMware/KVM), СХД и стратегии бэкапов',
    ],
    panoramaY: 344,
    accentHexLight: '#475569',
    accentHexDark: '#94a3b8',
  },
  {
    id: 'cloud-engineer',
    code: 'ROLE-CLD',
    category: 'adjacent',
    categoryLabel: 'Смежная профессия',
    title: 'Cloud Engineer',
    shortTitle: 'Cloud Engineer',
    tagline: 'Облачная архитектура, VPC, IAM, управляемые сервисы и IaC',
    description:
      'Сети, CIDR, DNS и BGP дают мощный старт в облаках, но полноценный Cloud Engineer также проектирует IAM, вычисления, управляемые БД, Terraform и FinOps.',
    qualificationBoundaryNote:
      'Помимо облачных сетей, нужны IAM, Terraform, вычислительные ресурсы и хранилища, а также FinOps.',
    criticalNodeIds: [
      'net-basics',
      'linux-net',
      'osi-tcpip',
      'ip-addressing',
      'routing',
      'bgp-wan',
      'network-services',
      'cloud-virtual-net',
      'net-automation',
      'network-security',
    ],
    supportingNodeIds: ['network-design', 'monitoring-diagnostics'],
    nonNetworkCoreSkills: [
      'Terraform / OpenTofu и модульная инфраструктура как код (IaC)',
      'Cloud IAM, управляемые БД/очереди, объектные хранилища и FinOps',
    ],
    panoramaY: 402,
    accentHexLight: '#0284c7',
    accentHexDark: '#38bdf8',
  },
  {
    id: 'devops',
    code: 'ROLE-DVO',
    category: 'adjacent',
    categoryLabel: 'Смежная профессия',
    title: 'DevOps-инженер',
    shortTitle: 'DevOps-инженер',
    tagline: 'Автоматизация доставки приложений, контейнеры, CI/CD и облачная среда',
    description:
      'Понимание сетей, Linux и DNS избавляет от «чёрных ящиков» в Kubernetes и CI/CD, но само по себе не делает вас DevOps — впереди отдельное ядро контейнеров, релизов и IaC.',
    qualificationBoundaryNote:
      'Кроме сетей, нужны контейнеры, Kubernetes, CI/CD, GitOps, инфраструктура как код и управление релизами.',
    criticalNodeIds: [
      'net-basics',
      'linux-net',
      'osi-tcpip',
      'ip-addressing',
      'transport-protocols',
      'network-services',
      'cloud-virtual-net',
      'net-automation',
      'network-security',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['routing'],
    nonNetworkCoreSkills: [
      'Docker, Kubernetes (Pods, Helm, операторы) и оркестрация контейнеров',
      'CI/CD-пайплайны (GitHub Actions / GitLab CI), GitOps и управление секретами',
      'Инфраструктура как код (Terraform) и сборка/доставка артефактов',
    ],
    panoramaY: 460,
    accentHexLight: '#6d28d9',
    accentHexDark: '#a78bfa',
  },
  {
    id: 'sre',
    code: 'ROLE-SRE',
    category: 'adjacent',
    categoryLabel: 'Смежная профессия',
    title: 'SRE-инженер',
    shortTitle: 'SRE-инженер',
    tagline: 'Надёжность распределённых систем, производительность, SLO и инженерия отказов',
    description:
      'Сильная сетевая диагностика, TCP/QUIC и наблюдаемость — ценная опора SRE, но профессия также требует разработки на Go/Python, распределённых систем и управления Error Budget.',
    qualificationBoundaryNote:
      'Кроме сетей и диагностики, нужны системное программирование, распределённые базы данных, SLO/SLI и хаос-инжиниринг.',
    criticalNodeIds: [
      'net-basics',
      'linux-net',
      'osi-tcpip',
      'ip-addressing',
      'routing',
      'bgp-wan',
      'transport-protocols',
      'network-services',
      'cloud-virtual-net',
      'net-automation',
      'monitoring-diagnostics',
    ],
    supportingNodeIds: ['network-design', 'network-security'],
    nonNetworkCoreSkills: [
      'Разработка инструментов надёжности (Go / Python) и профилинг ядра (eBPF)',
      'Распределённые системы, консенсус, очереди и деградация под нагрузкой',
      'Практики SLO/SLI, Error Budgets, постмортемы и хаос-тестирование',
    ],
    panoramaY: 518,
    accentHexLight: '#b45309',
    accentHexDark: '#fbbf24',
  },
];

