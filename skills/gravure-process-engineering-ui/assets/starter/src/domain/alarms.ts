import type { Snapshot } from './machine';

export interface AlarmEvent {
  type: 'occurred' | 'recovered' | 'acknowledged' | 'reset';
  at: number;
  source: 'mock-condition' | 'person';
  requestId?: string;
  actor?: string;
}
export interface AlarmRecord {
  diagnosticAxis?: string;
  diagnosticIdentity?: { vendor: string; model: string; firmware: string };
  id: string;
  sourceId: string;
  title: string;
  message: string;
  scope: 'machine' | 'unit' | 'signal' | 'tension';
  deviceId?: string;
  faultCode?: string;
  conditionSource?: 'snapshot' | 'demo';
  recoveredAt?: number;
  closedAt?: number;
  events?: AlarmEvent[];
  severity: 'warning' | 'stop';
  occurredAt: number;
  active: boolean;
  acknowledged: boolean;
  resetRequired: boolean;
  resetAt?: number;
  // Offline acknowledgement cannot close a pending record until fresh state returns.
  closurePending?: boolean;
  operationPending?: string;
  closedRevision?: number;
}
export const needsAction = (alarm: AlarmRecord) =>
  alarm.active ||
  !alarm.acknowledged ||
  alarm.resetRequired ||
  !!alarm.closurePending ||
  !!alarm.operationPending;
export function conditionText(alarm: AlarmRecord, fresh = true) {
  if (needsAction(alarm) && (!fresh || alarm.closurePending)) return '当前故障条件未知';
  return alarm.active ? '故障中' : '已恢复';
}
export const canReset = (alarm: AlarmRecord, fresh = true) =>
  fresh &&
  !alarm.closurePending &&
  !alarm.operationPending &&
  alarm.resetRequired &&
  !alarm.active &&
  alarm.acknowledged;
export function lifecycleText(alarm: AlarmRecord) {
  if (alarm.active) return alarm.acknowledged ? '活动 / 已确认' : '活动 / 待确认';
  if (!alarm.acknowledged) return '已恢复 / 待确认';
  if (alarm.resetRequired) return '已恢复 / 待复位';
  return alarm.resetAt ? '已复位 / 已关闭' : '已恢复 / 已关闭';
}
export function resetAlarm(alarm: AlarmRecord, fresh: boolean) {
  if (!canReset(alarm, fresh)) return false;
  alarm.resetRequired = false;
  alarm.resetAt = Date.now();
  return true;
}
// Each occurrence retains its own acknowledgement. Stale data cannot clear a condition.
export function syncAlarms(records: AlarmRecord[], snapshot: Snapshot) {
  if (snapshot.quality !== 'valid') return;
  const activeSources = new Set(snapshot.units.filter((unit) => unit.alarm).map((unit) => unit.id));
  for (const record of records) {
    const wasOpen = needsAction(record);
    delete record.closurePending;
    if (record.conditionSource !== 'demo' && record.active && !activeSources.has(record.sourceId)) {
      record.active = false;
      record.recoveredAt = snapshot.updatedAt;
      (record.events ??= []).push({
        type: 'recovered',
        at: snapshot.updatedAt,
        source: 'mock-condition',
      });
    }
    if (!needsAction(record))
      record.closedAt ??= wasOpen
        ? snapshot.updatedAt
        : (record.resetAt ?? record.recoveredAt ?? record.occurredAt);
  }
  for (const sourceId of activeSources) {
    if (
      records.some(
        (record) =>
          record.sourceId === sourceId &&
          record.scope === 'unit' &&
          record.conditionSource !== 'demo' &&
          record.active
      )
    )
      continue;
    records.unshift({
      id: `${sourceId}:${snapshot.updatedAt}:${records.length}`,
      sourceId,
      scope: 'unit',
      faultCode: 'REG.001',
      conditionSource: 'snapshot',
      events: [{ type: 'occurred', at: snapshot.updatedAt, source: 'mock-condition' }],
      severity: 'warning',
      title: '纵向套准偏差超限',
      message: '模拟偏差 +0.180 mm，演示阈值 ±0.050 mm。检查套准状态；确认不会消除故障条件。',
      occurredAt: snapshot.updatedAt,
      active: true,
      acknowledged: false,
      resetRequired: false,
    });
  }
}

export const alarmOperationPending = (status: string) =>
  ['requested', 'accepted', 'readback', 'unknown'].includes(status);
export const operationStatusText = (status: string) =>
  ({
    requested: '请求中',
    accepted: '已受理',
    readback: '已读回',
    completed: '已完成',
    rejected: '已拒绝',
    unknown: '结果未知，待核对',
    'not-applied': '已核对未生效',
  })[status] ?? status;

/** A query snapshot freezes membership, not the live state of its records. */
export function alarmHistoryIds(
  records: AlarmRecord[],
  code = '',
  asOf = Infinity,
  revision = Infinity
) {
  return records
    .filter(
      (a) =>
        !needsAction(a) &&
        (a.closedAt ?? a.occurredAt) <= asOf &&
        (a.closedRevision ?? 0) <= revision &&
        (!code.trim() || a.faultCode === code.trim())
    )
    .sort((a, b) => b.occurredAt - a.occurredAt || a.id.localeCompare(b.id))
    .map((a) => a.id);
}
