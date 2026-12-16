import type { HmiConfig } from './config';
import { featureEnabled, type FeatureId } from './features';
import type { DeviceProfile } from './services';
import type { DeepReadonly } from 'vue';

export const menuGroups = [
  'navigation',
  'shortcuts',
  'more',
  'registration',
  'settings',
  'diagnostics',
  'preparation',
  'engineering',
  'dashboard',
] as const;
export type MenuGroup = (typeof menuGroups)[number];
export interface MenuItem {
  id: string;
  label: string;
  feature?: FeatureId;
  access?: 'admin' | 'engineering';
}
export const globalMenus: readonly MenuItem[] = [
  { id: 'overview', label: '整机总览' },
  { id: 'printing-dashboard', label: '看板 · 版本1' },
  { id: 'diagnostics', label: '设备诊断', feature: 'diagnostics' },
  { id: 'settings', label: '设置与维护' },
  { id: 'records', label: '操作记录', access: 'admin' },
  { id: 'preparation', label: '生产准备' },
  { id: 'engineering', label: '工艺调试', access: 'engineering' },
  { id: 'config', label: '本机配置', access: 'admin' },
  { id: 'editor', label: '页面编辑', access: 'admin' },
  { id: 'versions', label: '版本记录', access: 'admin' },
  { id: 'registration', label: '套准监测', feature: 'registration' },
  { id: 'tension', label: '张力与卷材', feature: 'tension' },
  { id: 'alarms', label: '报警中心' },
  { id: 'help', label: '帮助与说明', feature: 'help' },
];
export const shortcutIds = [
  'config',
  'editor',
  'versions',
  'registration',
  'tension',
  'alarms',
  'preparation',
  'engineering',
  'diagnostics',
  'settings',
  'records',
  'help',
] as const;
const byId = (ids: readonly string[]) =>
  ids.map((id) => globalMenus.find((item) => item.id === id)!);
export const childMenus: Record<
  Exclude<MenuGroup, 'navigation' | 'shortcuts' | 'more'>,
  readonly MenuItem[]
> = {
  registration: [
    { id: 'current', label: '当前偏差' },
    { id: 'history', label: '历史曲线' },
    { id: 'statistics', label: '偏差统计', feature: 'statistics' },
  ],
  settings: [
    { id: 'parameters', label: '控制参数', feature: 'control-parameters', access: 'admin' },
    { id: 'maintenance', label: '维护保养', feature: 'maintenance' },
    { id: 'users', label: '用户管理', access: 'admin' },
    { id: 'system', label: '系统设置', access: 'admin' },
    { id: 'health', label: '设备健康' },
    { id: 'backups', label: '备份与恢复', access: 'admin' },
    { id: 'screen', label: '屏幕测试' },
  ],
  diagnostics: [
    { id: 'drive', label: '驱动状态' },
    { id: 'trends', label: '诊断趋势' },
    { id: 'io', label: 'IO与内部变量' },
    { id: 'faults', label: '故障查询' },
  ],
  preparation: [
    { id: 'recipe', label: '工艺与配方', feature: 'preparation' },
    { id: 'quality', label: '色组准备检查', feature: 'preparation' },
    { id: 'reels', label: '卷材与张力', feature: 'preparation' },
    { id: 'production', label: '启动与运行' },
  ],
  engineering: [
    { id: 'quality', label: '色组微调与反馈' },
    { id: 'registration', label: '检测与套色' },
    { id: 'phase', label: '相位与预对版' },
    { id: 'coating', label: '涂布' },
  ],
  dashboard: [
    { id: '1', label: '版本1' },
    { id: '2', label: '版本2' },
    { id: '3', label: '版本3' },
    { id: '4', label: '版本4' },
    { id: '5', label: '版本5' },
  ],
};
export const menuGroupLabels: Record<MenuGroup, string> = {
  navigation: '页面导航',
  shortcuts: '快捷操作',
  more: '更多菜单',
  registration: '套准监测',
  settings: '设置与维护',
  diagnostics: '设备诊断',
  preparation: '生产准备',
  engineering: '工艺调试',
  dashboard: '看板版本',
};
export function menuCatalog(config: Pick<HmiConfig, 'pages'>, group: MenuGroup): MenuItem[] {
  if (group === 'navigation') return byId(['overview', 'registration', 'tension']);
  if (group === 'shortcuts') return byId(shortcutIds);
  if (group === 'more')
    return [
      ...globalMenus.filter((item) => item.id !== 'help'),
      ...(Array.isArray(config.pages)
        ? config.pages.filter((page) => page && typeof page.id === 'string')
        : []
      ).map((page) => ({ id: `custom:${page.id}`, label: page.name })),
      globalMenus.find((item) => item.id === 'help')!,
    ];
  return [...childMenus[group]];
}
export function menuLabel(config: HmiConfig, item: MenuItem): string {
  return item.id === 'preparation' && !featureEnabled(config, 'preparation')
    ? '生产运行与停机'
    : item.label;
}
/** Availability describes existing capabilities; visibility never grants access. */
export function menuUnavailableReason(
  config: HmiConfig,
  group: MenuGroup,
  item: MenuItem,
  device?: DeepReadonly<DeviceProfile>
): string {
  const feature =
    item.feature ??
    (group === 'diagnostics'
      ? 'diagnostics'
      : group === 'registration'
        ? 'registration'
        : undefined);
  if (!feature) return '';
  if (device) {
    const supported = ['registration', 'tension', 'alarms'].includes(feature)
      ? device.capabilities.modules
      : device.capabilities.features;
    if (supported && !(supported as readonly string[]).includes(feature)) return '设备不支持';
  }
  return featureEnabled(config, feature) ? '' : '功能未开放';
}
