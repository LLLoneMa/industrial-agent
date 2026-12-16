import { globalMenus, shortcutIds } from './menuCatalog';
import type { HmiConfig } from "./config";
export const presentationCatalog = {
  metrics: [
    { id: "speed", label: "线速度" },
    { id: "length", label: "本卷计长" },
    { id: "registration", label: "套准最大偏差" },
    { id: "tension", label: "张力状态" },
    { id: "drying", label: "干燥 / 排风" },
  ],
  reels: [
    { id: "unwinder", label: "放卷摘要" },
    { id: "rewinder", label: "收卷摘要" },
  ],
  details: [
    { id: "diagram", label: "单元结构简图" },
    { id: "status", label: "关键状态" },
    { id: "more", label: "更多参数（只读）" },
    { id: "actions", label: "该色组的套准与检测入口" },
  ],
  shortcuts: shortcutIds.map(id => ({ id, label: globalMenus.find(item => item.id === id)!.label })),
} as const;
export type Presentation = {
  [K in keyof typeof presentationCatalog]: string[];
};
export type PresentationBindingId = `${keyof typeof presentationCatalog}:${string}`;
export type PresentationBindings = Partial<Record<PresentationBindingId, string>>;
export const defaultPresentation = (): Presentation => ({
  metrics: presentationCatalog.metrics.map((x) => x.id),
  reels: ["unwinder", "rewinder"],
  details: presentationCatalog.details.map((x) => x.id),
  shortcuts: ["registration", "tension", "alarms"],
});
export const defaultPresentationBindings = (): PresentationBindings => ({
  "metrics:speed": "machine",
  "metrics:length": "machine",
  "metrics:registration": "machine",
  "metrics:tension": "T1",
  "metrics:drying": "machine",
  "reels:unwinder": "unwinder",
  "reels:rewinder": "rewinder",
  "details:diagram": "selected",
  "details:status": "selected",
  "details:more": "selected",
  "details:actions": "selected",
  "shortcuts:config": "config",
  "shortcuts:editor": "editor",
  "shortcuts:versions": "versions",
  "shortcuts:registration": "machine",
  "shortcuts:tension": "machine",
  "shortcuts:alarms": "machine",
  "shortcuts:preparation": "machine",
  "shortcuts:engineering": "machine",
  "shortcuts:diagnostics": "machine",
  "shortcuts:settings": "machine",
  "shortcuts:records": "machine",
  "shortcuts:help": "machine",
});
export const presentationFor = (config: HmiConfig): Presentation =>
  config.presentation ?? { ...defaultPresentation(), shortcuts: ["config", "editor", "versions"] };
export const presentationBindingsFor = (config: HmiConfig): PresentationBindings => ({
  ...defaultPresentationBindings(),
  ...(config.presentationBindings ?? {}),
});
export function bindingTargetsFor(config: HmiConfig, id: PresentationBindingId): string[] {
  const [group, item] = id.split(":");
  const units = Array.from({ length: config.structure?.units ?? 0 }, (_, i) => `PU${i + 1}`);
  if (group === "metrics" && item === "registration") return ["machine", ...units];
  if (group === "metrics" && item === "tension") return ["T1", "T2", "T3", "T4"];
  if (group === "details") return ["selected"];
  if (group === "reels") return [item];
  if (group === "shortcuts") return ["config", "editor", "versions"].includes(item) ? [item] : ["machine"];
  return ["machine"];
}
export function validatePresentation(value: unknown): string[] {
  if (value === undefined) return [];
  if (!value || typeof value !== "object") return ["页面显示配置无效"];
  const config = value as Presentation;
  const errors: string[] = [];
  for (const key of Object.keys(
    presentationCatalog,
  ) as (keyof Presentation)[]) {
    const list = config[key];
    if (
      !Array.isArray(list) ||
      list.some(
        (id) => !presentationCatalog[key].some((item) => item.id === id),
      ) ||
      new Set(list).size !== list.length
    )
      errors.push(`${key} 显示项无效或重复`);
  }
  if (Array.isArray(config.shortcuts) && config.shortcuts.length > 3)
    errors.push("底部常用入口最多 3 个");
  return errors;
}
export function validatePresentationBindings(value: unknown, config: HmiConfig): string[] {
  if (value === undefined) return [];
  if (!value || typeof value !== "object" || Array.isArray(value)) return ["预设模块对象绑定无效"];
  const errors: string[] = [];
  for (const [id, target] of Object.entries(value as Record<string, unknown>)) {
    if (!(id in defaultPresentationBindings()) || typeof target !== "string" || !bindingTargetsFor(config, id as PresentationBindingId).includes(target)) {
      errors.push(`预设模块 ${id} 的对象绑定无效`);
    }
  }
  return errors;
}
export function presentationBindingShapeValid(value: unknown): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const known = defaultPresentationBindings();
  return Object.entries(value as Record<string, unknown>).every(([id, target]) => id in known && typeof target === "string");
}
