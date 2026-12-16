import type { HmiConfig } from './config';
import type { ModuleRect } from './canvasLayout';
import { overlap } from './canvasLayout';
import { featureEnabled } from './features';

export type ComponentKind = 'number' | 'status' | 'parameter' | 'action' | 'trend' | 'registration-curve' | 'alarms' | 'unit-panel' | 'tension-panel' | 'recipe-panel' | 'lock-panel' | 'phase-panel';
export type Metric = 'speed' | 'length' | 'deviation' | 'tension';
export interface PageComponent {
  id: string;
  kind: ComponentKind;
  title: string;
  fontSize: number;
  target: string;
  metric: Metric;
  rect?: ModuleRect;
}
export interface CustomPage { id: string; name: string; components: PageComponent[] }
export interface PageIssue { pageId: string; componentId?: string; message: string }
export const componentCatalog: { kind: ComponentKind; name: string; width: number; height: number; minWidth: number; minHeight: number }[] = [
  { kind: 'recipe-panel', name: '配方应用面板', width: 1700, height: 740, minWidth: 1200, minHeight: 640 },
  { kind: 'lock-panel', name: '锁标与检测窗面板', width: 1700, height: 740, minWidth: 1200, minHeight: 640 },
  { kind: 'phase-panel', name: '相位与预对版面板', width: 1700, height: 740, minWidth: 1200, minHeight: 640 },
  { kind: 'number', name: '数值', width: 340, height: 180, minWidth: 280, minHeight: 160 },
  { kind: 'status', name: '状态', width: 340, height: 180, minWidth: 280, minHeight: 160 },
  { kind: 'parameter', name: '张力参数输入', width: 540, height: 440, minWidth: 500, minHeight: 400 },
  { kind: 'action', name: '查看对象按钮', width: 340, height: 180, minWidth: 280, minHeight: 160 },
  { kind: 'trend', name: '张力历史趋势', width: 720, height: 320, minWidth: 500, minHeight: 280 },
  { kind: 'registration-curve', name: '套准曲线', width: 720, height: 320, minWidth: 500, minHeight: 280 },
  { kind: 'alarms', name: '报警列表', width: 720, height: 400, minWidth: 500, minHeight: 300 },
  { kind: 'unit-panel', name: '印刷单元面板', width: 540, height: 440, minWidth: 500, minHeight: 400 },
  { kind: 'tension-panel', name: '张力操作面板', width: 600, height: 560, minWidth: 540, minHeight: 500 },
];
export const componentDefinition = (kind: ComponentKind) => componentCatalog.find(c => c.kind === kind)!;
export const tensionIndex = (target: string) => /^T[1234]$/.test(target) ? Number(target.slice(1)) - 1 : -1;
export function bindingTargets(config: HmiConfig, kind: ComponentKind, metric: Metric): string[] {
  const count = config.structure?.units;
  const units = Array.from({ length: Number.isInteger(count) && count >= 3 && count <= 14 ? count : 0 }, (_, i) => `PU${i + 1}`);
  if (['parameter', 'trend', 'tension-panel'].includes(kind) || (kind === 'number' && metric === 'tension')) return ['T1', 'T2', 'T3', 'T4'];
  if (kind === 'recipe-panel' || kind === 'phase-panel') return ['machine'];
  if (kind === 'lock-panel') return units;
  if (kind === 'registration-curve') return units;
  if (kind === 'unit-panel' || (kind === 'number' && metric === 'deviation')) return units;
  if (kind === 'number') return ['machine'];
  return kind === 'action' ? ['machine', ...units, 'T1', 'T2', 'T3', 'T4'] : ['machine', ...units];
}
export function bindingError(config: HmiConfig, c: PageComponent): string {
  if (c.kind === 'recipe-panel' && !featureEnabled(config, 'preparation')) return '生产准备功能未启用';
  if (['recipe-panel', 'phase-panel'].includes(c.kind) && c.metric !== 'speed') return '整机业务面板字段不兼容';
  if (c.kind === 'lock-panel' && c.metric !== 'deviation') return '锁标面板字段不兼容';
  if (c.kind === 'unit-panel' && c.metric !== 'deviation') return '单元面板字段不兼容';
  if (['parameter', 'trend', 'tension-panel'].includes(c.kind) && c.metric !== 'tension') return '张力组件字段不兼容';
  if (c.kind === 'registration-curve' && c.metric !== 'deviation') return '套准曲线字段不兼容';
  if (!bindingTargets(config, c.kind, c.metric).includes(c.target)) return '关联对象不存在或类型不兼容';
  if ((['parameter', 'trend', 'tension-panel'].includes(c.kind) || (c.kind === 'number' && c.metric === 'tension') || (c.kind === 'action' && tensionIndex(c.target) >= 0)) && !(Array.isArray(config.modules) && config.modules.includes('tension'))) return '张力功能未启用';
  if ((['unit-panel', 'lock-panel', 'phase-panel'].includes(c.kind) || c.kind === 'registration-curve' || (c.kind === 'number' && c.metric === 'deviation')) && !(Array.isArray(config.modules) && config.modules.includes('registration'))) return '套准功能未启用';
  return '';
}
/** Components that were valid before a module change and become invalid after it. */
export function componentsAffectedByModule(config: HmiConfig, next: HmiConfig): { page: CustomPage; component: PageComponent }[] {
  const affected: { page: CustomPage; component: PageComponent }[] = [];
  for (const page of config.pages ?? []) for (const component of page.components) {
    if (!bindingError(config, component) && bindingError(next, component)) affected.push({ page, component });
  }
  return affected;
}
const validId = (id: unknown, prefix: string) => typeof id === 'string' && new RegExp(`^${prefix}-[a-z0-9-]{1,80}$`).test(id);
/** Shape validation is distinct from repairable draft layout and reference issues. */
export function pageShapeErrors(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return ['自定义页面格式无效或超过20页'];
  const ids = new Set<string>();
  for (const page of value) {
    if (!page || !validId(page.id, 'page') || ids.has(page.id) || typeof page.name !== 'string' || page.name.length > 40 || !Array.isArray(page.components) || page.components.length > 32) return ['页面格式无效、身份重复或超出页面容量'];
    ids.add(page.id);
    for (const c of page.components) {
      if (!c || !validId(c.id, 'widget') || ids.has(c.id) || !componentCatalog.some(d => d.kind === c.kind) || typeof c.title !== 'string' || c.title.length > 60 || !Number.isFinite(c.fontSize) || typeof c.target !== 'string' || !['speed', 'length', 'deviation', 'tension'].includes(c.metric) || (c.rect !== undefined && (!c.rect || ![c.rect.x, c.rect.y, c.rect.width, c.rect.height].every(Number.isFinite)))) return ['组件格式无效或身份重复'];
      ids.add(c.id);
    }
  }
  return [];
}
export function pageIssues(config: HmiConfig): PageIssue[] {
  if (pageShapeErrors(config.pages).length) return [];
  const result: PageIssue[] = [];
  const names = new Set<string>();
  for (const page of config.pages ?? []) {
    if (!page.name.trim() || names.has(page.name.trim())) result.push({ pageId: page.id, message: '页面名称不能为空或重复' });
    names.add(page.name.trim());
    for (const c of page.components) {
      const add = (message: string) => result.push({ pageId: page.id, componentId: c.id, message });
      if (!c.title.trim()) add('组件标题不能为空');
      if (!Number.isInteger(c.fontSize) || c.fontSize < 14 || c.fontSize > 32) add('字号须为14–32整数');
      const error = bindingError(config, c); if (error) add(error);
      if (!c.rect) { add('组件待放置'); continue; }
      const r = c.rect, d = componentDefinition(c.kind);
      if (r.x < 0 || r.y < 0 || r.x + r.width > 1800 || r.y + r.height > 800 || r.width < d.minWidth || r.height < d.minHeight) add('组件越界或尺寸不足');
      if (page.components.some(other => other.id !== c.id && other.rect && overlap(r, other.rect))) add('组件重叠');
    }
  }
  return result;
}
export function validatePages(config: HmiConfig): string[] {
  const shape = pageShapeErrors(config.pages);
  if (shape.length) return shape;
  return pageIssues(config).map(i => {
    const page = config.pages!.find(p => p.id === i.pageId)!;
    const c = page.components.find(c => c.id === i.componentId);
    return `${page.name || '未命名页面'}${c ? ` / ${c.title || c.id}（${c.target}）` : ''}：${i.message}`;
  });
}
/** Validate only the moved component so unrelated draft errors can be repaired separately. */
export function canPlaceComponent(page: CustomPage, id: string, rect: ModuleRect): boolean {
  const component = page.components.find(c => c.id === id);
  if (!component) return false;
  const d = componentDefinition(component.kind);
  return [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
    && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 1800 && rect.y + rect.height <= 800
    && rect.width >= d.minWidth && rect.height >= d.minHeight
    && page.components.every(other => other.id === id || !other.rect || !overlap(rect, other.rect));
}
export function emptyPosition(page: CustomPage, width: number, height: number, except?: string): ModuleRect | undefined {
  const rects = page.components.filter(c => c.id !== except && c.rect).map(c => c.rect!);
  for (let y = 0; y + height <= 800; y += 20) for (let x = 0; x + width <= 1800; x += 20) {
    const r = { x, y, width, height };
    if (rects.every(other => !overlap(r, other))) return r;
  }
}
export function newComponent(page: CustomPage, kind: ComponentKind, id: string): PageComponent {
  const d = componentDefinition(kind);
  const tension = ['parameter', 'trend', 'tension-panel'].includes(kind);
  const registration = kind === 'registration-curve' || kind === 'unit-panel' || kind === 'lock-panel';
  return { id, kind, title: d.name, fontSize: 18, target: tension ? 'T1' : registration ? 'PU1' : 'machine', metric: tension ? 'tension' : registration ? 'deviation' : 'speed', rect: emptyPosition(page, d.width, d.height) };
}
export function exportPages(pages: CustomPage[] | undefined): CustomPage[] | undefined {
  return pages?.map(({ id, name, components }) => ({ id, name, components: components.map(({ id, kind, title, fontSize, target, metric, rect }) => ({ id, kind, title, fontSize, target, metric, rect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : undefined })) }));
}
