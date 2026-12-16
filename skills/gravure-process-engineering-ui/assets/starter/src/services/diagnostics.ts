import { clone } from '../domain/config';
import type { CommandOutcome } from '../domain/services';
import {
  axisCatalog,
  driveBlock,
  metricInfo,
  requestPending,
  type DiagnosticAxis,
  type DiagnosticMetric,
  type DiagnosticScenario,
  type DiagnosticsContext,
  type DiagnosticsPort,
  type DiagnosticsState,
  type DriveRequest,
} from '../domain/diagnostics';
const empty = (): DiagnosticsState => ({
  deviceId: '',
  version: 1,
  revision: 0,
  samples: [],
  requests: [],
  latches: {},
  faultGenerations: {},
});
/** Local Mock only. New telemetry lives here; existing process measurements remain authoritative. */
export class MockDiagnostics implements DiagnosticsPort {
  private guard = () => '';
  setGuard(guard: () => string) {
    this.guard = guard;
  }
  private db = empty();
  private failure = '';
  private scenarioStarted: Record<string, number> = {};
  private scenarios: Record<string, DiagnosticScenario> = {};
  private jobs = new Map<string, { outcome: CommandOutcome; step: number }>();
  private outcome: CommandOutcome = 'success';
  private now = Date.now();
  private lastFlush = 0;
  private key: string;
  constructor(
    private storage: Pick<Storage, 'getItem' | 'setItem'>,
    private deviceId: string,
    private context: () => DiagnosticsContext,
    private alarm: (axis: DiagnosticAxis, active: boolean) => void = () => {}
  ) {
    this.key = `gravure-workspace-demo:${deviceId.toLowerCase()}:diagnostics:v1`;
    this.reload();
  }
  read() {
    return clone(this.db);
  }
  error() {
    return this.failure;
  }
  reload() {
    this.jobs.clear();
    try {
      const raw = this.storage.getItem(this.key);
      const db: DiagnosticsState = raw ? JSON.parse(raw) : { ...empty(), deviceId: this.deviceId };
      if (
        db.deviceId !== this.deviceId ||
        db.version !== 1 ||
        !Number.isInteger(db.revision) ||
        !Array.isArray(db.samples) ||
        !Array.isArray(db.requests) ||
        !db.latches ||
        typeof db.latches !== 'object' ||
        db.samples.some(
          (s) =>
            !s ||
            !Number.isFinite(s.at) ||
            typeof s.axis !== 'string' ||
            !s.values ||
            typeof s.gap !== 'boolean' ||
            Object.values(s.values).some(
              (v) =>
                v !== null &&
                (!v ||
                  !Number.isFinite(v.min) ||
                  !Number.isFinite(v.max) ||
                  !Number.isFinite(v.last))
            )
        ) ||
        db.requests.some(
          (r) =>
            !r ||
            typeof r.id !== 'string' ||
            typeof r.target !== 'string' ||
            !r.actor ||
            !Array.isArray(r.transitions) ||
            ![
              'requested',
              'accepted',
              'readback',
              'completed',
              'rejected',
              'unknown',
              'not-applied',
            ].includes(r.status)
        )
      )
        throw new Error('诊断记录格式损坏');
      db.faultGenerations ??= {};
      this.db = db;
      this.failure = '';
      if (db.requests.some((r) => ['requested', 'accepted', 'readback'].includes(r.status)))
        this.commit(() => {
          for (const r of this.db.requests.filter(requestPending))
            this.transition(r, 'unknown', '会话重开，保留原请求；请核对，未自动重发');
        });
    } catch (e) {
      this.failure = `诊断历史不可用，请恢复存储后重新读取：${String(e)}`;
    }
  }
  recoverMockHistory(): string | null {
    const actor = this.context().identity;
    if (!actor.active || actor.role !== 'admin' || actor.privilegedActive === false)
      throw new Error('需要有效管理员授权才能重建诊断模拟记录');
    // Another tab may have restored the record while the confirmation was open.
    this.reload();
    if (!this.failure) return null;
    if (!this.failure.startsWith('诊断历史不可用')) throw new Error(this.failure);
    const raw = this.storage.getItem(this.key);
    if (raw === null) {
      this.reload();
      return null;
    }
    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch {
      // Invalid JSON cannot expose its requests; the untouched raw value is backed up below.
    }
    const requests =
      saved && typeof saved === 'object' && 'requests' in saved
        ? (saved as { requests: unknown }).requests
        : undefined;
    if (
      this.db.requests.some(requestPending) ||
      (Array.isArray(requests) && requests.some((r) => r && typeof r.status === 'string' &&
        ['requested', 'accepted', 'readback', 'unknown'].includes(r.status)))
    )
      throw new Error('存在未完成轴确认，请先核对原请求，不能重建诊断模拟记录');
    const base = `${this.key}:recovery:${Date.now()}`;
    let backupKey = base;
    for (let index = 1; this.storage.getItem(backupKey) !== null; index++)
      backupKey = `${base}:${index}`;
    this.storage.setItem(backupKey, raw);
    if (this.storage.getItem(backupKey) !== raw)
      throw new Error('原始诊断记录备份失败，未重建');
    if (this.storage.getItem(this.key) !== raw)
      throw new Error('诊断记录已在其他窗口变更，未重建');
    this.storage.setItem(this.key, JSON.stringify({ ...empty(), deviceId: this.deviceId }));
    this.scenarios = {};
    this.scenarioStarted = {};
    this.outcome = 'success';
    this.reload();
    if (this.failure) throw new Error(this.failure);
    return backupKey;
  }
  private commit(change: () => void) {
    if (this.failure) throw new Error(this.failure);
    const previous = clone(this.db);
    try {
      const raw = this.storage.getItem(this.key);
      if (raw && JSON.parse(raw).revision !== this.db.revision)
        throw new Error('记录已在其他窗口变更');
      change();
      this.db.revision++;
      this.storage.setItem(this.key, JSON.stringify(this.db));
    } catch (e) {
      this.db = previous;
      this.failure = `诊断保存失败，未提交本次变化：${String(e)}`;
      throw new Error(this.failure);
    }
  }
  scenario(target: string) {
    return this.scenarios[target] ?? 'normal';
  }
  setOutcome(outcome: CommandOutcome) {
    this.outcome = outcome;
  }
  axes(): DiagnosticAxis[] {
    const c = this.context();
    return axisCatalog(c.snapshot.units.length).map((a, index) => {
      const scenario = this.scenario(a.id);
      const online = c.snapshot.quality === 'valid' && scenario !== 'offline';
      const powered = scenario !== 'power-off';
      const valid = !this.failure && online && powered && scenario !== 'missing';
      const zone = c.process.engineering.zones[a.id === 'IN' ? 1 : 2];
      const tension = ['IN', 'OUT'].includes(a.id);
      const elapsed = Math.max(0, this.now - (this.scenarioStarted[a.id] ?? this.now));
      const wave = Math.sin(this.now / 2300 + index);
      const values = {
        lag: valid && scenario !== 'signal' ? wave * 0.25 : null,
        temperature:
          valid && scenario !== 'unsupported'
            ? 42 + index + wave + (scenario === 'warming' ? Math.min(35, elapsed / 1500) : 0)
            : null,
        current: valid
          ? scenario === 'peak' && elapsed < 2500
            ? 24
            : c.snapshot.running
              ? 8 + wave * 2
              : 0
          : null,
        tension: valid && tension && zone?.quality === 'valid' ? zone.actual : null,
      };
      const faultCode = this.db.latches[a.id];
      return {
        ...a,
        vendor: 'Mock演示',
        model: 'DRV-DEMO',
        firmware: '1.0',
        online,
        powered,
        quality: valid ? 'valid' : 'unknown',
        faultCode,
        latched: !!faultCode,
        condition: scenario === 'fault',
        phase: valid ? (c.process.phaseValues[a.id] ?? null) : null,
        values,
        tensionTarget: tension && valid && zone?.quality === 'valid' ? zone.target : null,
        updatedAt: this.now,
      };
    });
  }
  setScenario(target: string, scenario: DiagnosticScenario) {
    const axis = this.axes().find((a) => a.id === target);
    if (!axis) throw new Error('模拟目标不存在');
    if (this.failure) throw new Error(this.failure);
    if (scenario === 'fault')
      this.commit(() => {
        this.db.latches[target] = '001.02';
        this.db.faultGenerations[target] = (this.db.faultGenerations[target] ?? 0) + 1;
      });
    this.scenarios[target] = scenario;
    this.scenarioStarted[target] = Date.now();
    const next = this.axes().find((a) => a.id === target)!;
    if (next.latched) this.alarm(next, true);
  }
  private transition(r: DriveRequest, status: DriveRequest['status'], reason?: string) {
    r.status = status;
    r.updatedAt = Date.now();
    r.reason = reason;
    r.transitions.push({ status, at: r.updatedAt });
  }
  private block(axis?: DiagnosticAxis) {
    return this.failure || this.guard() || driveBlock(this.context(), axis);
  }
  request(target: string, code: string, id: string, faultGeneration: number) {
    const previous = this.db.requests.find((r) => r.id === id);
    if (previous) {
      if (previous.target !== target || previous.faultCode !== code || previous.faultGeneration !== faultGeneration)
        throw new Error('请求编号已用于其他目标');
      return clone(previous);
    }
    const axis = this.axes().find((a) => a.id === target);
    const reason = this.block(axis);
    if (reason) throw new Error(reason);
    if (!axis!.latched || axis!.faultCode !== code) throw new Error('轴故障已变化，请重新核对');
    if (faultGeneration !== (this.db.faultGenerations[target] ?? 0))
      throw new Error('故障实例已变化，请关闭确认框后重新核对');
    if (axis!.condition) throw new Error('外部故障条件仍存在，请先排查解除');
    if (this.db.requests.some((r) => r.target === target && requestPending(r)))
      throw new Error('该轴存在未完成请求，请先核对');
    const identity = this.context().identity,
      at = Date.now();
    const request: DriveRequest = {
      id,
      target,
      faultCode: code,
      actor: { id: identity.id, name: identity.name, role: identity.role },
      generation: identity.generation,
      faultGeneration,
      status: 'requested',
      at,
      updatedAt: at,
      before: true,
      transitions: [{ status: 'requested', at }],
    };
    this.commit(() => this.db.requests.push(request));
    this.jobs.set(id, { outcome: this.outcome, step: 0 });
    return clone(request);
  }
  reconcile(id: string) {
    const r = this.db.requests.find((r) => r.id === id);
    if (!r || r.status !== 'unknown') throw new Error('没有待核对的原请求');
    const axis = this.axes().find((a) => a.id === r.target);
    const reason = this.block(axis);
    if (reason) throw new Error(reason);
    if (r.evidence === undefined) throw new Error('没有原请求独立结果证据，保留未知；不能重发');
    this.commit(() => {
      r.after = !r.evidence;
      this.transition(
        r,
        r.evidence ? 'completed' : 'not-applied',
        r.evidence ? '原请求证据已核对；当前轴状态另列' : '原请求未执行，可重新评估条件'
      );
    });
    return clone(r);
  }
  advance() {
    this.now = Date.now();
    if (this.failure) return;
    for (const [id, job] of this.jobs) {
      const r = this.db.requests.find((r) => r.id === id)!;
      const axis = this.axes().find((a) => a.id === r.target);
      const c = this.context();
      try {
        this.commit(() => {
          const reason =
            this.block(axis) ||
            (c.identity.id !== r.actor.id || c.identity.generation !== r.generation
              ? '发起人会话已变化'
              : '') ||
            (axis?.condition ? '故障条件再次出现' : '') ||
            (r.faultGeneration !== (this.db.faultGenerations[r.target] ?? 0)
              ? '故障实例已变化，请重新核对'
              : '');
          if (job.step < 2 && reason) {
            r.evidence = false;
            this.transition(r, 'rejected', reason);
          } else if (job.step === 0) this.transition(r, 'accepted');
          else if (job.step === 1) {
            if (job.outcome === 'reject') {
              r.evidence = false;
              this.transition(r, 'rejected', '模拟驱动拒绝，轴错误保持');
            } else {
              r.evidence = job.outcome !== 'timeout';
              if (r.evidence) {
                delete this.db.latches[r.target];
                r.after = false;
              }
              this.transition(
                r,
                job.outcome.startsWith('timeout') ? 'unknown' : 'readback',
                job.outcome.startsWith('timeout') ? '响应超时，需核对原请求，未自动重试' : undefined
              );
            }
          } else this.transition(r, 'completed');
        });
        job.step++;
        if (['completed', 'rejected', 'unknown'].includes(r.status)) this.jobs.delete(id);
      } catch {
        this.jobs.delete(id);
      }
    }
    // Alarm lifetime uses the shared alarm service; no separate alarm queue in this module.
    for (const axis of this.axes()) {
      if (axis.online && axis.powered) {
        try {
          this.alarm(axis, axis.latched);
        } catch (e) {
          this.failure = `报警同步失败：${String(e)}`;
          return;
        }
      }
    }
    const at = Math.floor(this.now / 5000) * 5000;
    for (const axis of this.axes()) {
      let bucket = this.db.samples.slice(-18).find((s) => s.axis === axis.id && s.at === at);
      if (!bucket) {
        bucket = {
          axis: axis.id,
          at,
          gap: axis.quality !== 'valid',
          values: { lag: null, temperature: null, current: null, tension: null },
        };
        this.db.samples.push(bucket);
      }
      bucket.tensionTarget = axis.tensionTarget;
      bucket.gap ||= axis.quality !== 'valid';
      for (const key of Object.keys(metricInfo) as DiagnosticMetric[]) {
        const value = axis.values[key];
        if (value === null) {
          bucket.values[key] = null;
          continue;
        }
        const old = bucket.values[key];
        bucket.values[key] = {
          min: Math.min(old?.min ?? value, value),
          max: Math.max(old?.max ?? value, value),
          last: value,
        };
      }
    }
    this.db.samples = this.db.samples.filter((s) => s.at >= this.now - 3600000);
    if (this.now - this.lastFlush >= 5000) {
      try {
        this.commit(() => {});
        this.lastFlush = this.now;
      } catch {
        /* Keep monitoring; explicit reload required. */
      }
    }
  }
}
