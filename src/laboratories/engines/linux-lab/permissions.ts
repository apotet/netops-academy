import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabState,
} from '../../core/index.ts';

type Owner = 'learner' | 'reviewer';
type Group = 'training' | 'review';
const modes = ['0600', '0640', '0644', '0660'] as const;
type Mode = typeof modes[number];

interface PermissionState extends LabState {
  readonly owner: Owner;
  readonly group: Group;
  readonly mode: Mode;
}
type PermissionAction =
  | { readonly type: 'set-owner'; readonly fileId: 'practice-note'; readonly owner: Owner }
  | { readonly type: 'set-group'; readonly fileId: 'practice-note'; readonly group: Group }
  | { readonly type: 'set-mode'; readonly fileId: 'practice-note'; readonly mode: Mode };

const lab = {
  id: 'linux-lab-file-permissions-prototype', revision: 1, kind: 'linux-lab',
  title: 'Условные права доступа к учебной заметке',
  practiceRef: { id: 'linux-lab-file-permissions-fixture', revision: 1 },
  needs: ['typed-actions', 'check-goals', 'snapshot'],
  topology: {
    id: 'linux-lab-file-permissions-topology', revision: 1,
    nodes: [{ id: 'training-linux', kind: 'host', label: 'Учебный Linux', ports: [] }],
    links: [],
  },
  goals: [
    { id: 'learner-owns-note', label: 'Автор учебной заметки сохраняет права чтения и записи' },
    { id: 'reviewers-read-only', label: 'Коллега из группы review может читать, но не редактировать' },
    { id: 'others-no-access', label: 'Участник вне группы не может читать или редактировать' },
  ],
} as const satisfies LabScenario;

export const LINUX_LAB_PERMISSIONS_REF = Object.freeze({ id: lab.id, revision: lab.revision });
const exact = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype &&
  Reflect.ownKeys(value).length === keys.length &&
  keys.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
const isOwner = (value: unknown): value is Owner => value === 'learner' || value === 'reviewer';
const isGroup = (value: unknown): value is Group => value === 'training' || value === 'review';
const isMode = (value: unknown): value is Mode => modes.some(mode => value === mode);
const groups = { learner: 'training', reviewer: 'review', visitor: null } as const;

function permissionBits(user: keyof typeof groups, state: PermissionState) {
  // Exactly one class wins: owner, file group, or others; no union of bits.
  const index = state.owner === user ? 1 : state.group === groups[user] ? 2 : 3;
  return Number(state.mode.charAt(index));
}

const adapter: LabAdapter<PermissionState, PermissionAction> = {
  info: {
    id: 'linux-lab-file-permissions-model', revision: 1, kind: 'linux-lab', execution: 'simulation',
    capabilities: ['typed-actions', 'check-goals', 'snapshot'],
  },
  initial() { return { owner: 'learner', group: 'training', mode: '0644' }; },
  parseAction(input) {
    if (exact(input, ['type', 'fileId', 'owner']) && input.type === 'set-owner' &&
      input.fileId === 'practice-note' && isOwner(input.owner)) {
      return { type: 'set-owner', fileId: input.fileId, owner: input.owner };
    }
    if (exact(input, ['type', 'fileId', 'group']) && input.type === 'set-group' &&
      input.fileId === 'practice-note' && isGroup(input.group)) {
      return { type: 'set-group', fileId: input.fileId, group: input.group };
    }
    if (exact(input, ['type', 'fileId', 'mode']) && input.type === 'set-mode' &&
      input.fileId === 'practice-note' && isMode(input.mode)) {
      return { type: 'set-mode', fileId: input.fileId, mode: input.mode };
    }
  },
  decodeState(input) {
    if (!exact(input, ['owner', 'group', 'mode']) || !isOwner(input.owner) ||
      !isGroup(input.group) || !isMode(input.mode)) return;
    return { owner: input.owner, group: input.group, mode: input.mode };
  },
  apply(state, action) {
    switch (action.type) {
      case 'set-owner': return { ...state, owner: action.owner };
      case 'set-group': return { ...state, group: action.group };
      case 'set-mode': return { ...state, mode: action.mode };
    }
  },
  achieved(state) {
    return [
      ...(state.owner === 'learner' && (permissionBits('learner', state) & 6) === 6 ? ['learner-owns-note'] : []),
      ...(permissionBits('reviewer', state) === 4 ? ['reviewers-read-only'] : []),
      ...(permissionBits('visitor', state) === 0 ? ['others-no-access'] : []),
    ];
  },
};

/** Simulates only a fixed regular file's Unix read/write metadata. No real filesystem or shell. */
export function createLinuxLabPermissionsRegistry() {
  return createLabRegistry([defineLabScenario(lab, adapter)]);
}
