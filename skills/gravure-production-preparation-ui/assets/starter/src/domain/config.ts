import { defaultStructure } from './machineDefaults';
import { exportMenus, validateMenus, menuFor, type MenuConfiguration } from './menuConfiguration';
import { featureOrderFor, validateFeatureOrder } from './featureOrder';
import { compatibilityErrors, currentCompatibility, exportCompatibility, MOCK_OBJECT_DICTIONARY, type ConfigCompatibility } from './configCompatibility';
import { featuresFor, validateFeatures, type SelectableFeature, type FeatureId } from './features';
import { exportWorkflow, validateWorkflow, type WorkflowConfig } from './workflow';
import { type CustomPage, exportPages, validatePages } from "./pages";
import { type CanvasLayout, validateCanvas } from "./canvasLayout";
import {
  type ModuleSizes,
  validateModuleSizes,
  exportModuleSizes,
} from "./moduleSizes";
import {
  type Presentation,
  presentationFor,
  defaultPresentation,
  validatePresentation,
  validatePresentationBindings,
  type PresentationBindings,
} from "./presentation";
export const UNIT_COUNTS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
export type UnitCount = (typeof UNIT_COUNTS)[number];
export function parseUnitCount(input: string, supported: readonly number[] = UNIT_COUNTS): UnitCount {
  if (!/^\d+$/.test(input.trim()) || !UNIT_COUNTS.includes(Number(input) as UnitCount))
    throw new Error("请输入3–14的整数");
  const count = Number(input) as UnitCount;
  if (!supported.includes(count))
    throw new Error(`目标设备支持的安装色组数：${supported.join("、")}`);
  return count;
}
export type Axes = 1 | 2;
export type ModuleId = "registration" | "tension" | "alarms";
export interface Structure {
  units: UnitCount;
  unwind: Axes;
  rewind: Axes;
}
export interface Widget {
  id: string;
  type: "machine" | "summary";
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface HmiConfig {
  compatibility?: ConfigCompatibility;
  /** Local binding only; excluded from portable packages. */
  objectDictionaryVersion?: string;
  workflow?: WorkflowConfig;
  schemaVersion: 1 | 2;
  name: string;
  structure: Structure;
  modules: ModuleId[];
  /** Optional in legacy packages; missing means all previously available features remain on. */
  features?: SelectableFeature[];
  /** Optional for legacy layouts; ordering never changes feature availability. */
  featureOrder?: FeatureId[];
  menus?: MenuConfiguration;
  widgets: Widget[];
  presentation?: Presentation;
  /** Object bindings for preset presentation modules. Kept when targets disappear. */
  presentationBindings?: PresentationBindings;
  moduleHeights?: ModuleSizes;
  canvasLayout?: CanvasLayout;
  pages?: CustomPage[];
}
export interface Release {
  version: number;
  config: HmiConfig;
  time: string;
  actor: string;
}
export interface ConfigPackage {
  format: "gravure-hmi";
  schemaVersion: 1 | 2;
  status: "draft" | "published";
  version: number;
  config: HmiConfig;
}
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const DEFAULT_WIDGETS: Widget[] = [
  {
    id: "machine",
    type: "machine",
    title: "整机视图",
    x: 0,
    y: 0,
    width: 12,
    height: 10,
  },
];
export const defaultConfig = (): HmiConfig => ({
  compatibility: currentCompatibility(),
  objectDictionaryVersion: MOCK_OBJECT_DICTIONARY,
  schemaVersion: 1,
  name: "标准凹版印刷配置",
  structure: { ...defaultStructure },
  modules: ["registration", "tension", "alarms"],
  features: featuresFor({}),
  widgets: clone(DEFAULT_WIDGETS),
  presentation: defaultPresentation(),
});
export function validateConfig(value: unknown): string[] {
  const c = value as HmiConfig;
  if (!c || typeof c !== "object") return ["配置必须为对象"];
  const errors: string[] = [...compatibilityErrors(c), ...validateWorkflow(c.workflow), ...validateFeatures(c), ...validateFeatureOrder(c), ...validateMenus(c)];
  const presentationErrors = validatePresentation(c.presentation);
  errors.push(...presentationErrors);
  errors.push(...validatePresentationBindings(c.presentationBindings, c));
  if (!presentationErrors.length)
    errors.push(...validateModuleSizes(c), ...validateCanvas(c));
  if (![1, 2].includes(c.schemaVersion)) errors.push("不支持的配置版本");
  if (c.pages !== undefined && c.schemaVersion !== 2) errors.push("自定义页面需要配置版本2");
  errors.push(...validatePages(c));
  if (typeof c.name !== "string" || !c.name.trim() || c.name.length > 80)
    errors.push("配置名称须为 1–80 个字符");
  if (
    !c.structure ||
    !UNIT_COUNTS.includes(c.structure.units) ||
    ![1, 2].includes(c.structure.unwind) ||
    ![1, 2].includes(c.structure.rewind)
  )
    errors.push("仅支持 3–14 整数色组及单/双轴结构");
  if (
    !Array.isArray(c.modules) ||
    c.modules.some((m) => !["registration", "tension", "alarms"].includes(m)) ||
    new Set(c.modules).size !== c.modules.length
  )
    errors.push("功能模块无效");
  if (!Array.isArray(c.modules) || !c.modules.includes("alarms"))
    errors.push("基础报警能力不可关闭");
  if (!Array.isArray(c.widgets) || c.widgets.length < 1 || c.widgets.length > 2)
    return [...errors, "需保留一个整机组件（兼容旧逐色状态配置）"];
  if (c.widgets.some((w) => !w || typeof w !== "object"))
    return [...errors, "组件格式无效"];
  if (c.widgets.filter((w) => w.type === "machine").length !== 1)
    errors.push("需保留且仅保留一个整机组件");
  if (new Set(c.widgets.map((w) => w.id)).size !== c.widgets.length)
    errors.push("组件 ID 重复");
  for (const w of c.widgets) {
    if (w.type === "summary") continue; // Legacy region is no longer rendered.
    if (
      ![w.x, w.y, w.width, w.height].every(Number.isInteger) ||
      w.x < 0 ||
      w.y < 0 ||
      w.x + w.width > 12 ||
      w.y + w.height > 10
    )
      errors.push("组件越出 12 × 10 网格边界");
    if (
      !["machine", "summary"].includes(w.type) ||
      typeof w.title !== "string" ||
      !w.title.trim()
    )
      errors.push("组件类型或标题无效");
    if (w.width < 8 || w.height < (w.type === "machine" ? 5 : 2))
      errors.push("组件尺寸不足，无法保证信息可读");
  }
  return errors;
}
export function exportPackage(
  config: HmiConfig,
  status: ConfigPackage["status"],
  version: number,
): ConfigPackage {
  // Explicit allowlist: no machine identity, connection, recipe, credentials or live data.
  return {
    format: "gravure-hmi",
    schemaVersion: config.schemaVersion,
    status,
    version,
    config: {
      compatibility: exportCompatibility(config),
      schemaVersion: config.schemaVersion,
      pages: exportPages(config.pages),
      workflow: exportWorkflow(config.workflow),
      name: config.name,
      structure: {
        units: config.structure.units,
        unwind: config.structure.unwind,
        rewind: config.structure.rewind,
      },
      modules: [...config.modules],
      features: [...featuresFor(config)],
      menus: exportMenus(config),
      featureOrder: config.featureOrder === undefined ? undefined : featureOrderFor(config),
      moduleHeights: exportModuleSizes(config),
      canvasLayout: config.canvasLayout
        ? Object.fromEntries(
            Object.entries(config.canvasLayout).map(([id, r]) => [
              id,
              { x: r.x, y: r.y, width: r.width, height: r.height },
            ]),
          )
        : undefined,
      presentation: {
        metrics: [...presentationFor(config).metrics],
        reels: [...presentationFor(config).reels],
        details: [...presentationFor(config).details],
        shortcuts: config.menus?.shortcuts ? menuFor(config, 'shortcuts').filter(item => item.visible).map(item => item.id) : presentationFor(config).shortcuts,
      },
      presentationBindings: config.presentationBindings
        ? { ...config.presentationBindings }
        : undefined,
      widgets: config.widgets.map(
        ({ id, type, title, x, y, width, height }) => ({
          id,
          type,
          title,
          x,
          y,
          width,
          height,
        }),
      ),
    },
  };
}
export function importPackage(
  raw: unknown,
  target: Structure,
): { config: HmiConfig; differences: string[] } {
  const pack = raw as ConfigPackage;
  if (pack?.format !== "gravure-hmi" || ![1, 2].includes(pack.schemaVersion) || pack.schemaVersion !== pack.config?.schemaVersion)
    throw new Error("文件格式或版本不支持");
  // A portable package cannot supply a local object dictionary binding.
  const source = { ...pack.config, objectDictionaryVersion: undefined };
  const errors = validateConfig(source);
  if (errors.length) throw new Error(errors.join("；"));
  const config = exportPackage(source, "draft", 0).config;
  config.objectDictionaryVersion = MOCK_OBJECT_DICTIONARY;
  const differences: string[] = [];
  if (source.features === undefined) differences.push('旧配置迁移：保留现有可用功能；功能选择已写入新草稿');
  if (!source.compatibility) differences.push("旧配置迁移：补充当前 Mock 软件兼容范围、业务面板和资源版本；原文件不变");
  for (const key of ["units", "unwind", "rewind"] as const) {
    if (config.structure[key] !== target[key])
      differences.push(
        `${{ units: "色组数量", unwind: "放卷轴数", rewind: "收卷轴数" }[key]}：源 ${config.structure[key]} → 本机 ${target[key]}`,
      );
  }
  config.structure = clone(target);
  differences.push(...validatePresentationBindings(config.presentationBindings, config).map(error => `需处理：${error}`));
  differences.push(...validatePages(config).map(error => `需处理：${error}`));
  return { config, differences };
}
