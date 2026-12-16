import { jointSignal } from './jointSignal';
import type { Quality, Snapshot } from './machine';
import type {
  Recipe,
  SignalFrame,
  CorrectionDirection,
  DetectionWindow,
  ProcessSnapshot,
} from './process';

/** Shared joint validity; viewing or fault-target selection never changes measurement authority. */
export function selectedSignalFrame(
  state: Pick<ProcessSnapshot, 'engineering' | 'signalFrames'> & Partial<Pick<ProcessSnapshot, 'windows' | 'appliedRecipe'>>,
  unitId: string
): SignalFrame | undefined {
  const upper = state.engineering.channels[unitId]?.upper ?? state.signalFrames[unitId];
  const lower = state.engineering.channels[unitId]?.lower;
  if (!upper && !lower) return undefined;
  const result = jointSignal(upper, lower, state.windows?.find(w => w.unitId === unitId), state.appliedRecipe ? recipeProcess(state.appliedRecipe).units[unitId] : undefined);
  return { ...(upper ?? lower!), quality: result.signalsValid ? 'valid' : 'invalid',
    fault: upper?.fault ?? lower?.fault, recovering: upper?.recovering || lower?.recovering,
    jointValid: result.valid, jointReason: result.reason };
}
export function selectedSignalFrames(
  state: Pick<ProcessSnapshot, 'engineering' | 'signalFrames'>
): Record<string, SignalFrame> {
  return Object.fromEntries(
    [
      ...new Set([...Object.keys(state.signalFrames), ...Object.keys(state.engineering.channels)]),
    ].flatMap((id) => {
      const frame = selectedSignalFrame(state, id);
      return frame ? [[id, frame]] : [];
    })
  );
}

/** Mock coordinates share the adapter's original datum; recipe references are relative. */
export function processMeasurements(
  snapshot: Snapshot,
  recipe: Recipe,
  corrections: Record<string, { vertical: number; horizontal: number }>,
  frames?: Record<string, SignalFrame>,
  windows?: DetectionWindow[],
  overrides: Record<string, UnitQuality> = {}
): Snapshot {
  const p = recipeProcess(recipe);
  const coordinate = (id: string, horizontal: boolean) => {
    const u = snapshot.units.find((u) => u.id === id);
    if (
      !u ||
      snapshot.quality !== 'valid' ||
      (frames?.[id] &&
        (frames[id].quality !== 'valid' || frames[id].jointValid === false ||
          frames[id].recovering ||
          frames[id].fault ||
          !frames[id].samples.length))
    )
      return null;
    const raw = horizontal ? u.horizontalDeviation : u.deviation;
    const datum = snapshot.source === 'mock' && u.reference && raw == null;
    return datum || Number.isFinite(raw)
      ? (datum ? 0 : raw!) + (corrections[id]?.[horizontal ? 'horizontal' : 'vertical'] ?? 0)
      : null;
  };
  return {
    ...snapshot,
    units: snapshot.units.map((u) => {
      const fields = p.units[u.id];
      const tolerance = overrides[u.id]?.tolerance ?? fields?.tolerance ?? 0.05;
      const ordered = [...recipe.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
      const index = ordered.indexOf(u.id);
      const ref =
        fields?.follow === 'previous'
          ? (ordered[index - 1] ?? p.reference)
          : fields?.follow === 'custom'
            ? fields.reference
            : p.reference;
      const difference = (horizontal: boolean) => {
        if (
          u.id === p.reference ||
          index < 0 ||
          (windows && !windows.some((w) => w.unitId === u.id && w.applied))
        )
          return null;
        const value = coordinate(u.id, horizontal),
          base = coordinate(
            horizontal ? (fields?.horizontalReference ?? p.reference) : ref,
            horizontal
          );
        return value === null || base === null
          ? null
          : value -
              base -
              (!horizontal && fields?.overprint === 'overprint' ? fields.setDifference : 0);
      };
      const deviation = difference(false),
        horizontalDeviation = difference(true);
      return {
        ...u,
        signalReason: index < 0 ? undefined : [u.id, ref, fields?.horizontalReference ?? p.reference]
          .filter((id, i, ids) => ids.indexOf(id) === i)
          .map(id => frames?.[id]?.jointReason ? `${id} ${frames[id].jointReason}` : '')
          .filter(Boolean).join('；') || undefined,
        color: fields?.color ?? u.color,
        colorName: fields?.colorName ?? u.colorName,
        reference: u.id === p.reference,
        participating: index >= 0,
        deviation,
        horizontalDeviation,
        deviationAlarm:
          snapshot.quality === 'valid' &&
          ((deviation !== null && Math.abs(deviation) > tolerance) ||
            (horizontalDeviation !== null && Math.abs(horizontalDeviation) > tolerance)),
        alarm:
          snapshot.quality !== 'valid'
            ? u.alarm
            : (u.alarm && !u.deviationAlarm) ||
              (deviation !== null && Math.abs(deviation) > tolerance) ||
              (horizontalDeviation !== null && Math.abs(horizontalDeviation) > tolerance),
      };
    }),
  };
}

/** Window Y is normalized waveform amplitude, as drawn by SignalWave. */
export function sampleInWindow(
  samples: number[],
  index: number,
  window?: DetectionWindow,
  amplitude?: number
) {
  if (!window?.applied) return true;
  const x = index / Math.max(1, samples.length - 1);
  const max = amplitude ?? Math.max(0.001, ...samples.map(Math.abs));
  const y = 0.5 - (0.4 * samples[index]) / max;
  return (
    x >= window.x && x <= window.x + window.width && y >= window.y && y <= window.y + window.height
  );
}

export type EyeChannel = 'upper' | 'lower';
/** Demo values only; replace with device-validated ranges before integration. */
export const qualityFields = [
  ['tolerance', '套色公差', 'mm', 0.001, 1, 0.001],
  ['inkTemperature', '烘箱温度设定', '°C', 20, 120, 1],
  ['bladePressure', '刮刀压力', 'MPa', 0, 0.6, 0.01],
  ['inkFrequency', '手动递墨频率', 'Hz', 0, 50, 0.1],
  ['inkAutoRatio', '自动递墨跟随比例', '%', 0, 200, 1],
] as const;
export interface UnitQuality {
  tolerance: number;
  /** Historical storage key; the UI represents the oven temperature setpoint. */
  inkTemperature: number;
  bladePressure: number;
  inkFrequency: number;
  /** Legacy recipes without a ratio retain the previous 100% baseline output. */
  inkAutoRatio?: number;
  inkMode: 'auto' | 'manual';
}
/** Compare effective settings; the inactive ink mode's retained value is not an active override. */
export function qualityDiffers(base: UnitQuality, current?: UnitQuality): boolean {
  if (!current) return false;
  if (base.inkMode !== current.inkMode) return true;
  const keys = ['tolerance', 'inkTemperature', 'bladePressure', base.inkMode === 'auto' ? 'inkAutoRatio' : 'inkFrequency'] as const;
  return keys.some(key => (base[key] ?? 100) !== (current[key] ?? 100));
}
export const qualityDefaults = (): UnitQuality => ({
  tolerance: 0.05,
  inkTemperature: 60,
  bladePressure: 0.2,
  inkFrequency: 20,
  inkAutoRatio: 100,
  inkMode: 'manual',
});
export function validateQuality(value: UnitQuality) {
  for (const [key, title, , low, high] of qualityFields)
    range(key === 'inkAutoRatio' ? (value[key] ?? 100) : value[key], low, high, title);
  if (!['auto', 'manual'].includes(value.inkMode)) throw new Error('递墨模式无效');
}
export function mockInkFrequency(value: UnitQuality, speed: number) {
  return value.inkMode === 'manual' ? value.inkFrequency
    : Math.min(50, Math.max(0, speed) / 6 * ((value.inkAutoRatio ?? 100) / 100));
}
export function sampleDistance(a: number, b: number, count: number) {
  return Math.abs(Math.round(a * Math.max(0, count - 1)) - Math.round(b * Math.max(0, count - 1)));
}
export interface UnitProcess extends UnitQuality {
  color: string;
  colorName: string;
  follow: 'first' | 'previous' | 'custom';
  reference: string;
  horizontalReference: string;
  markShape: 'line' | 'triangle';
  markAngle: number;
  markOrder: number;
  t1: 'light' | 'dark';
  t2: 'light' | 'dark';
  singleMark: boolean;
  markDirection: 'forward' | 'reverse';
  printSide: 'front' | 'back';
  overprint: 'normal' | 'overprint';
  pressure: 'positive' | 'negative';
  keyAngle: number;
  mountStop: boolean;
  secondPass: boolean;
  fineStep: number;
  coarseStep: number;
  rollerId: string;
  compensation: number;
  setDifference: number;
}
export interface RecipeProcess {
  reference: string;
  maxSpeed: number;
  idleSpeed: number;
  linkedSpeed: number;
  acceleration: number;
  deceleration: number;
  stopTime: number;
  emergencyTime: number;
  speedStep: number;
  presets: number[];
  mechanicalZero: number;
  webLength: number;
  webPath: 'direct' | 'reverse';
  autoPhase: boolean;
  autoPhaseMinSpeed: number;
  units: Record<string, UnitProcess>;
}
export function unitProcess(id: string, previous = 'PU1'): UnitProcess {
  return {
    ...qualityDefaults(),
    color: '#16a6c5',
    colorName: id,
    follow: 'first',
    reference: previous,
    horizontalReference: 'PU1',
    markShape: 'line',
    markAngle: 0,
    markOrder: Number(id.slice(2)),
    t1: 'light',
    t2: 'dark',
    singleMark: true,
    markDirection: 'forward',
    printSide: 'front',
    overprint: 'normal',
    pressure: 'positive',
    keyAngle: 0,
    mountStop: false,
    secondPass: false,
    fineStep: 0.01,
    coarseStep: 0.1,
    rollerId: `ROLLER-${id}`,
    compensation: 0,
    setDifference: 0,
  };
}
export function recipeProcess(recipe: Pick<Recipe, 'units' | 'process'>): RecipeProcess {
  const ordered = [...recipe.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
  const reference = ordered[0] ?? 'PU1';
  return {
    maxSpeed: 300,
    idleSpeed: 10,
    linkedSpeed: 30,
    acceleration: 5,
    deceleration: 5,
    stopTime: 3,
    emergencyTime: 1,
    speedStep: 10,
    presets: [60, 120, 180],
    mechanicalZero: 0,
    webLength: 1000,
    webPath: 'direct',
    autoPhase: false,
    autoPhaseMinSpeed: 60,
    ...recipe.process,
    reference,
    units: {
      ...recipe.process?.units,
      ...Object.fromEntries(
        ordered.map((id, i) => [
          id,
          {
            ...unitProcess(id, ordered[Math.max(0, i - 1)]),
            horizontalReference: reference,
            reference,
            ...recipe.process?.units[id],
            ...(recipe.process?.units[id]?.horizontalReference === recipe.process?.reference &&
            recipe.process?.reference !== reference
              ? { horizontalReference: reference }
              : {}),
          },
        ])
      ),
    },
  };
}
export function range(value: number, low: number, high: number, name: string) {
  if (!Number.isFinite(value) || value < low || value > high)
    throw new Error(`${name}须在 ${low}–${high} 范围内`);
}
export function validateProcess(recipe: Recipe | Omit<Recipe, 'version'>, snapshot?: Snapshot) {
  if (recipe.tensions) for (const id of ['T1', 'T2', 'T3', 'T4'] as const) { if (recipe.tensions[id] !== undefined) range(recipe.tensions[id]!, 1, 500, `${id} 张力 N`); };
  const p = recipeProcess(recipe);
  if (!recipe.units.includes(p.reference)) throw new Error('套准基准必须为参与色组');
  if (snapshot && recipe.units.some((id) => !snapshot.units.some((u) => u.id === id)))
    throw new Error('配方引用设备不存在的色组');
  range(p.maxSpeed, 1, 600, '最高速度');
  range(recipe.speed ?? 120, 1, p.maxSpeed, '目标速度');
  range(p.idleSpeed, 1, p.maxSpeed, '空转速度');
  range(p.linkedSpeed, p.idleSpeed, p.maxSpeed, '联动速度');
  for (const key of ['acceleration', 'deceleration', 'stopTime', 'emergencyTime'] as const)
    range(p[key], 0.1, 120, key);
  range(p.speedStep, 0.1, 100, '速度步长');
  range(p.webLength, 0, 100000, '料长');
  range(p.mechanicalZero, -360, 360, '机械零位');
  range(p.autoPhaseMinSpeed, 0, p.maxSpeed, '自动保存速度条件');
  if (!p.presets.length || p.presets.some((v) => !Number.isFinite(v) || v <= 0 || v > p.maxSpeed))
    throw new Error('速度预设超出范围');
  if (!['direct', 'reverse'].includes(p.webPath)) throw new Error('走料方式无效');
  const relations: Record<string, string> = {};
  for (const id of recipe.units) {
    const u = p.units[id];
    validateQuality(u);
    if (!u.colorName.trim() || !/^#[0-9a-f]{6}$/i.test(u.color) || !u.rollerId.trim())
      throw new Error('工艺色或版辊身份无效');
    range(u.markAngle, -360, 360, '色标角度');
    range(u.keyAngle, -360, 360, '键槽角度');
    range(u.markOrder, 1, 99, '标序');
    if (!Number.isInteger(u.markOrder)) throw new Error('标序须为整数');
    range(u.fineStep, 0.001, 0.2, '细调步幅');
    range(u.coarseStep, u.fineStep, 0.2, '粗调步幅');
    range(u.compensation, -100, 100, '补偿');
    range(u.setDifference, -100, 100, '设定相位差');
    for (const [value, choices] of [
      [u.follow, ['first', 'previous', 'custom']],
      [u.t1, ['light', 'dark']],
      [u.t2, ['light', 'dark']],
      [u.markShape, ['line', 'triangle']],
      [u.markDirection, ['forward', 'reverse']],
      [u.printSide, ['front', 'back']],
      [u.pressure, ['positive', 'negative']],
      [u.overprint, ['normal', 'overprint']],
    ] as const)
      if (!(choices as readonly string[]).includes(value)) throw new Error('工艺枚举值无效');
    if (id === p.reference) continue;
    const ref =
      u.follow === 'first'
        ? p.reference
        : u.follow === 'previous'
          ? [...recipe.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))[
              [...recipe.units]
                .sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))
                .indexOf(id) - 1
            ]
          : u.reference;
    if (
      !ref ||
      ref === id ||
      !recipe.units.includes(ref) ||
      !recipe.units.includes(u.horizontalReference) ||
      u.horizontalReference === id
    )
      throw new Error('跟随关系引用自身或未参与色组');
    relations[id] = ref;
  }
  for (const source of Object.keys(relations)) {
    const seen = new Set<string>();
    let id: string | undefined = source;
    while (id && relations[id]) {
      if (seen.has(id)) throw new Error('跟随关系存在循环引用');
      seen.add(id);
      id = relations[id];
    }
  }
  // Horizontal references are independently validated as a graph.
  for (const source of recipe.units.filter((id) => id !== p.reference)) {
    const seen = new Set<string>();
    let id = source;
    while (id !== p.reference) {
      if (seen.has(id)) throw new Error('横向跟随存在循环引用');
      seen.add(id);
      id = p.units[id].horizontalReference;
    }
  }
  return p;
}
export interface DetectionView {
  channel: EyeChannel;
  offset: number;
  span: number;
  frozen: boolean;
  frozenSamples?: number[];
  frozenLowerSamples?: number[];
  frozenAt?: number;
}
export interface MarkCandidate {
  id: string;
  position: number;
  amplitude: number;
  channel: EyeChannel;
  lowerPosition?: number;
  lowerSequence?: number;
  acquisitionId?: string;
  sequence: number;
}
export function markCandidates(
  frame: SignalFrame,
  channel: EyeChannel,
  single: boolean,
  dark: boolean,
  window?: DetectionWindow,
  reverse = false,
  rule?: Pick<UnitProcess, 'markShape' | 'markAngle' | 'markOrder'>
): MarkCandidate[] {
  if (frame.quality !== 'valid' || frame.samples.length < 3 || frame.fault) return [];
  const values = frame.samples.map((v) => (dark ? -v : v));
  const low = Math.min(...values),
    high = Math.max(...values);
  if (high - low < 0.005) return [];
  const threshold = low + (high - low) * 0.55;
  const amplitude = Math.max(0.001, Math.abs(low), Math.abs(high));
  const peaks = values.flatMap((v, i) =>
    sampleInWindow(frame.samples, i, window, amplitude) &&
    i > 0 &&
    i < values.length - 1 &&
    v >= threshold &&
    v > values[i - 1] &&
    v >= values[i + 1]
      ? [
          {
            id: `${channel}-${frame.sequence}-${i}`,
            position: i / (values.length - 1),
            amplitude: frame.samples[i],
            channel,
            sequence: frame.sequence,
          },
        ]
      : []
  );
  const recognized =
    frame.marks && rule
      ? peaks.filter((peak) =>
          frame.marks!.some(
            (mark) =>
              Math.abs(mark.position - peak.position) <= 1 / (frame.samples.length - 1) &&
              mark.shape === rule.markShape &&
              mark.order === rule.markOrder &&
              Math.abs(((((mark.angle - rule.markAngle) % 360) + 540) % 360) - 180) <= 2
          )
        )
      : peaks;
  if (reverse) recognized.reverse();
  return single ? recognized.slice(0, 1) : recognized;
}
export const zoneNames = ['放卷', '引入', '引出', '收卷'] as const;
export interface TensionZone {
  id: string;
  name: string;
  target: number;
  actual: number | null;
  engaged: boolean;
  quality: Quality;
  dancerRaw: number | null;
  dancerPercent: number | null;
}
export interface TaperCurve {
  startDiameter: number;
  endDiameter: number;
  startTension: number;
  endTension: number;
}
export function validateCurve(c: TaperCurve) {
  range(c.startDiameter, 50, 1500, '起始卷径');
  range(c.endDiameter, c.startDiameter + 1, 1500, '结束卷径');
  range(c.startTension, 1, 500, '起始张力');
  range(c.endTension, 1, 500, '结束张力');
}
export function taperTarget(c: TaperCurve, diameter: number) {
  const ratio = Math.max(
    0,
    Math.min(1, (diameter - c.startDiameter) / (c.endDiameter - c.startDiameter))
  );
  return c.startTension + ratio * (c.endTension - c.startTension);
}
export interface ProcessSample {
  at: number;
  unitId: string;
  vertical: number | null;
  horizontal: number | null;
  speed: number;
}
export interface EngineeringState {
  qualityOverrides: Record<string, UnitQuality>;
  capacity: number;
  views: Record<string, DetectionView>;
  channels: Record<string, Partial<Record<EyeChannel, SignalFrame>>>;
  signalBackups: Record<string, SignalFrame>;
  candidates: Record<string, MarkCandidate[]>;
  selectedCandidates: Record<string, string>;
  zones: TensionZone[];
  curve: TaperCurve;
  tensionHistory: Array<{ at: number; values: (number | null)[] }>;
  reelLimits: Record<string, number>;
  reelCounts: Record<string, number>;
  reelTotals: Record<string, number>;
  reelPreparation: Record<string, 'idle' | 'prepared' | 'spliced'>;
  phaseBatch: Record<string, string>;
  mounting: Record<
    string,
    {
      recipeVersion: number;
      rollerId: string;
      angle: number;
      phase: number;
      stoppedAtPoint: boolean;
    }
  >;
  firstPass: Record<string, { rollerId: string; circumference: number; phase: number }>;
  tensionDisturbances: Record<string, number>;
  storageError?: string;
  autoPhaseAt?: number;
  jog?: { targets: string[]; direction: CorrectionDirection; step: number; expiresAt: number };
  history: ProcessSample[];
  historyResets: Array<{ at: number; unitId: string; count: number; reason: string }>;
  resetOnReel: boolean;
  resetOnPlate: boolean;
  pressEngaged: boolean;
  webCoasting: boolean;
  requestEvents: Array<{ at: number; action: string; status: string; reason?: string }>;
}
export const engineeringDefaults = (): EngineeringState => ({
  qualityOverrides: {},
  capacity: 100,
  views: {},
  channels: {},
  signalBackups: {},
  candidates: {},
  selectedCandidates: {},
  zones: zoneNames.map((name, i) => ({
    id: `T${i + 1}`,
    name,
    target: [120, 85, 90, 100][i],
    actual: null,
    engaged: false,
    quality: 'pending',
    dancerRaw: null,
    dancerPercent: null,
  })),
  curve: { startDiameter: 100, endDiameter: 1000, startTension: 120, endTension: 70 },
  tensionHistory: [],
  reelLimits: {},
  reelCounts: { unwinder: 0, rewinder: 0 },
  reelTotals: { unwinder: 0, rewinder: 0 },
  reelPreparation: {},
  phaseBatch: {},
  mounting: {},
  firstPass: {},
  tensionDisturbances: {},
  history: [],
  historyResets: [],
  resetOnReel: false,
  resetOnPlate: false,
  pressEngaged: false,
  webCoasting: false,
  requestEvents: [],
});
export type EngineeringCommand =
  | { type: 'unit-quality'; unitId: string; value: UnitQuality }
  | {
      type: 'signal-fault';
      channel?: EyeChannel;
      unitId: string;
      fault: 'weak' | 'incomplete' | 'invalid' | 'stale' | 'eye' | 'zero' | 'empty' | 'mismatch' | 'restore';
    }
  | { type: 'mount'; unitId: string }
  | { type: 'capture-pass'; unitId: string }
  | { type: 'recover'; confirmation: 'stopped-and-reviewed' }
  | { type: 'tension-disturbance'; id: string; value: number }
  | { type: 'capacity'; value: number }
  | {
      type: 'view';
      unitId: string;
      channel?: EyeChannel;
      offset?: number;
      span?: number;
      frozen?: boolean;
      center?: boolean;
    }
  | { type: 'unlock'; unitId: string }
  | { type: 'candidate'; unitId: string; id: string }
  | { type: 'tension'; id: string; target: number; engaged: boolean }
  | { type: 'curve'; curve: TaperCurve }
  | { type: 'reel-prepare'; id: 'unwinder' | 'rewinder'; axis: 'A' | 'B'; prepared: boolean }
  | { type: 'reel-limit'; id: 'unwinder' | 'rewinder'; axis: 'A' | 'B'; length: number }
  | { type: 'reset-total'; id: 'unwinder' | 'rewinder' }
  | { type: 'phase-all'; action: 'save' | 'restore' }
  | { type: 'jog'; targets: string[]; direction: CorrectionDirection; step: number }
  | { type: 'jog-stop' }
  | { type: 'history-policy'; reel: boolean; plate: boolean }
  | { type: 'press'; engaged: boolean };

// New command types must declare their authorization instead of inheriting operate.
export const engineeringCommandPermissions: Record<
  EngineeringCommand['type'],
  'operate' | 'engineering' | 'configure'
> = {
  'unit-quality': 'engineering',
  'signal-fault': 'operate',
  mount: 'engineering',
  'capture-pass': 'engineering',
  recover: 'operate',
  'tension-disturbance': 'operate',
  capacity: 'configure',
  view: 'operate',
  unlock: 'operate',
  candidate: 'operate',
  tension: 'operate',
  curve: 'operate',
  'reel-prepare': 'operate',
  'reel-limit': 'operate',
  'reset-total': 'operate',
  'phase-all': 'engineering',
  jog: 'engineering',
  'jog-stop': 'operate',
  'history-policy': 'operate',
  press: 'operate',
};

/** Separate paths preserve invalid samples and sampling gaps as visible breaks. */
export function historySegments(
  samples: Array<{ at: number; value: number | null }>,
  y: (value: number) => number
) {
  const result: string[] = [];
  let path = '';
  let previous: number | undefined;
  const first = samples[0]?.at ?? 0,
    last = samples.at(-1)?.at ?? first;
  for (const s of samples) {
    if (s.value === null || !Number.isFinite(s.value)) {
      if (path) result.push(path);
      path = '';
      previous = s.at;
      continue;
    }
    if (previous !== undefined && s.at - previous > 1500) {
      if (path) result.push(path);
      path = '';
    }
    path += `${path ? ' L' : 'M'}${((s.at - first) * 600) / Math.max(1, last - first)},${y(s.value)}`;
    previous = s.at;
  }
  if (path) result.push(path);
  return result;
}

const fieldNames: Record<string, string> = {
  tensions: '四区段张力 N', T1: '放卷', T2: '引入', T3: '引出', T4: '收卷',
  inkTemperature: '烘箱温度设定 °C', bladePressure: '刮刀压力 MPa', inkFrequency: '手动递墨频率 Hz', inkAutoRatio: '自动递墨跟随比例 %', inkMode: '递墨模式', tolerance: '套色公差 mm',
  name: '名称',
  material: '材料',
  units: '参与色组',
  code: '编号',
  thickness: '膜厚 μm',
  width: '幅宽 mm',
  circumference: '版周 mm',
  speed: '目标速度 m/min',
  notes: '备注',
  group: '工作组',
  process: '工艺',
  reference: '纵向基准/参考',
  maxSpeed: '最高速度 m/min',
  idleSpeed: '空转速度 m/min',
  linkedSpeed: '联动速度 m/min',
  acceleration: '加速时间 s',
  deceleration: '减速时间 s',
  stopTime: '停止时间 s',
  emergencyTime: '急停时间 s',
  speedStep: '速度步长',
  presets: '速度预设',
  mechanicalZero: '机械零位 °',
  webLength: '走料长度 mm',
  webPath: '走料方向',
  autoPhase: '自动保存相位',
  autoPhaseMinSpeed: '自动保存最低速度 m/min',
  color: '显示色',
  colorName: '颜色名称',
  follow: '纵向跟随',
  horizontalReference: '横向参考',
  markShape: '标形',
  markAngle: '色标角度 °',
  markOrder: '标序',
  t1: 'T1底色',
  t2: 'T2底色',
  singleMark: '单标模式',
  markDirection: '顺逆标',
  printSide: '正反印刷',
  overprint: '套印方式',
  pressure: '正逆压',
  keyAngle: '键槽角度 °',
  mountStop: '装版定点停止',
  secondPass: '二次印刷',
  fineStep: '细调步幅 mm',
  coarseStep: '粗调步幅 mm',
  rollerId: '版辊身份',
  compensation: '补偿 mm',
  setDifference: '设定相位差 mm',
};
const valueNames: Record<string, string> = {
  manual: '手动', auto: '自动',
  first: '跟基准',
  previous: '跟前色',
  custom: '指定色组',
  light: '明底',
  dark: '暗底',
  line: '线形',
  triangle: '三角形',
  forward: '顺标',
  reverse: '反向',
  direct: '正向',
  front: '正面',
  back: '反面',
  normal: '标准',
  overprint: '套印',
  positive: '正压',
  negative: '逆压',
};
export function recipeChanges(before: Recipe | undefined, after: Recipe) {
  const result: Array<{ field: string; before: string; after: string }> = [];
  const display = (v: unknown): string =>
    v === undefined
      ? '未设置'
      : typeof v === 'boolean'
        ? v
          ? '开启'
          : '关闭'
        : Array.isArray(v)
          ? v.join('、')
          : (valueNames[String(v)] ?? String(v));
  function compare(a: Record<string, unknown>, b: Record<string, unknown>, path: string[]) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (key === 'version' || key === 'id' || key === 'preparation' || key === 'confirmed') continue;
      const av = a[key],
        bv = b[key];
      if (JSON.stringify(av) === JSON.stringify(bv)) continue;
      const next = [...path, fieldNames[key] ?? key];
      if (/^PU[1-9]\d*$/.test(key) && (!av || !bv)) {
        result.push({ field: next.join(' / '), before: av ? '已有色组工艺' : '未配置', after: bv ? '新增色组工艺' : '不参与本单' });
        continue;
      }
      if (
        (av && typeof av === 'object' && !Array.isArray(av)) ||
        (bv && typeof bv === 'object' && !Array.isArray(bv))
      )
        compare((av ?? {}) as Record<string, unknown>, (bv ?? {}) as Record<string, unknown>, next);
      else result.push({ field: next.join(' / '), before: display(av), after: display(bv) });
    }
  }
  compare(
    before ? { ...before, process: recipeProcess(before) } : {},
    { ...after, process: recipeProcess(after) },
    []
  );
  return result;
}
