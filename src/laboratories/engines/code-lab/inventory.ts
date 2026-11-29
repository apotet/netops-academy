import { createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabState } from '../../core/index.ts';

const rules = [
  { id: 'strict-boolean', label: 'Только явное логическое true' },
  { id: 'non-empty', label: 'Любое непустое значение' },
  { id: 'not-false', label: 'Всё, кроме явного false' },
] as const;
type Rule = 'strict-boolean' | 'non-empty' | 'not-false';
type Action = { readonly type: 'select-inventory-rule'; readonly ruleId: Rule };
interface State extends LabState { readonly selectedRule: Rule | null }

const examples = [
  { id: 'wan', name: 'uplink', enabled: true, expected: 'uplink' },
  { id: 'spare', name: 'spare', enabled: false, expected: null },
  { id: 'legacy', name: 'legacy', enabled: 'false', expected: null },
  { id: 'unknown', name: 'unnamed', enabled: null, expected: null },
] as const;

const scenario = {
  id: 'code-lab-interface-inventory', revision: 1, kind: 'code-lab',
  title: 'Инвентарь: какие интерфейсы действительно включены',
  practiceRef: { id: 'code-lab-interface-inventory-fixture', revision: 1 },
  needs: ['typed-actions', 'check-goals', 'snapshot'],
  topology: { id: 'code-lab-interface-inventory-topology', revision: 1, nodes: [], links: [] },
  goals: [{ id: 'typed-inventory-filter', label: 'Правило формирует ожидаемый список для всех четырёх записей' }],
} as const satisfies LabScenario;

function plainKeys(input: unknown, fields: readonly string[]): input is Record<string, unknown> {
  if (typeof input !== 'object' || input === null ||
      (Object.getPrototypeOf(input) !== null && Object.getPrototypeOf(input) !== Object.prototype)) return false;
  return Reflect.ownKeys(input).length === fields.length && fields.every(field => {
    const d = Object.getOwnPropertyDescriptor(input, field);
    return d !== undefined && 'value' in d;
  });
}
const validRule = (input: unknown): input is Rule =>
  input === 'strict-boolean' || input === 'non-empty' || input === 'not-false';

function include(rule: Rule, value: boolean | string | null): boolean {
  switch (rule) {
    case 'strict-boolean': return value === true;
    case 'non-empty': return Boolean(value);
    case 'not-false': return value !== false;
  }
}
const adapter: LabAdapter<State, Action> = {
  info: { id: 'code-lab-interface-inventory-model', revision: 1, kind: 'code-lab',
    execution: 'simulation', capabilities: ['typed-actions', 'check-goals', 'snapshot'] },
  initial: () => ({ selectedRule: null }),
  parseAction(input) {
    if (plainKeys(input, ['type', 'ruleId']) && input.type === 'select-inventory-rule' && validRule(input.ruleId)) {
      return { type: 'select-inventory-rule', ruleId: input.ruleId };
    }
  },
  decodeState(input) {
    if (plainKeys(input, ['selectedRule']) && (input.selectedRule === null || validRule(input.selectedRule))) {
      return { selectedRule: input.selectedRule };
    }
  },
  apply(_state, action) { return { selectedRule: action.ruleId }; },
  achieved({ selectedRule }) {
    if (selectedRule === null) return [];
    return examples.every(row => (include(selectedRule, row.enabled) ? row.name : null) === row.expected)
      ? ['typed-inventory-filter'] : [];
  },
};

export const CODE_LAB_INVENTORY_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });
export const getCodeInventoryFixture = () => structuredClone({ examples, rules });
export const createCodeInventoryRegistry = () => createLabRegistry([defineLabScenario(scenario, adapter)]);
