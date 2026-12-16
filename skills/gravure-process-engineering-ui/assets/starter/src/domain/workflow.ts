export const scenarioNames = { new: '新单调机', repeat: '旧单复产' } as const;
export type WorkflowScenario = keyof typeof scenarioNames;
export type PhaseRequirement = 'none' | 'restore' | 'preregister' | 'either';
export const requirementNames = {
  none: '不要求',
  restore: '恢复相位',
  preregister: '完成预对版',
  either: '恢复相位或完成预对版',
} as const;
export interface WorkflowConfig {
  kind: 'mock';
  restoreEnabled: boolean;
  modes: ('A' | 'B')[];
  scenarios: Record<WorkflowScenario, { low: PhaseRequirement; running: PhaseRequirement }>;
}
export const defaultWorkflow = (): WorkflowConfig => ({
  kind: 'mock',
  restoreEnabled: true,
  modes: ['A', 'B'],
  scenarios: {
    new: { low: 'none', running: 'none' },
    repeat: { low: 'either', running: 'either' },
  },
});
export function validateWorkflow(value: unknown): string[] {
  if (value === undefined) return [];
  const w = value as WorkflowConfig;
  if (
    !w ||
    w.kind !== 'mock' ||
    typeof w.restoreEnabled !== 'boolean' ||
    !Array.isArray(w.modes) ||
    w.modes.some((m) => !['A', 'B'].includes(m)) ||
    new Set(w.modes).size !== w.modes.length
  )
    return ['流程必须为演示配置，预对版方式仅支持 A/B'];
  for (const key of Object.keys(scenarioNames) as WorkflowScenario[]) {
    const rule = w.scenarios?.[key];
    if (
      !rule ||
      !Object.hasOwn(requirementNames, rule.low) ||
      !Object.hasOwn(requirementNames, rule.running)
    )
      return ['每种场景需配置低速与升速规则'];
    if (
      !w.restoreEnabled &&
      [rule.low, rule.running].some((r) => r === 'restore' || r === 'either')
    )
      return ['流程要求相位恢复时需启用该能力'];
    if (
      !w.modes.length &&
      [rule.low, rule.running].some((r) => r === 'preregister' || r === 'either')
    )
      return ['流程要求预对版时至少启用一种方式'];
    if (w.modes.length === 1 && w.modes[0] === 'B' && rule.low === 'preregister')
      return ['试印测量方式 B 不能作为首次低速的唯一前置条件'];
  }
  return [];
}
export function phaseRequirementMet(
  rule: PhaseRequirement,
  restored: boolean,
  preregistered: boolean
) {
  return (
    rule === 'none' ||
    (rule === 'restore' && restored) ||
    (rule === 'preregister' && preregistered) ||
    (rule === 'either' && (restored || preregistered))
  );
}

/** Configuration packages carry only supported workflow fields. */
export function exportWorkflow(value?: WorkflowConfig): WorkflowConfig {
  const w = value ?? defaultWorkflow();
  return {
    kind: 'mock',
    restoreEnabled: w.restoreEnabled,
    modes: [...w.modes],
    scenarios: Object.fromEntries(
      Object.keys(scenarioNames).map((key) => {
        const r = w.scenarios[key as WorkflowScenario];
        return [key, { low: r.low, running: r.running }];
      })
    ) as WorkflowConfig['scenarios'],
  };
}
