import { LAB_KINDS, type LabKind, type LabScenario } from '../core/types.ts';

export const ACADEMY_LAB_GUIDE = {
  'network-cli': { name: 'Network CLI', goal: 'Настроить access VLAN и найти несовпадение на концах trunk.' },
  'linux-lab': { name: 'Linux Lab', goal: 'Сопоставить IP и префикс; подобрать права на учебный файл.' },
  'packet-lab': { name: 'Packet Lab', goal: 'По заголовкам одного кадра отличить MAC следующего узла от IP получателя.' },
  'network-builder': { name: 'Network Builder', goal: 'Собрать схему из двух хостов и проверить, какие порты соединены.' },
  'code-lab': { name: 'Code Lab', goal: 'Выбрать правило по примерам входных данных и результата, ничего не исполняя.' },
  'cloud-lab': { name: 'Cloud Lab', goal: 'Разместить вымышленные ресурсы по назначению в разных сегментах.' },
} satisfies Record<LabKind, { readonly name: string; readonly goal: string }>;

export function groupAcademyPracticeCatalog(scenarios: readonly LabScenario[]) {
  return LAB_KINDS.map(kind => ({
    kind, ...ACADEMY_LAB_GUIDE[kind],
    scenarios: scenarios.filter(scenario => scenario.kind === kind),
  }));
}
