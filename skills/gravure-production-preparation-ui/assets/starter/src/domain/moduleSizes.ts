import type { HmiConfig } from "./config";
import { presentationFor } from "./presentation";
export const moduleSizeCatalog = [
  { id: "speed", label: "线速度", defaultHeight: 136, min: 128, max: 240 },
  { id: "length", label: "本卷计长", defaultHeight: 136, min: 128, max: 240 },
  {
    id: "registration",
    label: "套准最大偏差",
    defaultHeight: 136,
    min: 128,
    max: 240,
  },
  { id: "tension", label: "张力状态", defaultHeight: 136, min: 128, max: 240 },
  {
    id: "drying",
    label: "干燥 / 排风",
    defaultHeight: 136,
    min: 128,
    max: 240,
  },
  {
    id: "machine",
    label: "3D 整机区域",
    defaultHeight: 400,
    min: 260,
    max: 560,
  },
  { id: "unwinder", label: "放卷摘要", defaultHeight: 200, min: 200, max: 320 },
  { id: "rewinder", label: "收卷摘要", defaultHeight: 208, min: 200, max: 320 },
] as const;
export type SizedModule = (typeof moduleSizeCatalog)[number]["id"];
export type ModuleSizes = Partial<Record<SizedModule, number>>;
export function moduleHeight(config: HmiConfig, id: SizedModule): number {
  return (
    config.moduleHeights?.[id] ??
    moduleSizeCatalog.find((item) => item.id === id)!.defaultHeight
  );
}
export function overviewHeight(config: HmiConfig): number {
  const shown = presentationFor(config);
  const metrics = shown.metrics.length
    ? Math.max(
        ...shown.metrics.map((id) => moduleHeight(config, id as SizedModule)),
      ) + 18
    : 0;
  const reels = shown.reels.length
    ? Math.max(
        ...shown.reels.map((id) => moduleHeight(config, id as SizedModule)),
      ) + 18
    : 0;
  return metrics + moduleHeight(config, "machine") + reels;
}
export function validateModuleSizes(config: HmiConfig): string[] {
  const sizes = config.moduleHeights;
  if (
    sizes !== undefined &&
    (!sizes || typeof sizes !== "object" || Array.isArray(sizes))
  )
    return ["模块高度配置无效"];
  const errors: string[] = [];
  for (const [id, height] of Object.entries(sizes ?? {})) {
    const item = moduleSizeCatalog.find((item) => item.id === id);
    if (
      !item ||
      !Number.isInteger(height) ||
      height < item.min ||
      height > item.max
    )
      errors.push(
        `${item?.label ?? id}高度无效${item ? `，允许 ${item.min}–${item.max} px` : ""}`,
      );
  }
  if (!config.canvasLayout && !errors.length && overviewHeight(config) > 800)
    errors.push(
      "总览模块超出 800 px 可用高度，请减小模块高度或隐藏不需要的摘要",
    );
  return errors;
}
export function exportModuleSizes(config: HmiConfig): ModuleSizes | undefined {
  if (config.moduleHeights === undefined) return undefined;
  return Object.fromEntries(
    moduleSizeCatalog
      .filter((item) => config.moduleHeights?.[item.id] !== undefined)
      .map((item) => [item.id, config.moduleHeights![item.id]]),
  );
}
