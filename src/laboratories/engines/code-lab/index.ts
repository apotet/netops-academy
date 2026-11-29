import {
  createLabRegistry, defineLabScenario, type LabAdapter, type LabScenario, type LabState,
} from '../../core/index.ts';

const rules = [
  { id: 'raw-length', label: 'Считать все символы строки' },
  { id: 'trimmed-length', label: 'Сначала убрать пробелы только по краям строки' },
  { id: 'ignore-spaces', label: 'Сначала убрать все пробелы, включая внутренние' },
] as const;
export type CodeLabRule = (typeof rules)[number]['id'];
export type CodeLabAction = { readonly type: 'select-rule'; readonly ruleId: CodeLabRule };
interface CodeState extends LabState { readonly selectedRule: CodeLabRule | null }

const examples = [
  { id: 'regular', input: ['net', 'sw'], output: [3, 2] },
  { id: 'outer-spaces', input: [' router ', ' L2'], output: [6, 2] },
  { id: 'inner-or-empty', input: ['', 'a b', '   '], output: [0, 3, 0] },
] as const;

const scenario = {
  id: 'code-lab-rule-labels-prototype', revision: 1, kind: 'code-lab',
  title: 'Числовые метки для списка строк',
  // Synthetic reference: not part of the Academy practice catalog.
  practiceRef: { id: 'code-lab-rule-labels-fixture', revision: 1 },
  needs: ['typed-actions', 'check-goals', 'snapshot'],
  topology: { id: 'code-lab-rule-labels-topology', revision: 1, nodes: [], links: [] },
  goals: [{ id: 'rule-matches-examples', label: 'Правило совпадает с тремя примерами' }],
} as const satisfies LabScenario;

export const CODE_LAB_PROTOTYPE_REF = Object.freeze({ id: scenario.id, revision: scenario.revision });

/** Fixed observations for the concrete exercise; reading never changes session state. */
export function getCodeLabPrototypeFixture() {
  return structuredClone({ examples, rules });
}

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(k => {
      const descriptor = Object.getOwnPropertyDescriptor(value, k);
      return descriptor !== undefined && 'value' in descriptor;
    });
}

const knownRule = (value: unknown): value is CodeLabRule => rules.some(rule => rule.id === value);

function label(rule: CodeLabRule, fixed: string) {
  // Locally compiled numeric rules over fixed fixture inputs only, never learner text or code.
  switch (rule) {
    case 'raw-length': return fixed.length;
    case 'trimmed-length': return fixed.trim().length;
    case 'ignore-spaces': return fixed.replaceAll(' ', '').length;
  }
}

const adapter: LabAdapter<CodeState, CodeLabAction> = {
  info: {
    id: 'code-lab-rule-labels-model', revision: 1, kind: 'code-lab', execution: 'simulation',
    capabilities: ['typed-actions', 'check-goals', 'snapshot'],
  },
  initial: () => ({ selectedRule: null }),
  parseAction(input) {
    if (exact(input, ['type', 'ruleId']) && input.type === 'select-rule' && knownRule(input.ruleId)) {
      return { type: 'select-rule', ruleId: input.ruleId };
    }
  },
  decodeState(input) {
    if (exact(input, ['selectedRule']) && (input.selectedRule === null || knownRule(input.selectedRule))) {
      return { selectedRule: input.selectedRule };
    }
  },
  apply: (_state, action) => ({ selectedRule: action.ruleId }),
  achieved({ selectedRule }) {
    return selectedRule !== null && examples.every(example =>
      example.input.every((input, index) => label(selectedRule, input) === example.output[index]))
      ? ['rule-matches-examples'] : [];
  },
};

/** A standalone fixture; the public Studio and catalog registries are not modified. */
export function createCodeLabPrototypeRegistry() {
  return createLabRegistry([defineLabScenario(scenario, adapter)]);
}
