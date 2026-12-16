import type { Identity } from '../domain/services';
import type { AuditFilter, AuditRecord, AuditPage, AuditExport, AuditPort } from '../domain/audit';
import { recordId } from '../domain/recordId';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
const copy = <T>(value: T): T => structuredClone(value);
interface Journal {
  startedAt?: number;
  version: 1;
  deviceId: string;
  revision: number;
  archives: { key: string; count: number }[];
  entries: AuditRecord[];
}
const statuses = [
  'requested',
  'accepted',
  'readback',
  'completed',
  'rejected',
  'unknown',
  'partial',
  'not-applied',
  'cancelled',
];
const categories = ['device', 'parameters', 'configuration', 'accounts'];
function validRecord(r: AuditRecord, deviceId: string) {
  return (
    r &&
    r.deviceId === deviceId &&
    typeof r.id === 'string' &&
    categories.includes(r.category) &&
    statuses.includes(r.status) &&
    typeof r.action === 'string' &&
    typeof r.target === 'string' &&
    Number.isFinite(r.at) &&
    Number.isFinite(r.updatedAt) &&
    Array.isArray(r.changes) &&
    r.changes.every(
      (c) =>
        c &&
        typeof c.field === 'string' &&
        [c.before, c.after, c.actual].every(
          (v) => v === undefined || v === null || ['string', 'number', 'boolean'].includes(typeof v)
        )
    ) &&
    Array.isArray(r.timeline) &&
    r.timeline.every(
      (t) =>
        t &&
        typeof t.status === 'string' &&
        (t.at === undefined || Number.isFinite(t.at)) &&
        (t.detail === undefined || typeof t.detail === 'string')
    ) &&
    (r.reason === undefined || typeof r.reason === 'string') &&
    ['person', 'automatic', 'physical', 'unidentified'].includes(r.source) &&
    (!r.actor ||
      (typeof r.actor.id === 'string' &&
        typeof r.actor.name === 'string' &&
        ['admin', 'operator', 'technician'].includes(r.actor.role)))
  );
}
export function cleanFilter(f: AuditFilter): AuditFilter {
  if (
    (f.from !== undefined && !Number.isFinite(f.from)) ||
    (f.to !== undefined && !Number.isFinite(f.to)) ||
    (f.from !== undefined && f.to !== undefined && f.from > f.to)
  )
    throw Error('时间范围无效 / Invalid time range');
  if (f.category && !categories.includes(f.category))
    throw Error('记录分类无效 / Invalid category');
  if (f.status && !statuses.includes(f.status)) throw Error('结果筛选无效 / Invalid result filter');
  return {
    category: f.category,
    from: f.from,
    to: f.to,
    actor: f.actor?.trim(),
    target: f.target?.trim(),
    action: f.action?.trim(),
    status: f.status,
    requestId: f.requestId?.trim(),
  };
}
export class AuditJournal implements AuditPort {
  private key: string;
  private db: Journal;
  private records = new Map<string, AuditRecord>();
  private failure = '';
  private pending = new Map<string, AuditRecord>();
  private loaded = false;
  private grants = new Map<
    string,
    { preview: AuditExport; actor: Identity; rows: AuditRecord[] }
  >();
  private sources = new Map<string, string>();
  constructor(
    private storage: StoragePort,
    private deviceId: string,
    private identity: () => Identity,
    private segmentSize = 200
  ) {
    this.key = `gravure-workspace-demo:${deviceId.toLowerCase()}:audit:v1`;
    this.db = this.empty();
    this.load();
  }
  private empty(): Journal {
    return {
      version: 1,
      startedAt: Date.now(),
      deviceId: this.deviceId,
      revision: 0,
      archives: [],
      entries: [],
    };
  }
  private load() {
    try {
      const raw = this.storage.getItem(this.key);
      const db = raw ? (JSON.parse(raw) as Journal) : this.empty();
      if (
        db.version !== 1 ||
        db.deviceId !== this.deviceId ||
        !Number.isInteger(db.revision) ||
        !Array.isArray(db.archives) ||
        !Array.isArray(db.entries)
      )
        throw Error('Invalid journal');
      const all: AuditRecord[] = [];
      for (const part of db.archives) {
        if (
          typeof part.key !== 'string' ||
          !part.key.startsWith(this.key + ':segment:') ||
          !Number.isInteger(part.count)
        )
          throw Error('Invalid archive');
        const entries = JSON.parse(this.storage.getItem(part.key) ?? 'null');
        if (!Array.isArray(entries) || entries.length !== part.count)
          throw Error('Missing archive');
        all.push(...entries);
      }
      all.push(...db.entries);
      if (!all.every((r) => validRecord(r, this.deviceId))) throw Error('Invalid record');
      this.db = db;
      this.records = new Map(all.map((r) => [r.id, r]));
      this.failure = '';
      this.loaded = true;
    } catch {
      this.failure =
        '操作记录不可用：存储读取失败、内容损坏或归档缺失 / Records unavailable: storage failure, corrupt data or missing archive';
      this.loaded = false;
    }
  }
  sourceError(source: string, error: string) {
    if (error) this.sources.set(source, error);
    else this.sources.delete(source);
  }
  error() {
    return [this.failure, ...this.sources.values()].filter(Boolean).join('；');
  }
  private authorize() {
    const actor = this.identity();
    if (!actor.active || !actor.privilegedActive || actor.role !== 'admin') {
      const at = Date.now();
      this.capture({
        id: `denied:${recordId()}`,
        deviceId: this.deviceId,
        category: 'accounts',
        action: 'records-access-denied',
        target: this.deviceId,
        source: actor.active ? 'person' : 'unidentified',
        actor: actor.active ? { id: actor.id, name: actor.name, role: actor.role } : undefined,
        at,
        updatedAt: at,
        status: 'rejected',
        changes: [],
        timeline: [{ at, status: 'rejected' }],
      });
      throw Error('需要有效管理员授权 / Active administrator required');
    }
    return copy(actor);
  }
  /** Internal sink. Failures never change the result of an already executed device action. */
  capture(record: AuditRecord) {
    if (!validRecord(record, this.deviceId)) {
      this.sourceError('format', '操作记录格式无效 / Invalid record format');
      return;
    }
    const previous = this.pending.get(record.id) ?? this.records.get(record.id);
    if (previous && JSON.stringify(previous) === JSON.stringify(record)) return;
    this.pending.set(record.id, copy(record));
    this.flush();
  }
  private flush() {
    if (!this.loaded || !this.pending.size || this.failure) return;
    try {
      const raw = this.storage.getItem(this.key);
      if ((raw ? JSON.parse(raw).revision : 0) !== this.db.revision)
        throw Error('Concurrent journal change');
      const next = copy(this.db);
      const queued = [...this.pending.values()];
      next.entries.push(...queued);
      next.revision++;
      while (next.entries.length > this.segmentSize) {
        const entries = next.entries.splice(0, this.segmentSize);
        const key = `${this.key}:segment:${recordId()}`;
        this.storage.setItem(key, JSON.stringify(entries));
        next.archives.push({ key, count: entries.length });
      }
      this.storage.setItem(this.key, JSON.stringify(next));
      this.db = next;
      for (const r of queued) this.records.set(r.id, r);
      this.pending.clear();
      this.failure = '';
    } catch {
      this.failure =
        '操作记录尚未保存，可能存在缺口；恢复存储后重试读取与保存 / Records not saved; gaps may exist. Retry after storage recovers';
    }
  }
  reload() {
    this.authorize();
    this.load();
    this.flush();
  }
  /** Collector-only access; no UI receives this sink. */
  captured() {
    return [...new Map([...this.records, ...this.pending]).values()].map(copy);
  }
  private select(filter: AuditFilter) {
    if (this.error()) throw Error(this.error());
    const f = cleanFilter(filter);
    return [...this.records.values()]
      .filter(
        (r) =>
          (!f.category || r.category === f.category) &&
          (f.from === undefined || r.at >= f.from) &&
          (f.to === undefined || r.at <= f.to) &&
          (!f.actor || r.actor?.id === f.actor || (!r.actor && f.actor === 'unidentified')) &&
          (!f.target || r.target.toLowerCase().includes(f.target.toLowerCase())) &&
          (!f.action || r.action === f.action) &&
          (!f.status || r.status === f.status) &&
          (!f.requestId || (r.requestId ?? '').includes(f.requestId))
      )
      .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  }
  query(filter: AuditFilter = {}, page = 1, pageSize = 20): AuditPage {
    this.authorize();
    const rows = this.select(filter);
    const size = [10, 20, 50].includes(pageSize) ? pageSize : 20;
    const current = Math.max(
      1,
      Math.min(Math.ceil(rows.length / size) || 1, Math.floor(page) || 1)
    );
    return {
      rows: copy(rows.slice((current - 1) * size, current * size)),
      total: rows.length,
      page: current,
      pageSize: size,
      revision: this.db.revision,
      startedAt: this.db.startedAt,
      actors: [
        ...new Map(
          [...this.records.values()]
            .filter((r) => r.actor)
            .map((r) => [r.actor!.id, { id: r.actor!.id, name: r.actor!.name }])
        ).values(),
      ],
      actions: [...new Set([...this.records.values()].map((r) => r.action))].sort(),
    };
  }
  detail(id: string) {
    this.authorize();
    if (this.error()) throw Error(this.error());
    const r = this.records.get(id);
    return r ? copy(r) : undefined;
  }
  prepareExport(filter: AuditFilter): AuditExport {
    const actor = this.authorize(),
      rows = this.select(filter);
    const preview: AuditExport = {
      token: recordId(),
      deviceId: this.deviceId,
      at: Date.now(),
      filter: cleanFilter(filter),
      count: rows.length,
    };
    this.grants.clear();
    this.grants.set(preview.token, { preview, actor, rows: copy(rows) });
    return copy(preview);
  }
  confirmExport(token: string) {
    const actor = this.authorize(),
      grant = this.grants.get(token);
    this.grants.delete(token);
    if (
      !grant ||
      grant.actor.id !== actor.id ||
      grant.actor.generation !== actor.generation ||
      Date.now() - grant.preview.at > 300000
    )
      throw Error('导出确认已失效，请重新预览 / Export confirmation expired; preview again');
    if (this.error()) throw Error(this.error());
    const at = Date.now();
    const event: AuditRecord = {
      id: `export:${recordId()}`,
      deviceId: this.deviceId,
      category: 'accounts',
      action: 'records-export',
      target: this.deviceId,
      source: 'person',
      actor: { id: actor.id, name: actor.name, role: actor.role },
      at,
      updatedAt: at,
      status: 'completed',
      changes: [
        { field: 'count', after: grant.rows.length },
        { field: 'filter', after: JSON.stringify(grant.preview.filter) },
      ],
      timeline: [
        {
          at,
          status: 'completed',
          detail: 'Export prepared; file saving is confirmed by the browser',
        },
      ],
    };
    this.capture(event);
    if (this.error()) {
      event.status = 'rejected';
      event.reason =
        '导出中止：记录未保存，未生成下载 / Export aborted: record not saved; no download generated';
      event.timeline = [{ at, status: 'rejected', detail: event.reason }];
      this.capture(event);
      throw Error(this.error());
    }
    return {
      deviceId: this.deviceId,
      exportedAt: at,
      filter: copy(grant.preview.filter),
      records: grant.rows.map((r) =>
        copy({
          id: r.id,
          deviceId: r.deviceId,
          category: r.category,
          action: r.action,
          target: r.target,
          source: r.source,
          actor: r.actor ? { id: r.actor.id, name: r.actor.name, role: r.actor.role } : undefined,
          at: r.at,
          updatedAt: r.updatedAt,
          status: r.status,
          requestId: r.requestId,
          changes: r.changes.map((c) => ({
            field: c.field,
            before: c.before,
            after: c.after,
            actual: c.actual,
          })),
          timeline: r.timeline.map((t) => ({ at: t.at, status: t.status, detail: t.detail })),
          reason: r.reason,
          related: r.related
            ? { alarmId: r.related.alarmId, code: r.related.code, axis: r.related.axis }
            : undefined,
        })
      ),
    };
  }
}
