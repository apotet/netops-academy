import {
  CLOUD_LAB_PROTOTYPE_REF, CODE_LAB_INVENTORY_REF, CODE_LAB_PROTOTYPE_REF, getCodeInventoryFixture, LINUX_LAB_PERMISSIONS_REF, LINUX_LAB_TRAVERSAL_ENTRIES, LINUX_LAB_TRAVERSAL_REF,
  LINUX_LAB_PROTOTYPE_REF, NETWORK_BUILDER_PROTOTYPE_REF, NETWORK_CLI_PROTOTYPE_REF,
  NETWORK_CLI_TRUNK_REF, PACKET_LAB_PROTOTYPE_REF,
} from '../laboratories/engines/index.ts';
import type { LabSnapshot } from '../laboratories/core/index.ts';

interface StaticChoice {
  readonly label: string;
  action(snapshot: LabSnapshot): Readonly<Record<string, unknown>>;
}
const choice = (label: string, action: Readonly<Record<string, unknown>>): StaticChoice =>
  ({ label, action: () => action });
const cliAccess = (portId: 'access-one', vlan: number) =>
  choice('Назначить VLAN ' + vlan + ' на порт', { type: 'set-access-vlan', portId, vlan });
const trunk = (switchId: 'switch-west' | 'switch-east', vlan: 10 | 20, allowed: boolean) =>
  choice((switchId === 'switch-west' ? 'SW-A' : 'SW-B') + ': ' + (allowed ? 'разрешить' : 'исключить') + ' VLAN ' + vlan,
    { type: 'set-trunk-allow', switchId, vlan, allowed });
const packetShow = (label: string, step: string, nodeId: string, portId: string) =>
  choice(label, { type: 'show', step, packetId: 'ipv4-fixture', port: { nodeId, portId } });
const packetAnswer = (label: string, macChoice: string, ipChoice: string) =>
  choice(label, { type: 'answer', macChoice, ipChoice });
const cloudPlace = (label: string, resourceId: string, segmentId: string): StaticChoice => ({
  label,
  action: snapshot => ({ type: 'place-resource', resourceId, segmentId,
    expectedPlacementRevision: snapshot.state.placementRevision, expectedResetIndex: snapshot.resetIndex }),
});

export const staticChoices: Readonly<Record<string, readonly StaticChoice[]>> = {
  [NETWORK_CLI_PROTOTYPE_REF.id]: [
    choice('Создать VLAN 10', { type: 'create-vlan', vlan: 10 }),
    choice('Создать VLAN 20', { type: 'create-vlan', vlan: 20 }),
    cliAccess('access-one', 10), cliAccess('access-one', 20),
    choice('Включить порт', { type: 'set-admin-state', portId: 'access-one', up: true }),
    choice('Выключить порт', { type: 'set-admin-state', portId: 'access-one', up: false }),
  ],
  [NETWORK_CLI_TRUNK_REF.id]: [
    choice('SW-B: access VLAN 10', { type: 'set-access-vlan', switchId: 'switch-east', vlan: 10 }),
    choice('SW-B: access VLAN 20', { type: 'set-access-vlan', switchId: 'switch-east', vlan: 20 }),
    trunk('switch-east', 10, true), trunk('switch-east', 10, false),
    trunk('switch-east', 20, false), trunk('switch-west', 20, false),
  ],
  [LINUX_LAB_PROTOTYPE_REF.id]: [
    ...[25, 26, 27].map(prefix => choice('/' + prefix, { type: 'set-prefix', interfaceId: 'eth-zero', prefix })),
    choice('Включить eth0', { type: 'set-admin-state', interfaceId: 'eth-zero', up: true }),
    choice('Выключить eth0', { type: 'set-admin-state', interfaceId: 'eth-zero', up: false }),
  ],
  [LINUX_LAB_PERMISSIONS_REF.id]: [
    ...['0600', '0640', '0644', '0660'].map(mode => choice(mode, { type: 'set-mode', fileId: 'practice-note', mode })),
    choice('Группа review', { type: 'set-group', fileId: 'practice-note', group: 'review' }),
    choice('Группа training', { type: 'set-group', fileId: 'practice-note', group: 'training' }),
  ],
  [LINUX_LAB_TRAVERSAL_REF.id]: LINUX_LAB_TRAVERSAL_ENTRIES.map(entry =>
    choice('Проверить: ' + entry.label, { type: 'identify-blocker', entryId: entry.id })),
  [PACKET_LAB_PROTOTYPE_REF.id]: [
    packetShow('Кадр у отправителя', 'one-send', 'fixture-host', 'fixture-nic'),
    packetShow('Кадр на входе', 'two-receive', 'fixture-router', 'fixture-ingress'),
    packetShow('Сравнить заголовки', 'three-compare', 'fixture-router', 'fixture-ingress'),
    packetAnswer('MAC шлюза, IP получателя', 'local-gateway', 'final-receiver'),
    packetAnswer('MAC и IP получателя', 'final-receiver', 'final-receiver'),
    packetAnswer('MAC и IP шлюза', 'local-gateway', 'local-gateway'),
  ],
  [CODE_LAB_PROTOTYPE_REF.id]: [
    choice('Длина без изменений', { type: 'select-rule', ruleId: 'raw-length' }),
    choice('Убрать крайние пробелы', { type: 'select-rule', ruleId: 'trimmed-length' }),
    choice('Убрать все пробелы', { type: 'select-rule', ruleId: 'ignore-spaces' }),
  ],
  [CODE_LAB_INVENTORY_REF.id]: getCodeInventoryFixture().rules.map(rule =>
    choice(rule.label, { type: 'select-inventory-rule', ruleId: rule.id })),
  [CLOUD_LAB_PROTOTYPE_REF.id]: [
    cloudPlace('Сервис → сегмент приложения', 'application-service', 'application-segment'),
    cloudPlace('Сервис → сегмент диагностики', 'application-service', 'diagnostics-segment'),
    cloudPlace('Виджет → сегмент приложения', 'diagnostic-widget', 'application-segment'),
    cloudPlace('Виджет → сегмент диагностики', 'diagnostic-widget', 'diagnostics-segment'),
  ],
};

export const builderChoices = [
  ['Подключить хост A', 'connect-host-a'],
  ['Подключить хост B', 'connect-host-b'],
] as const;

export const isBuilderScenario = (id: string) => id === NETWORK_BUILDER_PROTOTYPE_REF.id;
