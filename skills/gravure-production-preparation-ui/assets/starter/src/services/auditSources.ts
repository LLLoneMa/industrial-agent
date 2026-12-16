import type { AuditRecord, AuditStatus, AuditValue } from '../domain/audit';
import type { Identity, Operation } from '../domain/services';
import type { SettingsState } from '../domain/settings';
import type { DiagnosticsState } from '../domain/diagnostics';
import type { DeviationStatisticsState } from '../domain/deviationStatistics';
import type { AccountEvent } from './accounts';
import type { ProcessSnapshot } from '../domain/process';
import { AuditJournal } from './audit';
const scalar = (v: unknown): AuditValue | undefined =>
  v === null || ['string', 'number', 'boolean'].includes(typeof v) ? (v as AuditValue) : undefined;
export const actorSnapshot = (i?: Pick<Identity, 'id' | 'name' | 'role'>) =>
  i && i.id !== 'unidentified' ? { id: i.id, name: i.name, role: i.role } : undefined;
export function changes(before: Record<string, unknown> = {}, after: Record<string, unknown> = {}) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((field) => ({ field, before: scalar(before[field]), after: scalar(after[field]) }))
    .filter((c) => c.before !== undefined || c.after !== undefined);
}
export function observedStatus(status: string): AuditStatus {
  if (
    [
      'requested',
      'accepted',
      'readback',
      'completed',
      'rejected',
      'unknown',
      'partial',
      'not-applied',
      'cancelled',
    ].includes(status)
  )
    return status as AuditStatus;
  if (['pending', 'running', 'searching'].includes(status)) return 'accepted';
  if (['locked', 'confirmed'].includes(status)) return 'completed';
  if (['failed', 'no-result', 'interrupted', 'blocked'].includes(status)) return 'rejected';
  return 'unknown';
}
/** Observe only named committed service records. No credentials, recipe payloads or samples enter the journal. */
export function auditStorage(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  journal: AuditJournal,
  deviceId: string
) {
  const prefix = `gravure-workspace-demo:${deviceId.toLowerCase()}:`,
    seen = new Map<string, string>();
  function observe(key: string, raw: string | null) {
    const lower = key.toLowerCase();
    if (
      !lower.startsWith(prefix) ||
      !/:(runtime|settings|accounts|diagnostics|deviation-statistics|process):v1$/.test(lower)
    )
      return;
    if (raw === null) {
      if (seen.has(key))
        journal.sourceError(key, '原始记录来源缺失 / Original record source missing');
      return;
    }
    if (seen.get(key) === raw) {
      journal.sourceError(key, '');
      return;
    }
    try {
      const d = JSON.parse(raw);
      const base = (
        id: string,
        at: number,
        action: string,
        target: string,
        actor?: AuditRecord['actor']
      ): AuditRecord => ({
        id,
        deviceId,
        at,
        updatedAt: at,
        category: 'device',
        action,
        target,
        actor: actorSnapshot(actor),
        source: actor ? 'person' : 'unidentified',
        status: 'completed',
        changes: [],
        timeline: [],
      });
      if (lower.endsWith(':runtime:v1')) {
        if (!Array.isArray(d.operations)) throw Error('Invalid operations');
        for (const r of d.operations as Operation[]) {
          const a = base(`runtime:${r.id}`, r.requestedAt, r.action, r.target, r.actorSnapshot);
          a.requestId = r.id;
          a.updatedAt = r.updatedAt;
          a.status = r.status;
          a.reason = r.reason;
          a.changes =
            r.action === 'set-tension'
              ? [
                  {
                    field: 'tension',
                    before: (r as Operation & { beforeValue?: number }).beforeValue,
                    after: r.value,
                    actual: r.readback,
                  },
                ]
              : changes(r.before, r.after);
          a.timeline = r.transitions?.map((t) => ({
            at: t.at,
            status: t.status,
            detail: t.reason,
          })) ?? [{ at: r.updatedAt, status: r.status }];
          if (r.alarmSnapshot) a.related = { alarmId: r.target, code: r.alarmSnapshot.faultCode };
          journal.capture(a);
        }
      } else if (lower.endsWith(':settings:v1')) {
        if (!Array.isArray(d.requests)) throw Error('Invalid settings requests');
        for (const r of (d as SettingsState).requests) {
          const a = base(`settings:${r.id}`, r.at, `settings-${r.kind}`, r.target, r.actor);
          a.category = r.kind === 'maintenance' ? 'device' : 'parameters';
          a.requestId = r.id;
          a.status = r.status;
          a.changes = r.changes
            .map((c) => ({
              ...c,
              actual: r.results.find((x) => x.key === c.key)?.value,
              field: c.key,
            }))
            .map(({ field, before, after, actual }) => ({ field, before, after, actual }));
          a.timeline = r.transitions.map((status) => ({ status }));
          journal.capture(a);
        }
      } else if (lower.endsWith(':diagnostics:v1')) {
        if (!Array.isArray(d.requests)) throw Error('Invalid drive requests');
        for (const r of (d as DiagnosticsState).requests) {
          const a = base(`diagnostics:${r.id}`, r.at, 'drive-confirm', r.target, r.actor);
          a.requestId = r.id;
          a.status = r.status;
          a.updatedAt = r.updatedAt;
          a.reason = r.reason;
          a.changes = [{ field: 'faultActive', before: r.before, after: r.after }];
          a.timeline = r.transitions.map((t) => ({ ...t }));
          a.related = { axis: r.target, code: r.faultCode };
          journal.capture(a);
        }
      } else if (lower.endsWith(':deviation-statistics:v1')) {
        for (const r of (d as DeviationStatisticsState).events ?? []) {
          const a = base(
            `statistics:${r.id}`,
            r.at,
            `statistics-${r.action}`,
            r.targets.join(', '),
            r.actor
          );
          a.category = r.action === 'settings' ? 'parameters' : 'device';
          a.source = r.source === 'process' ? 'automatic' : a.source;
          a.requestId = r.id;
          a.reason = r.trigger;
          a.timeline = [{ at: r.at, status: 'completed' }];
          a.changes =
            r.action === 'settings'
              ? [
                  {
                    field: 'rules',
                    before: JSON.stringify(r.beforeOptions),
                    after: JSON.stringify(r.afterOptions),
                  },
                ]
              : r.before.flatMap((v) => [
                  { field: `${v.key}.valid`, before: v.valid, after: 0 },
                  { field: `${v.key}.within`, before: v.within, after: 0 },
                ]);
          journal.capture(a);
        }
      } else if (lower.endsWith(':accounts:v1')) {
        if (!Array.isArray(d.events)) throw Error('Invalid account events');
        for (const r of d.events as AccountEvent[]) {
          const failedLogin = r.action === 'login' && r.result !== 'completed';
          const a = base(
            `accounts:${r.id}`,
            r.at,
            r.action,
            failedLogin ? 'authentication' : r.target,
            failedLogin ? undefined : r.actor
          );
          a.category = 'accounts';
          a.status = observedStatus(r.result);
          a.timeline = [{ at: r.at, status: a.status }];
          const extra = r as AccountEvent & { changes?: AuditRecord['changes'] };
          a.changes = extra.changes ?? [];
          journal.capture(a);
        }
      } else if (lower.endsWith(':process:v1')) {
        updateProcessRecords(journal, d as ProcessSnapshot);
        for (const r of (d as ProcessSnapshot).reelEvents ?? []) {
          // Human reel operations are captured by the service wrapper with full identity.
          if (r.operator || r.action !== 'length-warning') continue;
          const a = base(`reel:${r.id}`, r.at, 'reel-length-warning', `${r.reelId}:${r.axis}`);
          a.source = 'automatic';
          a.reason = r.detail;
          a.timeline = [{ at: r.at, status: 'completed' }];
          journal.capture(a);
        }
      }
      seen.set(key, raw);
      journal.sourceError(key, '');
    } catch {
      journal.sourceError(
        key,
        '部分操作记录来源不可用，不能保证完整性 / Some record sources are unavailable; completeness cannot be confirmed'
      );
    }
  }
  const watched = (key: string) =>
    key.toLowerCase().startsWith(prefix) &&
    /:(runtime|settings|accounts|diagnostics|deviation-statistics|process):v1$/.test(
      key.toLowerCase()
    );
  return {
    getItem(key: string) {
      try {
        const raw = storage.getItem(key);
        observe(key, raw);
        return raw;
      } catch (e) {
        if (watched(key))
          journal.sourceError(key, '原始记录读取失败 / Original record read failed');
        throw e;
      }
    },
    setItem(key: string, value: string) {
      try {
        storage.setItem(key, value);
        observe(key, value);
      } catch (e) {
        if (watched(key))
          journal.sourceError(key, '原始记录保存失败 / Original record save failed');
        throw e;
      }
    },
  };
}
export function updateProcessRecords(journal: AuditJournal, state: ProcessSnapshot) {
  for (const record of journal
    .captured()
    .filter((r) => r.binding && ['accepted', 'unknown', 'requested'].includes(r.status))) {
    const b = record.binding!;
    const native =
      b.kind === 'lock'
        ? state.locks.find((x) => x.unitId === b.target)
        : b.kind === 'correction'
          ? state.corrections.find((x) => x.id === b.nativeId)
          : b.kind === 'phase'
            ? state.phaseRestore
            : b.kind === 'preregister'
              ? state.preRegister
              : undefined;
    if (
      !native ||
      (b.kind === 'phase' && 'unitId' in native && native.unitId !== b.target) ||
      (b.kind === 'preregister' && 'id' in native && native.id !== b.nativeId)
    )
      continue;
    const status = observedStatus(native.status);
    if (status === record.status && native.reason === record.reason) continue;
    record.status = status;
    record.updatedAt = native.updatedAt;
    record.reason = native.reason;
    record.timeline.push({ at: native.updatedAt, status, detail: native.reason });
    if ('applied' in native)
      record.changes.push({ field: 'appliedCorrection', actual: native.applied });
    if ('targetResults' in native)
      record.changes.push({ field: 'targetResults', actual: JSON.stringify(native.targetResults) });
    journal.capture(record);
  }
}
