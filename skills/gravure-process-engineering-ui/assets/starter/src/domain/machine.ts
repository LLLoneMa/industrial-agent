import type { Structure } from "./config";
export type Quality = "pending" | "valid" | "stale" | "invalid";
export type Scenario =
  | "stopped"
  | "running"
  | "deviation"
  | "offline"
  | "pending"
  | "invalid"
  | "partial";
export interface UnitState {
  signalReason?: string;
  id: string;
  color: string;
  colorName: string;
  deviation: number | null;
  horizontalDeviation?: number | null;
  participating?: boolean;
  alarm: boolean;
  deviationAlarm?: boolean;
  reference: boolean;
}
export interface Snapshot {
  source: "mock" | "device";
  fieldQuality?: { tension: Quality };
  updatedAt: number;
  quality: Quality;
  running: boolean;
  speed: number;
  targetSpeed: number;
  motion?: {status: 'accelerating' | 'decelerating' | 'steady' | 'stopped'; remainingSeconds: number};
  length: number;
  units: UnitState[];
  tension: number[];
}
export interface MachineAdapter {
  snapshot(structure: Structure): Snapshot;
  dispose(): void;
}
const colors = [
  "#18a9c7",
  "#df5599",
  "#edbd35",
  "#424e5b",
  "#ed785e",
  "#53ae8f",
  "#607cda",
  "#b278ce",
  "#c79869",
  "#7e9baa",
];
const names = [
  "青",
  "品红",
  "黄",
  "黑",
  "橙红",
  "绿",
  "蓝",
  "紫",
  "棕",
  "专色灰",
];
export class MockMachineAdapter implements MachineAdapter {
  scenario: Scenario = "stopped";
  private tick = 0;
  private productionSpeed: number | undefined;
  private ramp?: {from: number; to: number; start: number; duration: number};
  private actualSpeed?: number;
  setProductionSpeed(value: number | undefined, seconds = 0) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || !Number.isFinite(seconds) || seconds < 0)) throw new Error('速度或运动时间无效');
    const from = this.currentSpeed();
    this.productionSpeed = value;
    this.ramp = value !== undefined && seconds > 0 && from !== value ? {from, to:value, start:Date.now(), duration:seconds*1000} : undefined;
    this.actualSpeed = this.ramp ? from : value;
  }
  private currentSpeed() {
    if (this.ramp) {
      const progress=Math.max(0,Math.min(1,(Date.now()-this.ramp.start)/this.ramp.duration));
      this.actualSpeed=this.ramp.from+(this.ramp.to-this.ramp.from)*progress;
      if (progress===1) this.ramp=undefined;
    }
    return this.actualSpeed ?? (['running','deviation'].includes(this.scenario) ? 120 : 0);
  }
  private sampledAt = Date.now();
  private targets = [120, 85, 90, 100];
  setTension(index: number, value: number) {
    this.targets[index] = value;
  }
  tensionTargets() {
    return [...this.targets];
  }
  private length = 12840;
  private last: Snapshot | undefined;
  advance() {
    if (!["offline", "pending", "invalid"].includes(this.scenario)) {
      this.sampledAt = Date.now();
      // Keep communication fresh while stopped; production noise follows actual motion.
      if (this.currentSpeed() > 0) {
        this.tick++;
        this.length++;
      }
    }
  }
  snapshot(structure: Structure): Snapshot {
    const stale = ["offline", "pending", "invalid"].includes(this.scenario);
    const quality: Quality =
      this.scenario === "pending"
        ? "pending"
        : this.scenario === "invalid"
          ? "invalid"
          : stale
            ? "stale"
            : "valid";
    const actual = stale ? (this.last?.speed ?? 0) : this.currentSpeed();
    const running = this.productionSpeed !== undefined ? actual > 0 || this.productionSpeed > 0 : ["running", "deviation"].includes(this.scenario);
    const sample: Snapshot = {
      source: "mock",
      updatedAt: stale
        ? (this.last?.updatedAt ?? this.sampledAt)
        : this.sampledAt,
      quality,
      fieldQuality: {
        tension: this.scenario === "partial" ? "stale" : quality,
      },
      running: stale ? (this.last?.running ?? false) : running,
      speed: stale
        ? (this.last?.speed ?? 0)
        : running
          ? (this.productionSpeed === undefined ? 120 + Math.sin(this.tick / 6) * 0.6 : actual)
          : 0,
      targetSpeed: this.productionSpeed ?? (running ? 120 : 0),
      motion: this.productionSpeed === undefined ? undefined : stale ? this.last?.motion : {
        status:this.ramp ? this.ramp.to>this.ramp.from ? 'accelerating' : 'decelerating' : actual>0 ? 'steady' : 'stopped',
        remainingSeconds:this.ramp ? Math.max(0,(this.ramp.start+this.ramp.duration-Date.now())/1000) : 0,
      },
      length: this.length,
      tension:
        stale || this.scenario === "partial"
          ? (this.last?.tension ?? this.targets)
          : this.targets.map(
              (v, i) => v + (running ? Math.sin(this.tick / 8 + i) * 0.8 : 0),
            ),
      units: Array.from({ length: structure.units }, (_, i) => ({
        id: `PU${i + 1}`,
        color: colors[i % colors.length]!,
        colorName: names[i] ?? `模拟专色${i + 1}`,
        reference: i === 0,
        horizontalDeviation: stale || i===0 ? null : Math.cos(this.tick/10+i)*0.02,
        deviation:
          i === 0 || stale
            ? null
            : this.scenario === "deviation" && i === 2
              ? 0.18
              : Math.sin(this.tick / 10 + i) * 0.025,
        deviationAlarm: stale ? this.last?.units[i]?.deviationAlarm : this.scenario === "deviation" && i === 2,
        alarm: stale
          ? (this.last?.units[i]?.alarm ?? false)
          : this.scenario === "deviation" && i === 2,
      })),
    };
    this.last = sample;
    return sample;
  }
  dispose() {}
}
export function publishBlockers(
  snapshot: Snapshot,
  role: string,
  pending: boolean,
): string[] {
  return [
    ...(role !== "admin" ? ["仅管理员可发布"] : []),
    ...(snapshot.quality !== "valid"
      ? ["模拟数据已过期，无法确认停止状态"]
      : []),
    ...(snapshot.running
      ? ["模拟设备运行中，请先在演示控制台切换为停止场景"]
      : []),
    ...(pending ? ["已有发布等待运行版核对"] : []),
  ];
}
