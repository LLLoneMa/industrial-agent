import type { HmiConfig } from './config';

/** Mock format contract, independent of the customer's configuration release number. */
export const MOCK_SOFTWARE_VERSION = '0.1.0';
export const MOCK_OBJECT_DICTIONARY = 'gravure-mock-v1';
export interface ConfigCompatibility {
  software: { min: string; maxExclusive: string };
  panels: Record<string, number>;
  resources: Record<string, number>;
}
// Resolve after module initialization: pages -> canvasLayout -> config forms a cycle.
const panelVersions = (): Record<string, number> => Object.fromEntries(
  ['machine', 'summary', 'registration', 'tension', 'alarms', 'number', 'status', 'parameter', 'action', 'trend', 'registration-curve', 'unit-panel', 'tension-panel', 'recipe-panel', 'lock-panel', 'phase-panel'].map(k => [k, 1]),
);
const resourceVersions: Record<string, number> = { 'machine-graphics': 1, themes: 1 };
export function currentCompatibility(): ConfigCompatibility {
  return {
    software: { min: MOCK_SOFTWARE_VERSION, maxExclusive: '0.2.0' },
    panels: panelVersions(),
    resources: { ...resourceVersions },
  };
}
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const version = (value: unknown): number[] | null =>
  typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value) && value.split('.').every(n => Number.isSafeInteger(Number(n)))
    ? value.split('.').map(Number) : null;
function compare(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1;
  return 0;
}
export function compatibilityErrors(config: HmiConfig): string[] {
  const errors: string[] = [];
  if (config.objectDictionaryVersion !== undefined && config.objectDictionaryVersion !== MOCK_OBJECT_DICTIONARY)
    errors.push('本机对象字典版本不兼容');
  const value = config.compatibility;
  // Legacy schema 1/2 is supported; importing it produces an explicit migration diff.
  if (value === undefined) return errors;
  if (!record(value) || !record(value.software) || !record(value.panels) || !record(value.resources))
    return [...errors, '配置兼容信息格式无效'];
  const min = version(value.software.min), max = version(value.software.maxExclusive);
  const current = version(MOCK_SOFTWARE_VERSION)!;
  if (!min || !max || compare(min, max) >= 0)
    errors.push('软件兼容范围无效');
  else if (compare(current, min) < 0 || compare(current, max) >= 0)
    errors.push(`软件版本不兼容：当前 ${MOCK_SOFTWARE_VERSION}，需要 ${value.software.min} ≤ 版本 < ${value.software.maxExclusive}`);
  for (const [label, declared, supported] of [
    ['业务面板', value.panels, panelVersions()], ['资源', value.resources, resourceVersions],
  ] as const) {
    for (const [key, revision] of Object.entries(declared))
      if (!Object.prototype.hasOwnProperty.call(supported, key) || revision !== supported[key]) errors.push(`${label}版本不支持：${key}@${String(revision)}`);
  }
  const used = new Set<string>([
    ...(Array.isArray(config.widgets) ? config.widgets.map(w => w?.type) : []),
    ...(Array.isArray(config.modules) ? config.modules : []),
    ...(Array.isArray(config.pages) ? config.pages.flatMap(p => Array.isArray(p?.components) ? p.components.map(c => c?.kind) : []) : []),
  ]);
  for (const kind of used) if (!Object.prototype.hasOwnProperty.call(value.panels, kind)) errors.push(`缺少业务面板版本：${kind}`);
  for (const key of Object.keys(resourceVersions)) if (!Object.prototype.hasOwnProperty.call(value.resources, key)) errors.push(`缺少资源版本：${key}`);
  return errors;
}
export function exportCompatibility(config: HmiConfig): ConfigCompatibility {
  const errors = compatibilityErrors(config);
  if (errors.length) throw new Error(errors.join('；'));
  const value = config.compatibility ?? currentCompatibility();
  return {
    software: { min: value.software.min, maxExclusive: value.software.maxExclusive },
    panels: { ...value.panels }, resources: { ...value.resources },
  };
}
