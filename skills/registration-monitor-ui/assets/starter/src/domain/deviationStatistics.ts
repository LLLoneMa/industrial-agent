import type { Snapshot } from './machine';
import type { ProcessSnapshot } from './process';
import { recipeProcess } from './processEngineering';

export type DeviationDirection = 'vertical' | 'horizontal';
export interface StatisticsRule {
  unitId: string;
  direction: DeviationDirection;
  applicable: boolean;
  reference: string;
  tolerance: number;
  rollerId: string;
  minimumSpeed: number | null;
}
export interface DeviationSegment {
  id: string;
  rule: StatisticsRule;
  startedAt: number;
  endedAt?: number;
  endReason?: string;
  lastSampleAt?: number;
  valid: number;
  within: number;
  invalid: number;
  belowSpeed: number;
  bins: number[];
}
export interface DeviationStatisticsState {
  version: 1;
  deviceId: string;
  revision: number;
  lastFrame: number;
  current: Record<string, DeviationSegment>;
  archived: DeviationSegment[];
  options?: Record<string, StatisticsOptions>;
  events?: StatisticsEvent[];
  processedReels?: string[];
  plates?: Record<string, string>;
  contextInitialized?: boolean;
}
export const statisticsKey = (rule: Pick<StatisticsRule, 'unitId' | 'direction'>) =>
  `${rule.unitId}:${rule.direction}`;
// Roller changes are event triggers, not an unconditional reset of the statistical definition.
export const statisticsRuleKey = ({ rollerId: _rollerId, ...rule }: StatisticsRule) =>
  JSON.stringify(rule);
export const emptyStatistics = (deviceId: string): DeviationStatisticsState => ({
  version: 1,
  deviceId,
  revision: 0,
  lastFrame: 0,
  current: {},
  archived: [],
});
export function statisticsRules(state: ProcessSnapshot, installedUnits: number): StatisticsRule[] {
  const recipe = state.appliedRecipe;
  if (!recipe) return [];
  const process = recipeProcess(recipe);
  const ordered = [...recipe.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
  return Array.from({ length: installedUnits }, (_, i) => `PU${i + 1}`).flatMap((unitId) => {
    const fields = process.units[unitId];
    const index = ordered.indexOf(unitId);
    const reference =
      fields?.follow === 'previous'
        ? (ordered[index - 1] ?? process.reference)
        : fields?.follow === 'custom'
          ? fields.reference
          : process.reference;
    return (['vertical', 'horizontal'] as const).map((direction) => ({
      unitId,
      direction,
      applicable: index >= 0 && unitId !== process.reference,
      reference:
        direction === 'horizontal' ? (fields?.horizontalReference ?? process.reference) : reference,
      tolerance: state.engineering.qualityOverrides[unitId]?.tolerance ?? fields?.tolerance ?? 0.05,
      rollerId: fields?.rollerId ?? '',
      minimumSpeed: null,
    }));
  });
}
/** Lower overflow, forty 0.01 mm bins, upper overflow. ±0.20 are in range. */
export function deviationBin(value: number): number {
  if (value < -0.2) return 0;
  if (value > 0.2) return 41;
  return Math.min(40, 1 + Math.floor((value + 0.2) * 100 + 1e-10));
}
/** Called once per new source frame; never from a view's render or filter. */
export function accumulateStatistics(
  state: DeviationStatisticsState,
  snapshot: Snapshot,
  rules: StatisticsRule[],
  now: number
) {
  if (
    !Number.isFinite(snapshot.updatedAt) ||
    snapshot.updatedAt <= state.lastFrame ||
    snapshot.updatedAt > now
  )
    return false;
  state.lastFrame = snapshot.updatedAt;
  const keys = new Set(rules.filter((r) => r.applicable).map(statisticsKey));
  for (const [key, segment] of Object.entries(state.current)) {
    const rule = rules.find((r) => statisticsKey(r) === key);
    if (!keys.has(key) || !rule || statisticsRuleKey(rule) !== statisticsRuleKey(segment.rule)) {
      state.archived.push({ ...segment, endedAt: now, endReason: '生效统计口径变化' });
      delete state.current[key];
    }
  }
  for (const rule of rules.filter((r) => r.applicable)) {
    const key = statisticsKey(rule);
    const segment = (state.current[key] ??= {
      id: `${state.revision + 1}:${key}:${now}`,
      rule: { ...rule },
      startedAt: now,
      valid: 0,
      within: 0,
      invalid: 0,
      belowSpeed: 0,
      bins: Array(42).fill(0),
    });
    if (!snapshot.running) continue;
    const unit = snapshot.units.find((u) => u.id === rule.unitId);
    const value = rule.direction === 'vertical' ? unit?.deviation : unit?.horizontalDeviation;
    if (
      snapshot.quality !== 'valid' ||
      now - snapshot.updatedAt > 2000 ||
      !Number.isFinite(snapshot.speed) ||
      snapshot.speed < 0 ||
      !Number.isFinite(value)
    ) {
      segment.invalid++;
      continue;
    }
    if (rule.minimumSpeed !== null && snapshot.speed < rule.minimumSpeed) {
      segment.belowSpeed++;
      continue;
    }
    segment.valid++;
    if (Math.abs(value!) <= rule.tolerance) segment.within++;
    segment.bins[deviationBin(value!)]!++;
    segment.lastSampleAt = snapshot.updatedAt;
  }
  return true;
}

export interface DeviationStatisticsPort {
  read(): DeviationStatisticsState;
  error(): string;
  reload(): void;
  ingest(
    snapshot: Snapshot,
    rules: StatisticsRule[],
    now?: number,
    process?: ProcessSnapshot
  ): void;
  preview(keys: string[]): StatisticsPreview;
  reset(preview: StatisticsPreview): void;
  configure(preview: StatisticsPreview, options: StatisticsOptions): void;
}

export interface StatisticsOptions {
  minimumSpeed: number | null;
  onReel: 'off' | 'unwinder' | 'rewinder' | 'both';
  onPlate: boolean;
}
export const defaultStatisticsOptions = (): StatisticsOptions => ({
  minimumSpeed: null,
  onReel: 'off',
  onPlate: false,
});
export interface StatisticsEvent {
  id: string;
  at: number;
  action: 'settings' | 'reset' | 'automatic';
  source: 'person' | 'process';
  actor?: { id: string; name: string; role: import('./services').Role };
  trigger?: string;
  targets: string[];
  before: Array<{
    key: string;
    segmentId?: string;
    valid: number;
    within: number;
    invalid: number;
    belowSpeed: number;
  }>;
  beforeOptions?: Record<string, StatisticsOptions>;
  afterOptions?: StatisticsOptions;
}
export interface StatisticsPreview {
  id: string;
  keys: string[];
  signature: string;
  actorId: string;
  generation: number;
  before: StatisticsEvent['before'];
}
export function statisticsOptions(state: DeviationStatisticsState, key: string): StatisticsOptions {
  return state.options?.[key] ?? defaultStatisticsOptions();
}
export function configuredStatisticsRules(
  rules: StatisticsRule[],
  state: DeviationStatisticsState
) {
  return rules.map((rule) => ({
    ...rule,
    minimumSpeed: statisticsOptions(state, statisticsKey(rule)).minimumSpeed,
  }));
}
export function validateStatisticsOptions(value: StatisticsOptions) {
  if (
    !value ||
    (value.minimumSpeed !== null &&
      (!Number.isFinite(value.minimumSpeed) ||
        value.minimumSpeed < 0 ||
        value.minimumSpeed > 300)) ||
    !['off', 'unwinder', 'rewinder', 'both'].includes(value.onReel) ||
    typeof value.onPlate !== 'boolean'
  )
    throw Error('速度门槛须为0–300 m/min（Mock范围），并选择有效的自动复位规则');
}
