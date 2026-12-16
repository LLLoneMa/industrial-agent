import { clone, type HmiConfig } from "./config";
import {
  moduleHeight,
  moduleSizeCatalog,
  type SizedModule,
} from "./moduleSizes";
import { presentationFor } from "./presentation";
import { featureEnabled } from "./features";
export interface ModuleRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type CanvasLayout = Partial<Record<SizedModule, ModuleRect>>;
export const CANVAS_WIDTH = 1800;
export const CANVAS_HEIGHT = 800;
export function visibleModules(config: HmiConfig): SizedModule[] {
  const p = presentationFor(config);
  return [...p.metrics, "machine", ...p.reels] as SizedModule[];
}
export function defaultRect(id: SizedModule): ModuleRect {
  return {
    x: 0,
    y: 0,
    width:
      id === "machine"
        ? 1800
        : ["unwinder", "rewinder"].includes(id)
          ? 890
          : 340,
    height: moduleSizeCatalog.find((m) => m.id === id)!.defaultHeight,
  };
}
export function layoutFor(config: HmiConfig): CanvasLayout {
  if (config.canvasLayout) return config.canvasLayout;
  const p = presentationFor(config);
  const result: CanvasLayout = {};
  let y = 0;
  for (const id of p.metrics as SizedModule[]) {
    const width = (1800 - (p.metrics.length - 1) * 18) / p.metrics.length;
    result[id] = {
      x: p.metrics.indexOf(id) * (width + 18),
      y: 0,
      width,
      height: moduleHeight(config, id),
    };
    y = Math.max(y, moduleHeight(config, id) + 18);
  }
  result.machine = {
    x: 0,
    y,
    width: 1800,
    height: moduleHeight(config, "machine"),
  };
  y += moduleHeight(config, "machine") + 18;
  for (const id of p.reels as SizedModule[]) {
    const width = (1800 - (p.reels.length - 1) * 18) / p.reels.length;
    result[id] = {
      x: p.reels.indexOf(id) * (width + 18),
      y,
      width,
      height: moduleHeight(config, id),
    };
  }
  return result;
}
export function overlap(a: ModuleRect, b: ModuleRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function moduleAvailable(config: HmiConfig, id: string): boolean {
  if (["registration", "tension"].includes(id)) return config.modules.includes(id as "registration" | "tension");
  if (id === "diagnostics" || id === "help") return featureEnabled(config, id);
  return true;
}

/** Shared by content checkboxes and the canvas. Never retain removed rectangles. */
export function setModuleVisible(config: HmiConfig, id: SizedModule, enabled: boolean): HmiConfig {
  if (id === "machine" || (enabled && !moduleAvailable(config, id))) return clone(config);
  const next = clone(config);
  next.presentation = clone(presentationFor(config));
  next.canvasLayout = clone(layoutFor(config));
  const key = ["unwinder", "rewinder"].includes(id) ? "reels" : "metrics";
  const list = next.presentation[key];
  if (!enabled) {
    list.splice(0, list.length, ...list.filter((item) => item !== id));
    delete next.canvasLayout[id];
    if (next.moduleHeights) delete next.moduleHeights[id];
    return next;
  }
  if (list.includes(id) && next.canvasLayout[id]) return next;
  if (!list.includes(id)) list.push(id);
  delete next.canvasLayout[id];
  const rect = defaultRect(id);
  const occupied = visibleModules(next).flatMap((other) =>
    next.canvasLayout![other] ? [next.canvasLayout![other]!] : []);
  // Exact module edges are candidates too: legacy automatic layouts use 18 px gaps.
  const xs = [...new Set([0, ...occupied.map((r) => r.x + r.width)])].sort((a, b) => a - b);
  const ys = [...new Set([0, ...occupied.map((r) => r.y + r.height)])].sort((a, b) => a - b);
  for (const y of ys) for (const x of xs) {
    const candidate = { ...rect, x, y };
    if (x + rect.width <= CANVAS_WIDTH && y + rect.height <= CANVAS_HEIGHT &&
        occupied.every((r) => !overlap(r, candidate))) {
      next.canvasLayout[id] = candidate;
      return next;
    }
  }
  // The selected type remains explicit pending placement and blocks preview/publish.
  return next;
}
export function validateCanvas(config: HmiConfig): string[] {
  if (config.canvasLayout === undefined) return [];
  const map = config.canvasLayout;
  if (!map || typeof map !== "object" || Array.isArray(map))
    return ["页面布局格式无效"];
  const errors: string[] = [];
  for (const [id, r] of Object.entries(map)) {
    const catalog = moduleSizeCatalog.find((m) => m.id === id);
    if (
      !catalog ||
      !r ||
      ![r.x, r.y, r.width, r.height].every(Number.isFinite)
    ) {
      errors.push("页面模块布局无效");
      continue;
    }
    const minWidth =
      id === "machine"
        ? 800
        : ["unwinder", "rewinder"].includes(id)
          ? 420
          : 260;
    if (
      r.x < 0 ||
      r.y < 0 ||
      r.x + r.width > 1800.01 ||
      r.y + r.height > 800.01 ||
      r.width < minWidth ||
      r.height < catalog.min
    )
      errors.push(`${catalog.label}超出画布或尺寸过小`);
  }
  const ids = visibleModules(config);
  ids.forEach((id, i) => {
    if (!map[id])
      errors.push(`${moduleSizeCatalog.find((m) => m.id === id)!.label}待放置`);
    else
      ids.slice(i + 1).forEach((other) => {
        if (map[other] && overlap(map[id]!, map[other]!))
          errors.push("模块重叠，请移动到空白区域");
      });
  });
  return [...new Set(errors)];
}
