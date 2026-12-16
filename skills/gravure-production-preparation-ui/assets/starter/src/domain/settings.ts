import type { Identity } from './services';
export type Locale = 'zh' | 'en';
export type Value = string | number | boolean;
export type ParameterGroup =
  'basic' | 'vertical' | 'horizontal' | 'strategy' | 'sources' | 'machine';
export type Scope = 'control' | 'machine' | 'system';
export interface Parameter {
  id: string;
  group: ParameterGroup;
  name: string;
  en: string;
  unit: string;
  initial: Value;
  min?: number;
  max?: number;
  options?: string[];
  readonly?: boolean;
  scope: Scope;
  effect: 'immediate' | 'enable';
}
export const groupNames: Record<ParameterGroup, [string, string]> = {
  basic: ['基本操作', 'Basic operation'],
  vertical: ['纵向控制', 'Longitudinal control'],
  horizontal: ['横向控制', 'Lateral control'],
  strategy: ['报警与断料', 'Alarm / material break'],
  sources: ['操作来源', 'Control sources'],
  machine: ['机型参数', 'Machine parameters'],
};
const catalog: Parameter[] = [];
function number(
  group: ParameterGroup,
  id: string,
  name: string,
  en: string,
  initial: number,
  min: number,
  max: number,
  unit = '',
  effect: Parameter['effect'] = 'immediate'
) {
  catalog.push({
    group,
    id,
    name,
    en,
    initial,
    min,
    max,
    unit,
    effect,
    scope: group === 'machine' ? 'machine' : 'control',
  });
}
function choice(
  group: ParameterGroup,
  id: string,
  name: string,
  en: string,
  options: string[],
  initial = options[0]!
) {
  catalog.push({
    group,
    id,
    name,
    en,
    initial,
    options,
    unit: '',
    effect: 'immediate',
    scope: 'control',
  });
}
function flag(group: ParameterGroup, id: string, name: string, en: string, initial = true) {
  catalog.push({ group, id, name, en, initial, unit: '', effect: 'immediate', scope: 'control' });
}
number('basic', 'jogSpeed', '单动速度', 'Jog speed', 10, 1, 30, 'm/min');
number('basic', 'speedIncrement', '自动升速增量', 'Speed increment', 10, 1, 50, 'm/min');
number('basic', 'speedDecrement', '自动降速减量', 'Speed decrement', 10, 1, 50, 'm/min');
for (const g of ['vertical', 'horizontal'] as const) {
  flag(g, `${g}.alarmEnabled`, '报警输出', 'Alarm output');
  number(g, `${g}.limit`, '报警界限', 'Alarm limit', 0.2, 0.001, 5, 'mm');
  number(g, `${g}.scale`, '棒图单格偏差', 'Bar scale', 0.05, 0.001, 1, 'mm');
  choice(g, `${g}.color`, '报警颜色', 'Alarm colour', ['red', 'amber']);
  number(g, `${g}.cycle`, '修正周期', 'Correction cycle', 100, 10, 1000, 'ms');
  choice(g, `${g}.direction`, '版修方向', 'Correction direction', ['positive', 'negative']);
}
number('vertical', 'vertical.displayCycle', '显示周期', 'Display cycle', 100, 50, 1000, 'ms');
number('vertical', 'vertical.output', '控制量', 'Control output', 1, 0, 10, '');
number('vertical', 'vertical.overshoot', '过冲量', 'Overshoot', 0, 0, 1, 'mm');
flag('vertical', 'vertical.secondPrint', '二次印刷', 'Second printing', false);
number('vertical', 'vertical.integral', '积分系数', 'Integral gain', 0.1, 0, 10, '', 'enable');
flag('horizontal', 'horizontal.openLoop', '开环误差曲线', 'Open-loop error curve', false);
number('horizontal', 'horizontal.filter', '滤波次数', 'Filter count', 4, 1, 64, 'samples');
number('horizontal', 'horizontal.p', 'P系数', 'P gain', 1, 0, 10, '', 'enable');
number('horizontal', 'horizontal.cutP', '裁切P系数', 'Cut P gain', 1, 0, 10, '', 'enable');
number('horizontal', 'horizontal.d', 'D系数', 'D gain', 0, 0, 10, '', 'enable');
number('horizontal', 'horizontal.relayDead', '继电器死区时间', 'Relay dead time', 10, 0, 500, 'ms');
number('horizontal', 'horizontal.errorDead', '控制偏差死区', 'Error deadband', 0.01, 0, 1, 'mm');
for (const id of ['IN', 'OUT', 'unwindA', 'unwindB', 'rewindA', 'rewindB'])
  flag('strategy', `stop.${id}`, `${id}故障停机`, `${id} fault stops machine`);
flag('strategy', 'break.enabled', '断料检测使能', 'Material-break detection');
number('strategy', 'break.delay', '断料检测延时', 'Break detection delay', 1, 0, 10, 's');
number('strategy', 'break.speed', '断料检测速度', 'Break detection speed', 10, 0, 100, 'm/min');
for (const id of ['unwind', 'rewind', 'IN', 'OUT'])
  number('strategy', `break.${id}`, `${id}断料限值`, `${id} break limit`, 20, 1, 500, 'N');
flag('strategy', 'stop.registration', '停机自动关闭套色', 'Disable registration on stop');
number(
  'strategy',
  'stop.speed',
  '停机减速条件',
  'Stop deceleration threshold',
  20,
  0,
  100,
  'm/min'
);
for (const [id, zh, en] of [
  ['adjust', '粗细调', 'Fine/coarse correction'],
  ['jog', '单运行', 'Jog'],
  ['coupling', '单联动', 'Coupling'],
  ['roller', '压辊自动', 'Automatic roller'],
])
  choice('sources', `source.${id}`, zh!, en!, ['HMI', 'physical']);
number(
  'machine',
  'encoderResolution',
  '编码器分辨率',
  'Encoder resolution',
  1000,
  100,
  10000,
  'pulses/rev',
  'enable'
);
number('machine', 'maxSpeed', '机型最高速度', 'Machine maximum speed', 300, 300, 300, 'm/min');
catalog.at(-1)!.readonly = true;
export function parameters(_units: number): Parameter[] {
  // Per-unit correction steps belong to the applied recipe and its existing editor.
  return [...catalog];
}
export function validateParameter(p: Parameter, value: Value) {
  if (p.readonly) throw new Error('只读参数 / Read-only parameter');
  if (
    typeof value !== typeof p.initial ||
    (typeof value === 'number' && (!Number.isFinite(value) || value < p.min! || value > p.max!)) ||
    (p.options && !p.options.includes(String(value)))
  )
    throw new Error(`${p.name}: 参数越界或格式无效 / Invalid parameter`);
  if ((p.id.endsWith('.filter') || p.id === 'encoderResolution') && !Number.isInteger(value))
    throw new Error('必须为整数 / Integer required');
}
export interface Change {
  key: string;
  before: Value;
  after: Value;
}
export interface SettingsRequest {
  id: string;
  actor: Pick<Identity, 'id' | 'name' | 'role'>;
  at: number;
  kind: 'parameters' | 'system' | 'restore' | 'maintenance' | 'enable';
  target: string;
  changes: Change[];
  status:
    'requested' | 'accepted' | 'completed' | 'rejected' | 'unknown' | 'partial' | 'not-applied';
  results: { key: string; value?: Value; ok: boolean }[];
  transitions: string[];
  proof?: { key: string; value?: Value; ok: boolean }[];
}
export interface MaintenanceItem {
  id: string;
  name: string;
  en: string;
  basis: 'calendar' | 'runtime';
  interval: number;
  lastAt: number;
  lastHours: number;
  generation: number;
  instructions: string;
  instructionsEn: string;
}
export interface Backup {
  software: 'Web-HMI 0.1';
  parameterVersion: 1;
  id: string;
  at: number;
  device: string;
  model: string;
  version: 1;
  units: number;
  scope: Scope;
  values: Record<string, Value>;
}
export interface SettingsState {
  version: 1;
  revision: number;
  values: Record<string, Value>;
  effective: Record<string, Value>;
  system: { ip: string; node: number; vpn: boolean; offset: number };
  runtimeHours: number;
  lastTick: number;
  maintenance: MaintenanceItem[];
  requests: SettingsRequest[];
  backups: Backup[];
  locale: Locale;
  systemDrafts?: Record<string, { values: Record<string, Value>; base: Record<string, Value> }>;
  drafts: Record<
    string,
    { baseRevision: number; base?: Record<string, Value>; values: Record<string, Value> }
  >;
}
export type SettingsOutcome = 'success' | 'reject' | 'timeout' | 'timeout-applied' | 'partial';
export type HealthScenario = 'normal' | 'hot' | 'capacity' | 'stale' | 'missing';
export function remaining(item: MaintenanceItem, state: SettingsState, now: number) {
  return item.basis === 'runtime'
    ? item.interval - (state.runtimeHours - item.lastHours)
    : (item.lastAt + item.interval * 86400000 - now) / 86400000;
}

/** Explicit Mock controller bench, not a vendor control algorithm or live actuator. */
export function controlResponse(
  values: Record<string, Value>,
  direction: 'vertical' | 'horizontal',
  error: number,
  elapsedMs: number
) {
  const n = (key: string) => Number(values[`${direction}.${key}`]);
  const sign = values[`${direction}.direction`] === 'negative' ? -1 : 1;
  const filtered = direction === 'horizontal' ? error / Math.max(1, n('filter')) : error;
  const dead = direction === 'horizontal' ? n('errorDead') : 0;
  const due = elapsedMs >= n('cycle') + (direction === 'horizontal' ? n('relayDead') : 0);
  const gain =
    direction === 'vertical'
      ? n('output') + n('integral')
      : (values['horizontal.openLoop'] ? n('cutP') : n('p')) + n('d');
  const correction =
    due && Math.abs(filtered) > dead
      ? sign * (filtered * gain + (direction === 'vertical' ? n('overshoot') : 0))
      : 0;
  return {
    filtered,
    correction,
    alarm: Boolean(values[`${direction}.alarmEnabled`]) && Math.abs(error) > n('limit'),
    colour: String(values[`${direction}.color`]),
    bars: error / n('scale'),
    due,
    secondPrint: direction === 'vertical' && Boolean(values['vertical.secondPrint']),
    displayCycle: direction === 'vertical' ? n('displayCycle') : n('cycle'),
  };
}

/** Observable demo policy outputs. These are not real safety interlocks. */
export function policyResponse(
  values: Record<string, Value>,
  input: { fault: string; zone: string; speed: number; tension: number; elapsed: number }
) {
  const faultStop = Boolean(values[`stop.${input.fault}`]);
  const broken =
    Boolean(values['break.enabled']) &&
    input.speed >= Number(values['break.speed']) &&
    input.elapsed >= Number(values['break.delay']) * 1000 &&
    input.tension < Number(values[`break.${input.zone}`]);
  const stop = faultStop || broken;
  return {
    faultStop,
    broken,
    stop,
    registrationOff: stop && Boolean(values['stop.registration']),
    deceleration: stop && input.speed >= Number(values['stop.speed']),
    jog: Number(values.jogSpeed),
    speedUp: Math.min(Number(values.maxSpeed), input.speed + Number(values.speedIncrement)),
    speedDown: Math.max(0, input.speed - Number(values.speedDecrement)),
    encoderPulses: Number(values.encoderResolution),
  };
}
