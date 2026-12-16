import type { CommandOutcome, CommandStatus, Identity } from './services';
import type { Snapshot } from './machine';
import type { ProcessSnapshot } from './process';
export type DiagnosticMetric = 'lag' | 'temperature' | 'current' | 'tension';
export type DiagnosticScenario =
  | 'normal'
  | 'fault'
  | 'offline'
  | 'power-off'
  | 'signal'
  | 'peak'
  | 'warming'
  | 'missing'
  | 'unsupported';
export const metricInfo = {
  lag: { label: 'Lag（含义待映射）', unit: '模拟单位', min: -2, max: 2, thresholds: [-1, 1] },
  temperature: { label: '温度', unit: '°C', min: 0, max: 100, thresholds: [65, 80] },
  current: { label: '电流', unit: 'A', min: 0, max: 25, thresholds: [18, 22] },
  tension: { label: '牵引张力', unit: 'N', min: 0, max: 500, thresholds: [] },
} satisfies Record<
  DiagnosticMetric,
  { label: string; unit: string; min: number; max: number; thresholds: number[] }
>;
export interface DiagnosticAxis {
  id: string;
  label: string;
  station: string;
  sourceId: string;
  vendor: string;
  model: string;
  firmware: string;
  online: boolean;
  powered: boolean;
  quality: 'valid' | 'unknown' | 'unsupported';
  faultCode?: string;
  condition: boolean;
  latched: boolean;
  phase: number | null;
  values: Record<DiagnosticMetric, number | null>;
  tensionTarget: number | null;
  updatedAt: number;
}
export interface DiagnosticBucket {
  at: number;
  axis: string;
  gap: boolean;
  tensionTarget?: number | null;
  values: Record<DiagnosticMetric, { min: number; max: number; last: number } | null>;
}
export interface DriveRequest {
  id: string;
  target: string;
  faultCode: string;
  actor: Pick<Identity, 'id' | 'name' | 'role'>;
  generation?: number;
  faultGeneration: number;
  status: CommandStatus;
  at: number;
  updatedAt: number;
  reason?: string;
  evidence?: boolean;
  before: boolean;
  after?: boolean;
  transitions: { status: CommandStatus; at: number }[];
}
export interface DiagnosticsState {
  deviceId: string;
  version: 1;
  revision: number;
  samples: DiagnosticBucket[];
  requests: DriveRequest[];
  latches: Record<string, string>;
  faultGenerations: Record<string, number>;
}
export interface DiagnosticsContext {
  snapshot: Snapshot;
  process: ProcessSnapshot;
  identity: Identity;
  blocked: string;
}
export interface DiagnosticsPort {
  read(): DiagnosticsState;
  axes(): DiagnosticAxis[];
  error(): string;
  reload(): void;
  /** Rebuild only an unreadable local Mock record; return the original record's backup key. */
  recoverMockHistory?(): string | null;
  advance(): void;
  request(target: string, code: string, id: string, faultGeneration: number): DriveRequest;
  reconcile(id: string): DriveRequest;
  setScenario(target: string, scenario: DiagnosticScenario): void;
  scenario(target: string): DiagnosticScenario;
  setOutcome(outcome: CommandOutcome): void;
  setGuard(guard: () => string): void;
}
export function axisCatalog(count: number) {
  return [
    { id: 'IN', label: '引入轴', station: '引入站点', sourceId: 'T2' },
    ...Array.from({ length: count }, (_, i) => ({
      id: `PU${i + 1}`,
      label: `PU${i + 1} 色组伺服`,
      station: `PU${i + 1} 站点`,
      sourceId: `PU${i + 1}`,
    })),
    { id: 'OUT', label: '引出轴', station: '引出站点', sourceId: 'T3' },
  ];
}
export const requestPending = (r: DriveRequest) =>
  ['requested', 'accepted', 'readback', 'unknown'].includes(r.status);
export function driveBlock(context: DiagnosticsContext, axis?: DiagnosticAxis): string {
  if (!context.identity.active) return '会话已失效，请重新认证';
  if (context.blocked) return context.blocked;
  if (context.snapshot.quality !== 'valid') return '设备数据失效，不能核对轴状态';
  if (context.snapshot.running) return '请停机后确认轴错误';
  if (!axis) return '当前运行结构中没有此轴';
  if (axis.quality !== 'valid' || !axis.online || !axis.powered) return '轴通信、电源或反馈不可用';
  return '';
}
export const faultLibrary = [
  ...[
    {
      code: 'DEMO.UNIT',
      name: '单元状态异常（演示）',
      original: 'Demo unit status alarm',
      causes: '演示控制台手动触发的单元报警，用于验证色组报警处理；不表示真实伺服或套准故障。',
      check: '核对报警中的色组编号和发生时间，查看对应色组状态；不要据此执行轴错误确认。',
    },
    {
      code: 'DEMO.SIGNAL',
      name: '检测信号异常（演示）',
      original: 'Demo detection signal alarm',
      causes: '演示控制台手动触发的检测信号报警；不表示真实传感器断线或检测失败。',
      check: '核对报警所属色组，查看检测信号状态；此模拟报警与实际检测数据独立。',
    },
    {
      code: 'DEMO.TENSION',
      name: '张力区段异常（演示）',
      original: 'Demo tension zone alarm',
      causes: '演示控制台手动触发的张力报警；不表示真实张力超限或张力传感器故障。',
      check: '核对报警中的张力区段编号，查看该区段的设定值与反馈；此报警不由张力阈值自动触发。',
    },
    {
      code: 'DEMO.MACHINE',
      name: '整机条件异常（演示）',
      original: 'Demo machine condition alarm',
      causes: '演示控制台手动触发的整机报警，用于验证整机报警处理；不模拟急停或停机联锁。',
      check: '核对报警来源为整机，查看整线状态；此报警不代表真实设备的启动许可或安全状态。',
    },
  ].map(({ check, ...entry }) => ({
    ...entry,
    vendor: 'Mock演示',
    model: 'DRV-DEMO',
    firmware: '1.0',
    severity: '警告',
    checks: [
      check,
      '在演示场景的报警场景中，找到对应位置的报警并点击“恢复模拟条件”。',
      '返回报警列表，核对该条记录已恢复，再按状态确认；需要锁存复位的记录还须复位。',
    ],
    recovery: '模拟条件已恢复且报警已确认；启用锁存时还需在数据有效时复位。查询不会确认、复位或启动设备。',
    source: '本项目模拟报警参考资料，非厂家维修资料；仅适用于 Mock 演示。',
    updated: '2026-10-21',
  })),
  {
    vendor: 'Mock演示',
    model: 'DRV-DEMO',
    firmware: '1.0',
    code: '001.02',
    name: '驱动保护锁存（演示）',
    original: 'Demo drive protection latch',
    severity: '警告',
    causes: '模拟保护条件触发；不对应任何真实厂家故障。',
    checks: [
      '核对目标轴及通信、电源状态',
      '查看电流、温度和IO，确认外部异常条件已解除',
      '停机后执行轴错误确认，再核对故障读回',
    ],
    recovery: '外部条件解除、通信有效且停机；确认成功后故障号清除。',
    source: '本项目4.3 Mock测试规范，非厂家维修资料',
    updated: '2026-10-16',
  },
];
export function lookupFault(vendor: string, model: string, firmware: string, code: string) {
  return faultLibrary.find(
    (f) =>
      f.vendor === vendor && f.model === model && f.firmware === firmware && f.code === code.trim()
  );
}
export interface IoPoint {
  id: string;
  kind: 'DI' | 'DO' | 'AI' | 'AO' | '内部';
  name: string;
  module: string;
  channel: string;
  raw: string;
  value: string;
  state: string;
}
export function ioPoints(
  axis: DiagnosticAxis,
  context: Pick<DiagnosticsContext, 'snapshot' | 'process'>,
  scenario: DiagnosticScenario
): IoPoint[] {
  const valid = axis.quality === 'valid',
    run = context.snapshot.running;
  const bools: [IoPoint['kind'], string, boolean][] = [
    ['DI', '启动条件', run],
    ['DI', '空转条件', context.process.engineering.webCoasting],
    ['DI', '联动条件', run],
    ['DI', '气压允许', scenario !== 'signal'],
    ['DI', '急停链允许', scenario !== 'signal'],
    ['DI', '拉绳允许', true],
    ['DI', '限位', false],
    ['DI', '压辊到位', context.process.engineering.pressEngaged],
    ['DI', '切刀到位', false],
    ['DI', '接料检测', false],
    ['DI', '回转到位', true],
    ['DI', '轴切换到位', true],
    ['DO', '套印灯', run],
    ['DO', '递墨联动', run],
  ];
  const points: IoPoint[] = bools.map(([kind, name, on], i) => ({
    id: `${axis.id}:${kind}:${i}`,
    kind,
    name,
    module: kind === 'DI' ? 'M01' : 'M02',
    channel: `CH${String(i + 1).padStart(2, '0')}`,
    raw: valid ? String(Number(on)) : '—',
    value: valid ? (on ? '动作' : '断开') : '未知',
    state: valid ? '有效' : '未知',
  }));
  points.push(
    {
      id: axis.id + ':AI',
      kind: 'AI',
      name: '张力反馈',
      module: 'M03',
      channel: 'CH01',
      raw:
        valid && axis.values.tension !== null
          ? String(Math.round((axis.values.tension / 500) * 10000))
          : '—',
      value:
        valid && axis.values.tension !== null
          ? axis.values.tension.toFixed(1) + ' N'
          : '未知／不适用',
      state: valid ? '有效' : '未知',
    },
    {
      id: axis.id + ':AO',
      kind: 'AO',
      name: '张力目标',
      module: 'M04',
      channel: 'CH01',
      raw:
        valid && axis.tensionTarget !== null
          ? String(Math.round((axis.tensionTarget / 500) * 10000))
          : '—',
      value:
        valid && axis.tensionTarget !== null
          ? axis.tensionTarget.toFixed(1) + ' N'
          : '未知／不适用',
      state: valid ? '有效' : '未知',
    },
    {
      id: axis.id + ':spare',
      kind: 'DI',
      name: '备用通道（未映射）',
      module: 'M01',
      channel: 'CH16',
      raw: '—',
      value: '未配置',
      state: '不适用',
    }
  );
  const reel =
    !axis.id.startsWith('PU') &&
    context.process.reels.find(
      (r) => r.id === (axis.id === 'OUT' ? 'rewinder' : 'unwinder') && r.active
    );
  const zone =
    !axis.id.startsWith('PU') && context.process.engineering.zones[axis.id === 'OUT' ? 2 : 1];
  const variables: [string, string][] = [
    ['整机运行条件', run ? '运行' : '停机'],
    ['零速', context.snapshot.speed === 0 ? '是' : '否'],
    ['各色联动', run ? '投入' : '停止'],
    ['报警灯', axis.latched ? '亮' : '灭'],
    ['张力投入', zone ? (zone.engaged ? '投入' : '退出') : '不适用'],
    ['摆辊', zone ? (zone.dancerPercent?.toFixed(1) ?? '未知') : '不适用'],
    ['卷径', reel ? reel.diameter + ' mm' : '不适用'],
    ['料膜速度', context.snapshot.speed.toFixed(1) + ' m/min'],
    ['刮刀速度', '不支持'],
    ['版辊速度', '不支持'],
  ];
  for (const p of points)
    if (['AI', 'AO'].includes(p.kind) && axis.id.startsWith('PU')) {
      p.raw = '—';
      p.value = '不适用：此轴无牵引张力映射';
      p.state = '不适用';
    }
  points.push(
    ...variables.map(([name, value], i) => ({
      id: axis.id + ':var' + i,
      kind: '内部' as const,
      name,
      module: '逻辑状态',
      channel: '—',
      raw: '—',
      value: valid ? value : '未知',
      state: !valid ? '未知' : ['不支持', '不适用'].includes(value) ? value : '有效',
    }))
  );
  return points;
}
/** Split at missing or explicitly invalid buckets; no lines across lost frames. */
export function trendSegments(
  samples: DiagnosticBucket[],
  axis: string,
  metric: DiagnosticMetric,
  from: number,
  to: number
) {
  const segments: { at: number; min: number; max: number; last: number }[][] = [];
  let part: { at: number; min: number; max: number; last: number }[] = [];
  for (const s of samples
    .filter((s) => s.axis === axis && s.at >= from && s.at <= to)
    .sort((a, b) => a.at - b.at)) {
    const value = s.values[metric];
    if (s.gap || !value) {
      if (part.length) segments.push(part);
      part = [];
      continue;
    }
    if (part.length && s.at - part.at(-1)!.at > 7500) {
      segments.push(part);
      part = [];
    }
    part.push({ at: s.at, ...value });
  }
  if (part.length) segments.push(part);
  return segments;
}
