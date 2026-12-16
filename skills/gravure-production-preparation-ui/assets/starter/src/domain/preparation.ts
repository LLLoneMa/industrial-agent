import type { Recipe } from './process';
import {
  qualityFields,
  recipeProcess,
  validateProcess,
  validateQuality,
  type UnitQuality,
} from './processEngineering';
import type { Snapshot } from './machine';

export const tensionFields = [
  ['T1', '放卷'],
  ['T2', '引入'],
  ['T3', '引出'],
  ['T4', '收卷'],
] as const;
export type TensionId = (typeof tensionFields)[number][0];
export const defaultRecipeTensions = () => ({ T1: 120, T2: 85, T3: 90, T4: 100 });
export const batchFields = [qualityFields[1], qualityFields[2], qualityFields[3], qualityFields[4]] as const;
export type BatchKey = 'inkTemperature' | 'bladePressure' | 'inkFrequency' | 'inkAutoRatio' | 'inkMode';
export const batchKeys: BatchKey[] = ['inkTemperature', 'bladePressure', 'inkMode', 'inkFrequency', 'inkAutoRatio'];
export interface PreparationMetadata {
  protectedFields: string[];
  pendingMaterial: TensionId[];
  materialSource?: string;
}
export function preparationMetadata(recipe: Recipe): PreparationMetadata {
  return (recipe.preparation ??= { protectedFields: [], pendingMaterial: [] });
}
export function protectField(recipe: Recipe, id: string, key: BatchKey) {
  const m = preparationMetadata(recipe),
    token = `${id}.${key}`;
  if (!m.protectedFields.includes(token)) m.protectedFields.push(token);
}
export interface BatchRow {
  id: string;
  key: BatchKey;
  before: number | string;
  after: number | string;
  reason: string;
}
export function previewBatch(
  recipe: Recipe,
  ids: string[],
  patch: Partial<UnitQuality>,
  overwrite = false
): BatchRow[] {
  const p = recipeProcess(recipe),
    rows: BatchRow[] = [];
  const protectedFields = recipe.preparation?.protectedFields ?? [];
  for (const id of [...new Set(ids)]) {
    if (!recipe.units.includes(id)) throw new Error(`${id} 未参与本单`);
    const unit = { ...p.units[id] };
    for (const key of batchKeys) {
      if (patch[key] === undefined) continue;
      const before = unit[key] ?? 100,
        after = patch[key]!;
      let reason = !overwrite && protectedFields.includes(`${id}.${key}`) ? '保留逐组调整' : '';
      if (!reason && key === 'inkFrequency' && unit.inkMode === 'auto')
        reason = '自动递墨，保留手动频率';
      if (!reason && key === 'inkAutoRatio' && unit.inkMode === 'manual')
        reason = '手动递墨，保留自动跟随比例';
      if (!reason) {
        const candidate = { ...unit, [key]: after };
        validateQuality(candidate);
        Object.assign(unit, candidate);
      }
      rows.push({ id, key, before, after, reason });
    }
  }
  return rows;
}
export function applyBatch(
  recipe: Recipe,
  ids: string[],
  patch: Partial<UnitQuality>,
  overwrite = false
) {
  const rows = previewBatch(recipe, ids, patch, overwrite);
  const next = JSON.parse(JSON.stringify(recipe)) as Recipe;
  next.process = recipeProcess(next);
  for (const row of rows)
    if (!row.reason) Object.assign(next.process.units[row.id], { [row.key]: row.after });
  return next;
}
// Explicit demonstration fixture, never inferred from material name or claimed as a production recommendation.
export const materialExample = {
  id: 'mock-material-v1',
  name: 'Mock 材料张力示例 v1（未验证）',
  values: defaultRecipeTensions(),
};
export function preparationErrors(recipe: Recipe, snapshot?: Snapshot): string[] {
  const errors: string[] = [];
  if (!recipe.name.trim() || !recipe.material.trim() || !recipe.units.length)
    errors.push('名称、材料与参与色组不能为空');
  for (const key of ['thickness', 'width', 'circumference'] as const) {
    if (recipe[key] !== undefined && (!Number.isFinite(recipe[key]) || recipe[key]! <= 0))
      errors.push('膜厚、幅宽与版周须填写正数');
  }
  if (recipe.preparation?.pendingMaterial.length) errors.push('材料变化后，请复核全部四区段张力');
  try {
    validateProcess(recipe, snapshot);
  } catch (e) {
    errors.push((e as Error).message);
  }
  return errors;
}
