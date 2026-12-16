import type { HmiConfig } from './config';
import { menuCatalog, menuGroups, type MenuGroup } from './menuCatalog';
import { orderFeatureEntries } from './featureOrder';
import { presentationFor } from './presentation';

export interface MenuSelection {
  id: string;
  visible: boolean;
}
export type MenuConfiguration = Partial<Record<MenuGroup, MenuSelection[]>>;

export function menuFor(config: HmiConfig, group: MenuGroup): MenuSelection[] {
  const catalog = menuCatalog(config, group);
  const saved = config.menus?.[group];
  const known = new Set(catalog.map((item) => item.id));
  if (Array.isArray(saved)) {
    const entries = saved.filter((item) => known.has(item.id));
    return [
      ...entries.map((item) => ({ id: item.id, visible: item.visible })),
      ...catalog
        .filter((item) => !entries.some((entry) => entry.id === item.id))
        .map((item) => ({ id: item.id, visible: group !== 'shortcuts' })),
    ];
  }
  if (group === 'shortcuts') {
    const rawShortcuts = presentationFor(config).shortcuts;
    const selected = Array.isArray(rawShortcuts) ? rawShortcuts : [];
    return [
      ...selected.filter((id) => known.has(id)),
      ...catalog.map((item) => item.id).filter((id) => !selected.includes(id)),
    ].map((id) => ({ id, visible: selected.includes(id) }));
  }
  const ordered = ['navigation', 'more', 'settings'].includes(group)
    ? orderFeatureEntries(catalog, config, (item) =>
        group === 'settings' && item.id === 'parameters' ? 'control-parameters' : item.id
      )
    : catalog;
  return ordered.map((item) => ({ id: item.id, visible: true }));
}
/** Only menu rendering calls this. Explicit routes and business links retain their existing guards. */
export function visibleMenuItems<T>(
  config: HmiConfig,
  group: MenuGroup,
  items: readonly T[],
  id: (item: T) => string
): T[] {
  const byId = new Map(items.map((item) => [id(item), item]));
  return menuFor(config, group)
    .filter((entry) => entry.visible && byId.has(entry.id))
    .map((entry) => byId.get(entry.id)!);
}
export function editMenu(config: HmiConfig, group: MenuGroup, entries: MenuSelection[]): HmiConfig {
  const next = {
    ...config,
    menus: { ...config.menus, [group]: entries.map((item) => ({ ...item })) },
  };
  // Keep the legacy package field consistent for older consumers and import tooling.
  if (group === 'shortcuts')
    next.presentation = {
      ...presentationFor(config),
      shortcuts: entries.filter((item) => item.visible).map((item) => item.id),
    };
  return next;
}
export function menuProtection(config: HmiConfig, group: MenuGroup, id: string): string {
  const entries = menuFor(config, group);
  if (!entries.find((entry) => entry.id === id)?.visible) return '';
  if (id === 'config' && ['more', 'shortcuts'].includes(group)) {
    const other = group === 'more' ? 'shortcuts' : 'more';
    if (!menuFor(config, other).some((entry) => entry.id === 'config' && entry.visible))
      return '管理员至少保留一个本机配置入口';
  }
  return '';
}
export function exportMenus(config: HmiConfig): MenuConfiguration | undefined {
  if (config.menus === undefined) return undefined;
  return Object.fromEntries(
    menuGroups
      .filter((group) => config.menus?.[group] !== undefined)
      .map((group) => [group, menuFor(config, group)])
  );
}
export function validateMenus(config: HmiConfig): string[] {
  if (config.menus === undefined) return [];
  const raw = config.menus;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return ['菜单配置格式无效'];
  const errors: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!menuGroups.includes(key as MenuGroup) || !Array.isArray(value)) {
      errors.push('菜单分组无效');
      continue;
    }
    const known = menuCatalog(config, key as MenuGroup).map((item) => item.id);
    if (
      value.some(
        (item) =>
          !item ||
          typeof item !== 'object' ||
          typeof item.visible !== 'boolean' ||
          !known.includes(item.id)
      ) ||
      new Set(value.map((item) => item?.id)).size !== value.length
    )
      errors.push('菜单条目无效、重复或页面已不存在');
  }
  if (errors.length) return [...new Set(errors)];
  if (menuFor(config, 'shortcuts').filter((item) => item.visible).length > 3)
    errors.push('底部常用入口最多 3 个');
  if (
    !['more', 'shortcuts'].some((group) =>
      menuFor(config, group as MenuGroup).some((item) => item.id === 'config' && item.visible)
    )
  )
    errors.push('管理员至少保留一个本机配置入口');
  return errors;
}
