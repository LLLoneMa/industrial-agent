import type { HmiConfig } from './config';
import { selectableFeatures, type FeatureId } from './features';

export const defaultFeatureOrder: readonly FeatureId[] = ['registration', 'tension', 'alarms', ...selectableFeatures];

export function featureOrderFor(config: Pick<HmiConfig, 'featureOrder'>): FeatureId[] {
  const saved = Array.isArray(config.featureOrder) ? config.featureOrder : [];
  return [...new Set([...saved.filter(id => defaultFeatureOrder.includes(id)), ...defaultFeatureOrder])];
}

export function validateFeatureOrder(config: Pick<HmiConfig, 'featureOrder'>): string[] {
  const order = config.featureOrder;
  if (order === undefined) return [];
  return !Array.isArray(order) || order.some(id => !defaultFeatureOrder.includes(id)) || new Set(order).size !== order.length
    ? ['菜单顺序包含未知或重复功能'] : [];
}

/** Sort only existing feature slots; fixed entries and permissions stay intact.
 * Missing order preserves legacy navigation exactly until the user reorders it.
 */
export function orderFeatureEntries<T>(items: readonly T[], config: Pick<HmiConfig, 'featureOrder'>, id: (item: T) => string): T[] {
  if (config.featureOrder === undefined) return [...items];
  const order = featureOrderFor(config);
  const isFeature = (item: T) => order.includes(id(item) as FeatureId);
  const sorted = items.filter(isFeature).sort((a, b) => order.indexOf(id(a) as FeatureId) - order.indexOf(id(b) as FeatureId));
  let index = 0;
  return items.map(item => isFeature(item) ? sorted[index++]! : item);
}
