/**
 * Cross-cutting resources for the existing competence map.
 * This is planning metadata only: no runner, course, route or prerequisite is registered here.
 */
export type LaboratoryEngineId = 'network-cli' | 'linux-lab';
export type LaboratoryMapRelation = 'primary' | 'companion';

export interface LaboratoryMapLink {
  readonly directionId: string;
  readonly relation: LaboratoryMapRelation;
  readonly purpose: string;
}

export interface LaboratoryPlan {
  readonly id: LaboratoryEngineId;
  readonly label: string;
  readonly status: 'planned';
  readonly firstRuntime: 'browser-simulator';
  readonly links: readonly LaboratoryMapLink[];
}

export const LABORATORY_MAP_PLAN_VERSION = 1 as const;
export const LABORATORY_MAP_PLAN = [
  {
    id: 'network-cli',
    label: 'Network CLI',
    status: 'planned',
    firstRuntime: 'browser-simulator',
    links: [
      { directionId: 'net-basics', relation: 'companion', purpose: 'Наблюдать линк и состояние интерфейсов в учебной сети.' },
      { directionId: 'osi-tcpip', relation: 'companion', purpose: 'Соотносить локальную пересылку и IP-доставку с состоянием узлов.' },
      { directionId: 'switching', relation: 'primary', purpose: 'Настраивать VLAN, access/trunk и разбирать пересылку через STP.' },
      { directionId: 'ip-addressing', relation: 'companion', purpose: 'Назначать адрес интерфейсу и проверять локальную доступность.' },
      { directionId: 'routing', relation: 'primary', purpose: 'Настраивать и проверять учебную статическую маршрутизацию.' },
      { directionId: 'monitoring-diagnostics', relation: 'companion', purpose: 'Локализовать заранее заданный отказ на учебной топологии.' },
    ],
  },
  {
    id: 'linux-lab',
    label: 'Linux Lab',
    status: 'planned',
    firstRuntime: 'browser-simulator',
    links: [
      { directionId: 'linux-net', relation: 'primary', purpose: 'Осваивать Bash, файлы, права, процессы, службы и сеть в модели хоста.' },
      { directionId: 'osi-tcpip', relation: 'companion', purpose: 'Сопоставлять наблюдения с уровнями модели на учебном хосте.' },
      { directionId: 'ip-addressing', relation: 'companion', purpose: 'Проверять адрес, префикс и шлюз в модели интерфейса.' },
      { directionId: 'transport-protocols', relation: 'companion', purpose: 'Связывать локальные слушающие сокеты со службами и транспортом.' },
      { directionId: 'routing', relation: 'companion', purpose: 'Проверять выбор маршрута на учебном хосте.' },
      { directionId: 'network-services', relation: 'companion', purpose: 'Диагностировать учебную службу по её состоянию и локальным наблюдениям.' },
      { directionId: 'network-security', relation: 'companion', purpose: 'Разбирать права и безопасную конфигурацию только в изолированной задаче.' },
      { directionId: 'monitoring-diagnostics', relation: 'companion', purpose: 'Сопоставлять логи, состояние службы и сетевые признаки неисправности.' },
    ],
  },
] as const satisfies readonly LaboratoryPlan[];

/** For optional resource discovery; never use as prerequisite or availability input. */
export function plannedLaboratoriesForDirection(directionId: string) {
  return LABORATORY_MAP_PLAN.flatMap((engine) => {
    const link: LaboratoryMapLink | undefined = engine.links.find((entry) => entry.directionId === directionId);
    return link ? [{ id: engine.id, label: engine.label, status: engine.status, link }] : [];
  });
}
