const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
import {
  parameters,
  validateParameter,
  type SettingsState,
  type Change,
  type SettingsRequest,
  type Value,
  type Scope,
  type Backup,
  type SettingsOutcome,
  type HealthScenario,
  type Locale,
} from '../domain/settings';
import type { Identity } from '../domain/services';
import type { Snapshot } from '../domain/machine';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
import { recordId } from '../domain/recordId';
export interface SettingsContext {
  identity: Identity;
  snapshot: Snapshot;
  blocked: string;
  axes?: { unwind: number; rewind: number };
}
export class MockSettings {
  private db: SettingsState;
  private failure = '';
  private guard: (kind: SettingsRequest['kind'], target?: string) => string = () => '';
  private outcome: SettingsOutcome = 'success';
  private jobs = new Map<string, SettingsOutcome>();
  private healthScenario: HealthScenario = 'normal';
  constructor(
    private storage: StoragePort,
    private device: string,
    private context: () => SettingsContext
  ) {
    const now = Date.now();
    this.db = {
      version: 1,
      revision: 0,
      values: {},
      effective: {},
      system: { ip: '192.168.10.20', node: 1, vpn: false, offset: 0 },
      runtimeHours: 0,
      lastTick: now,
      locale: 'zh',
      requests: [],
      backups: [],
      drafts: {},
      maintenance: [
        {
          id: 'monthly',
          name: '月度检查',
          en: 'Monthly inspection',
          basis: 'calendar',
          interval: 30,
          lastAt: now,
          lastHours: 0,
          generation: 0,
          instructions: '核对清洁、紧固及现场维护记录。演示项目，实际步骤以设备手册为准。',
          instructionsEn:
            'Check cleaning, fasteners and maintenance records. Demo only; follow the machine manual.',
        },
        {
          id: 'quarterly',
          name: '季度运行保养',
          en: 'Quarterly service',
          basis: 'runtime',
          interval: 500,
          lastAt: now,
          lastHours: 0,
          generation: 0,
          instructions: '检查运行部件及润滑记录。500小时仅为Mock周期。',
          instructionsEn:
            'Check moving parts and lubrication records. 500 hours is a Mock interval.',
        },
        {
          id: 'halfyear',
          name: '半年检查',
          en: 'Half-year inspection',
          basis: 'calendar',
          interval: 180,
          lastAt: now,
          lastHours: 0,
          generation: 0,
          instructions: '核对半年维护清单。180天仅为Mock周期。',
          instructionsEn: 'Review the half-year checklist. 180 days is a Mock interval.',
        },
      ],
    };
    this.reload();
  }
  private key() {
    return `gravure-workspace-demo:${this.device.toLowerCase()}:settings:v1`;
  }
  setGuard(guard: (kind: SettingsRequest['kind'], target?: string) => string) {
    this.guard = guard;
  }
  read() {
    const d = copy(this.db);
    for (const p of this.catalog()) {
      d.values[p.id] ??= p.initial;
      d.effective[p.id] ??= p.initial;
    }
    return d;
  }
  catalog() {
    const c = this.context();
    return parameters(c.snapshot.units.length).filter(
      (p) =>
        !(p.id === 'stop.unwindB' && c.axes?.unwind === 1) &&
        !(p.id === 'stop.rewindB' && c.axes?.rewind === 1)
    );
  }
  error() {
    return this.failure;
  }
  reload() {
    try {
      const raw = this.storage.getItem(this.key());
      if (raw) {
        const d = JSON.parse(raw) as SettingsState;
        if (
          d.version !== 1 ||
          !Number.isInteger(d.revision) ||
          !d.values ||
          !d.effective ||
          !d.system ||
          !Array.isArray(d.requests) ||
          !Array.isArray(d.maintenance) ||
          !Array.isArray(d.backups) ||
          !d.drafts ||
          !Number.isFinite(d.runtimeHours) ||
          !Number.isFinite(d.lastTick)
        )
          throw Error('格式无效');
        const scalar = (v: unknown) =>
          typeof v === 'string' ||
          typeof v === 'boolean' ||
          (typeof v === 'number' && Number.isFinite(v));
        if (
          !Object.values(d.values).every(scalar) ||
          !Object.values(d.effective).every(scalar) ||
          !['zh', 'en'].includes(d.locale) ||
          !Number.isFinite(d.system.node) ||
          typeof d.system.ip !== 'string' ||
          typeof d.system.vpn !== 'boolean' ||
          !Number.isFinite(d.system.offset) ||
          !d.requests.every(
            (r) =>
              r &&
              typeof r.id === 'string' &&
              r.actor &&
              typeof r.actor.id === 'string' &&
              Array.isArray(r.changes) &&
              Array.isArray(r.results) &&
              Array.isArray(r.transitions)
          ) ||
          !d.maintenance.every(
            (m) =>
              m &&
              typeof m.id === 'string' &&
              ['calendar', 'runtime'].includes(m.basis) &&
              Number.isFinite(m.interval) &&
              m.interval > 0 &&
              Number.isFinite(m.lastAt) &&
              Number.isFinite(m.lastHours) &&
              Number.isInteger(m.generation)
          ) ||
          !Object.values(d.drafts).every((v) => v && v.values && typeof v.values === 'object') ||
          !d.backups.every((b) => b && b.values && typeof b.id === 'string')
        )
          throw Error('记录结构无效');
        this.db = d;
      }
      this.db.lastTick = Date.now();
      this.jobs.clear();
      this.failure = '';
      const interrupted = this.db.requests.filter(r => ['requested', 'accepted'].includes(r.status));
      if (interrupted.length) this.transaction(() => {
        for (const r of interrupted) {
          r.status = 'unknown';
          r.transitions.push('reopened: unknown');
        }
      });
    } catch {
      this.failure = '设置记录不可用，请重新读取 / Settings storage unavailable; reload';
    }
  }
  private transaction(action: () => void) {
    if (this.failure) throw Error(this.failure);
    const before = JSON.stringify(this.db);
    try {
      const raw = this.storage.getItem(this.key());
      if (raw && JSON.parse(raw).revision !== this.db.revision)
        throw Error('设置已在其他会话更新，请重新读取 / Settings changed; reload');
      action();
      this.db.revision++;
      this.storage.setItem(this.key(), JSON.stringify(this.db));
    } catch (e) {
      this.db = JSON.parse(before);
      throw e;
    }
  }
  reason(kind: SettingsRequest['kind'] = 'parameters', target?: string) {
    const { identity: i, snapshot: s, blocked } = this.context();
    if (this.failure) return this.failure;
    if (
      !i.active ||
      !i.privilegedActive ||
      (kind === 'maintenance' ? !['admin', 'technician'].includes(i.role) : i.role !== 'admin')
    )
      return '当前身份无有效授权 / Active authorization required';
    const guard = this.guard(kind, target);
    if (blocked || guard) return blocked || guard;
    if (s.quality !== 'valid' || Date.now() - s.updatedAt > 5000)
      return '设备数据无效或过期 / Device data invalid or stale';
    if (s.running || s.speed !== 0) return '需要设备停止 / Machine must be stopped';
    if (this.db.requests.some((r) => ['requested', 'accepted', 'unknown'].includes(r.status)))
      return '先核对未完成请求 / Reconcile pending request first';
    return '';
  }
  setOutcome(value: SettingsOutcome) {
    this.outcome = value;
  }
  setHealth(value: HealthScenario) {
    this.healthScenario = value;
  }
  health() {
    const stale = this.healthScenario === 'stale',
      missing = this.healthScenario === 'missing';
    return {
      host: this.device,
      at: Date.now() - (stale ? 600000 : 0),
      quality: stale ? 'stale' : missing ? 'unsupported' : 'valid',
      temperature: missing ? null : this.healthScenario === 'hot' ? 85 : 42,
      memoryUsed: missing ? null : 3.2,
      memoryTotal: missing ? null : 8,
      storageFree: missing ? null : this.healthScenario === 'capacity' ? 1 : 86,
      system: 'Mock OS 1.0',
      app: 'Web-HMI 0.1',
      firmware: 'Mock controller 1.0',
      temperatureLimit: 75,
      storageLimit: 5,
    };
  }
  setLocale(locale: Locale) {
    this.transaction(() => {
      this.db.locale = locale;
    });
  }
  saveSystemDraft(values: Record<string, Value>) {
    if (Object.values(values).some((v) => typeof v === 'number' && !Number.isFinite(v)))
      throw Error('系统输入无效，草稿未保存 / Invalid system input; draft not saved');
    const i = this.context().identity;
    if (!i.active || i.role !== 'admin') throw Error('需要管理员 / Administrator required');
    this.transaction(() => {
      this.db.systemDrafts ??= {};
      this.db.systemDrafts[i.id] = {
        values: copy(values),
        base: this.db.systemDrafts[i.id]?.base ?? { ...this.db.system },
      };
    });
  }
  clearSystemDraft() {
    const id = this.context().identity.id;
    this.transaction(() => {
      if (this.db.systemDrafts) delete this.db.systemDrafts[id];
    });
  }
  saveDraft(values: Record<string, Value>) {
    if (Object.values(values).some((v) => typeof v === 'number' && !Number.isFinite(v)))
      throw Error('参数输入无效，草稿未保存 / Invalid input; draft not saved');
    const i = this.context().identity;
    if (!i.active || i.role !== 'admin') throw Error('需要管理员 / Administrator required');
    this.transaction(() => {
      this.db.drafts[i.id] = {
        baseRevision: this.db.revision,
        base: this.db.drafts[i.id]?.base ?? this.read().values,
        values: copy(values),
      };
    });
  }
  clearDraft() {
    const id = this.context().identity.id;
    this.transaction(() => {
      delete this.db.drafts[id];
    });
  }
  changes(values: Record<string, Value>): Change[] {
    const current = this.read();
    return Object.entries(values)
      .filter(([k, v]) => current.values[k] !== v)
      .map(([key, after]) => ({ key, before: current.values[key]!, after }));
  }
  submit(
    kind: SettingsRequest['kind'],
    target: string,
    changes: Change[],
    generation: number,
    maintenanceGeneration?: number
  ) {
    const reason = this.reason(kind, target);
    if (reason) throw Error(reason);
    const { identity: i } = this.context();
    if (i.generation !== generation)
      throw Error('身份已改变，请重新确认 / Identity changed; confirm again');
    if (kind === 'maintenance') {
      const item = this.db.maintenance.find((m) => m.id === target);
      if (!item || item.generation !== maintenanceGeneration)
        throw Error('维护记录已更新 / Maintenance already updated');
      changes = [{ key: target, before: item.generation, after: item.generation + 1 }];
    } else if (kind === 'system') {
      this.validateSystem(changes);
      const draft = this.db.systemDrafts?.[i.id];
      if (
        target !== 'restore-system' &&
        draft &&
        changes.some((c) => draft.base[c.key] !== c.before)
      )
        throw Error('系统草稿基准已改变 / System draft base changed');
    } else {
      const current = this.read();
      if (!changes.length) throw Error('没有变更 / No changes');
      for (const c of changes) {
        const p = this.catalog().find((p) => p.id === c.key);
        if (!p) throw Error('参数不适用当前机型 / Parameter not applicable');
        validateParameter(p, c.after);
        if (current.values[c.key] !== c.before)
          throw Error('参数已改变，请重新预览 / Parameter changed; preview again');
      }
    }
    const stored = this.db.drafts[i.id];
    if (
      kind === 'parameters' &&
      stored?.base &&
      changes.some((c) => stored.base![c.key] !== c.before)
    )
      throw Error('草稿基准已改变，请放弃后重新编辑 / Draft base changed; discard and edit again');
    const request: SettingsRequest = {
      id: recordId(),
      actor: { id: i.id, name: i.name, role: i.role },
      at: Date.now(),
      kind,
      target,
      changes: copy(changes),
      status: 'accepted',
      results: [],
      transitions: ['requested', 'accepted'],
    };
    this.transaction(() => {
      if (kind === 'restore') this.backupInternal(target as Scope);
      if (kind === 'system') this.backupInternal('system');
      this.db.requests.push(request);
    });
    this.jobs.set(request.id, this.outcome);
    return copy(request);
  }
  private validateSystem(changes: Change[]) {
    const s = { ...this.db.system };
    for (const c of changes) {
      if (
        !['ip', 'node', 'vpn', 'offset'].includes(c.key) ||
        s[c.key as keyof typeof s] !== c.before
      )
        throw Error('系统字段已变化 / System field changed');
      (s as Record<string, Value>)[c.key] = c.after;
    }
    if (!changes.length) throw Error('没有变更 / No changes');
    const octets = String(s.ip).split('.');
    if (
      octets.length !== 4 ||
      octets.some((x) => !/^\d{1,3}$/.test(x) || +x > 255) ||
      Number(octets[0]) === 0 ||
      Number(octets[0]) >= 224 ||
      Number(octets[3]) === 0 ||
      Number(octets[3]) === 255
    )
      throw Error('IP格式无效 / Invalid IP');
    if (s.ip === '192.168.10.1' || s.node === 2)
      throw Error('地址冲突：模拟网关/站点已占用 / Address conflict');
    if (
      !Number.isInteger(s.node) ||
      s.node < 1 ||
      s.node > 247 ||
      typeof s.vpn !== 'boolean' ||
      !Number.isFinite(s.offset) ||
      Math.abs(s.offset) > 315360000000
    )
      throw Error('系统参数越界 / Invalid system values');
  }
  private apply(r: SettingsRequest, outcome: SettingsOutcome) {
    const snapshot = this.context().snapshot;
    if (
      snapshot.running ||
      snapshot.speed !== 0 ||
      snapshot.quality !== 'valid' ||
      Date.now() - snapshot.updatedAt > 5000
    )
      outcome = 'reject';
    const apply = outcome === 'success' || outcome === 'timeout-applied' || outcome === 'partial';
    const results = r.changes.map((c, index) => {
      const ok = apply && (outcome !== 'partial' || index % 2 === 0);
      if (ok) {
        if (r.kind === 'maintenance') {
          const m = this.db.maintenance.find((m) => m.id === r.target)!;
          m.lastAt = Date.now();
          m.lastHours = this.db.runtimeHours;
          m.generation++;
        } else if (r.kind === 'system') {
          (this.db.system as Record<string, Value>)[c.key] = c.after;
        } else {
          this.db.values[c.key] = c.after;
          const p = this.catalog().find((p) => p.id === c.key)!;
          if (p.effect === 'immediate' || r.kind === 'enable') this.db.effective[c.key] = c.after;
        }
      }
      return { key: c.key, ok, value: ok ? c.after : c.before };
    });
    r.proof = results;
    r.results = outcome.startsWith('timeout') ? [] : results;
    r.status = outcome.startsWith('timeout')
      ? 'unknown'
      : outcome === 'reject'
        ? 'rejected'
        : outcome === 'partial'
          ? 'partial'
          : 'completed';
    r.transitions.push(...(apply ? ['readback'] : []), r.status);
    if (r.kind === 'parameters' && r.status === 'completed') delete this.db.drafts[r.actor.id];
    if (r.kind === 'system' && r.status === 'completed' && this.db.systemDrafts)
      delete this.db.systemDrafts[r.actor.id];
  }
  advance() {
    const now = Date.now(),
      snapshot = this.context().snapshot,
      delta = Math.max(0, Math.min(now - this.db.lastTick, 2000));
    // No fabricated accumulation while the page was closed or communication invalid.
    if (this.jobs.size || (snapshot.running && snapshot.quality === 'valid' && delta >= 500)) {
      try {
        this.transaction(() => {
          if (snapshot.running && snapshot.quality === 'valid')
            this.db.runtimeHours += delta / 3600000;
          this.db.lastTick = now;
          for (const [id, outcome] of this.jobs) {
            const r = this.db.requests.find((r) => r.id === id)!;
            this.apply(r, outcome);
          }
        });
        this.jobs.clear();
      } catch (e) {
        this.failure = String(e);
      }
    } else this.db.lastTick = now;
  }
  reconcile(id: string) {
    const c = this.context();
    if (c.snapshot.quality !== 'valid' || Date.now() - c.snapshot.updatedAt > 5000)
      throw Error('连接无效，暂不能核对 / Connection unavailable; cannot reconcile');
    const i = c.identity;
    if (!i.active) throw Error('请重新认证 / Reauthenticate');
    const r = this.db.requests.find((r) => r.id === id);
    if (!r || r.status !== 'unknown') throw Error('没有待核对请求 / No unknown request');
    const proof = r.proof;
    if (
      !proof || proof.length !== r.changes.length || !proof.length ||
      proof.some((item, index) => item.key !== r.changes[index]?.key || typeof item.ok !== 'boolean')
    )
      throw Error('缺少原请求独立执行证据，结果仍未知；不能重发 / Missing original execution evidence; result remains unknown; do not resend');
    this.transaction(() => {
      r.results = copy(proof);
      r.status = r.results.every((x) => x.ok)
        ? 'completed'
        : r.results.some((x) => x.ok)
          ? 'partial'
          : 'not-applied';
      r.transitions.push('reconciled', r.status);
      if (r.kind === 'parameters' && r.status === 'completed') delete this.db.drafts[r.actor.id];
      if (r.kind === 'system' && r.status === 'completed' && this.db.systemDrafts)
        delete this.db.systemDrafts[r.actor.id];
    });
  }
  private backupInternal(scope: Scope) {
    const d = this.read();
    const values =
      scope === 'system'
        ? { ...d.system }
        : Object.fromEntries(
            this.catalog()
              .filter((p) => p.scope === scope && !p.readonly)
              .map((p) => [p.id, d.values[p.id]!])
          );
    const b: Backup = {
      software: 'Web-HMI 0.1',
      parameterVersion: 1,
      id: recordId(),
      at: Date.now(),
      device: this.device,
      model: 'Mock gravure',
      version: 1,
      units: this.context().snapshot.units.length,
      scope,
      values,
    };
    this.db.backups.push(b);
    return b;
  }
  backup(scope: Scope) {
    const reason = this.reason('system');
    if (reason) throw Error(reason);
    let result!: Backup;
    this.transaction(() => {
      result = this.backupInternal(scope);
    });
    return copy(result);
  }
  importBackup(raw: string) {
    const reason = this.reason('system');
    if (reason) throw Error(reason);
    const b = JSON.parse(raw) as Backup;
    this.restoreChanges(b);
    this.transaction(() => {
      this.db.backups.push({ ...b, id: recordId() });
    });
  }
  restoreChanges(b: Backup) {
    if (
      b.version !== 1 ||
      b.software !== 'Web-HMI 0.1' ||
      b.parameterVersion !== 1 ||
      b.model !== 'Mock gravure' ||
      b.device !== this.device ||
      b.units !== this.context().snapshot.units.length ||
      !['control', 'machine', 'system'].includes(b.scope) ||
      !b.values ||
      typeof b.values !== 'object'
    )
      throw Error('备份版本、机型或设备不兼容 / Incompatible backup');
    if (b.scope === 'system') {
      const changes = Object.entries(b.values)
        .filter(([k, v]) => (this.db.system as Record<string, Value>)[k] !== v)
        .map(([key, after]) => ({
          key,
          before: (this.db.system as Record<string, Value>)[key]!,
          after,
        }));
      if (changes.length) this.validateSystem(changes);
      return changes;
    }
    for (const [key, value] of Object.entries(b.values)) {
      const p = this.catalog().find((p) => p.id === key && p.scope === b.scope);
      if (!p) throw Error('备份范围不匹配 / Backup scope mismatch');
      validateParameter(p, value);
    }
    return this.changes(b.values);
  }
  restore(b: Backup, generation: number) {
    const changes = this.restoreChanges(b);
    if (b.scope === 'system') {
      const reason = this.reason('system');
      if (reason) throw Error(reason);
      return this.submit('system', 'restore-system', changes, generation);
    }
    return this.submit('restore', b.scope, changes, generation);
  }
}
