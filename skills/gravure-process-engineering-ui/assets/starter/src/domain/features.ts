import type { HmiConfig, ModuleId } from './config';

// Business capabilities are distinct from the modules placed on an HMI page.
export const selectableFeatures = [
  'preparation',
  'statistics',
  'diagnostics',
  'help',
  'control-parameters',
  'maintenance',
] as const;
export type SelectableFeature = typeof selectableFeatures[number];
export type FeatureId = ModuleId | SelectableFeature;

export const featureNames: Record<FeatureId, string> = {
  registration: '套准监测',
  tension: '张力与卷材',
  alarms: '报警中心',
  preparation: '生产准备',
  statistics: '偏差统计',
  diagnostics: '设备诊断',
  help: '帮助与说明',
  'control-parameters': '控制参数',
  maintenance: '维护保养',
};

// Absence means a legacy configuration: retain every feature that was available
// before feature selection was introduced. A newly saved package is explicit.
export function featuresFor(config: Pick<HmiConfig, 'features'>): SelectableFeature[] {
  return config.features === undefined ? [...selectableFeatures] : config.features;
}

export function featureEnabled(config: Pick<HmiConfig, 'modules' | 'features'>, id: FeatureId): boolean {
  if (id === 'registration' || id === 'tension' || id === 'alarms') return config.modules.includes(id);
  if (id === 'statistics' && !config.modules.includes('registration')) return false;
  return featuresFor(config).includes(id);
}

// An unsupported selection must remain removable so an imported draft can be repaired.
export function canToggleFeature(
  config: Pick<HmiConfig, 'modules' | 'features'>,
  id: SelectableFeature,
  supported?: readonly SelectableFeature[],
): boolean {
  if (featuresFor(config).includes(id)) return true;
  return (id !== 'statistics' || config.modules.includes('registration')) &&
    (!supported || supported.includes(id));
}

export function validateFeatures(config: Pick<HmiConfig, 'features'>): string[] {
  if (config.features === undefined) return [];
  if (!Array.isArray(config.features) ||
      config.features.some((id) => !selectableFeatures.includes(id)) ||
      new Set(config.features).size !== config.features.length)
    return ['功能选择无效或重复'];
  return [];
}
