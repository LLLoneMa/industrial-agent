import { auditedFailures } from './auditFailures';
import { updateMotionRecords } from './auditProcess';
import { AuditJournal } from './audit';
import { auditStorage } from './auditSources';
import { auditedProcess, auditedConfiguration } from './auditProcess';
import { MockSettings } from './settings';
import { MockAccounts } from './accounts';
import { MockDiagnostics } from './diagnostics';
import type { DiagnosticAxis } from '../domain/diagnostics';
import { statisticsRules } from '../domain/deviationStatistics';
import { DeviationStatisticsService } from './deviationStatistics';
import { recordId } from '../domain/recordId';
import { UNIT_COUNTS, clone, defaultConfig, type Structure } from "../domain/config";
import {
  MockMachineAdapter,
  type Snapshot,
  type Scenario,
} from "../domain/machine";
import {
  canReset,
  resetAlarm,
  needsAction,
  syncAlarms,
  type AlarmRecord,
} from "../domain/alarms";
import type {
  BusinessObject,
  CommandOutcome,
  CommandRequest,
  CommandService,
  DeviceProfile,
  HistoryQuery,
  HistoryService,
  Operation,
  Sample,
  StateService,
  WorkbenchServices,
} from "../domain/services";
import { capabilityErrors } from "../domain/services";
import { demoDeviceId } from '../domain/machineDefaults';
import { BrowserMockConfigurationService } from "./configuration";
import { MockIdentityService } from "./identity";
import { MockProcessRuntime } from "../domain/process";

type StoragePort = Pick<Storage, "getItem" | "setItem">;
interface Database {
  version: 1;
  revision: number;
  operations: Operation[];
  alarms: AlarmRecord[];
  samples: Sample[];
  targets: number[];
  evidence: Record<string, boolean>;
}
const empty = (): Database => ({
  version: 1,
  revision: 0,
  operations: [],
  alarms: [],
  samples: [],
  targets: [120, 85, 90, 100],
  evidence: {},
});
export const mockDevice = (): DeviceProfile => ({
  id: demoDeviceId,
  name: "凹版印刷机 01",
  connection: "mock://local",
  source: "mock",
  capabilities: {
    units: [...UNIT_COUNTS],
    axes: [1, 2],
    modules: ["registration", "tension", "alarms"],
    features: ["preparation", "statistics", "diagnostics", "help", "control-parameters", "maintenance"],
  },
});
const unfinished = (o: Operation) =>
  ["requested", "accepted", "readback", "unknown"].includes(o.status);
const filterTime = (time: number, q: HistoryQuery) =>
  time >= (q.from ?? -Infinity) && time <= (q.to ?? Infinity);

/** One Mock device session. No network, PLC or real authentication is initialized. */
export class MockRuntime
  implements StateService, CommandService, HistoryService
{
  private engine = new MockMachineAdapter();
  private structure: Structure;
  private db = empty();
  private diagnostic = "";
  private key: string;
  private listeners = new Set<(snapshot: Snapshot) => void>();
  private jobs = new Map<string, { step: number; outcome: CommandOutcome }>();
  private outcome: CommandOutcome = "success";
  private alarmOutcome: CommandOutcome | 'partial' = 'success';
  private alarmSequence = 0;
  private disposed = false;
  private current: Snapshot;
  constructor(
    private storage: StoragePort,
    readonly device: DeviceProfile,
    readonly identity: MockIdentityService,
    structure: Structure = defaultConfig().structure,
  ) {
    this.structure = clone(structure);
    this.key = `gravure-workspace-demo:${device.id.toLowerCase()}:runtime:v1`;
    this.loadHistory();
    this.syncTargets();
    this.current = this.engine.snapshot(this.structure);
  }
  auditSnapshot?: (snapshot: Snapshot) => void;
  private loadHistory() {
    this.jobs.clear();
    try {
      const raw = this.storage.getItem(this.key);
      if (raw) {
        const db = JSON.parse(raw) as Database;
        if (
          db.version !== 1 ||
          !Number.isInteger(db.revision) ||
          !Array.isArray(db.operations) ||
          db.operations.some(
            (o) =>
              !o ||
              o.deviceId !== this.device.id ||
              typeof o.id !== "string" ||
              ![
                "requested",
                "accepted",
                "readback",
                "completed",
                "rejected",
                "unknown",
                "not-applied",
              ].includes(o.status),
          ) ||
          !Array.isArray(db.alarms) ||
          db.alarms.some(
            (a) =>
              !a || typeof a.id !== "string" || typeof a.sourceId !== "string" || (a.deviceId !== undefined && a.deviceId !== this.device.id),
          ) ||
          !Array.isArray(db.samples) ||
          !Array.isArray(db.targets) ||
          ![3, 4].includes(db.targets.length) ||
          !db.targets.every(Number.isFinite) ||
          !db.evidence ||
          typeof db.evidence !== "object" ||
          Array.isArray(db.evidence)
        )
          throw new Error("模拟历史格式损坏");
        if(db.targets.length===3) db.targets = [db.targets[0],db.targets[1],90,db.targets[2]];
        let recoveryChanged = false;
        // An interrupted request is never automatically sent again after reload.
        for (const op of db.operations)
          if (unfinished(op)) {
            if (op.status !== 'unknown') {
              op.status = "unknown";
              op.reason = "会话已重新打开，请核对结果";
              op.updatedAt = Date.now();
              (op.transitions ??= []).push({ at: op.updatedAt, status: 'unknown', reason: op.reason });
              recoveryChanged = true;
            }
          }
        for (const a of db.alarms) if (!needsAction(a)) {
          if (a.closedAt === undefined) { a.closedAt = a.resetAt ?? a.recoveredAt ?? a.occurredAt; recoveryChanged = true; }
          if (a.closedRevision === undefined) { a.closedRevision = 0; recoveryChanged = true; }
        }
        if (recoveryChanged) {
          db.revision++;
          try {
            this.storage.setItem(this.key, JSON.stringify(db));
          } catch (error) {
            // Preserve readable history and uncertainty even if its recovery transition cannot be saved.
            db.revision--;
            this.db = db;
            throw error;
          }
        }
        this.db = db;
      } else if (this.db.revision !== 0) {
        throw new Error("模拟历史存储已缺失；未清空当前记录，请恢复存储后重试");
      }
      this.diagnostic = "";
      this.jobs.clear();
    } catch (e) {
      this.diagnostic = e instanceof Error ? e.message : String(e);
    }
  }
  /** Explicit recovery: read persisted history, never replay interrupted commands. */
  reload() {
    this.loadHistory();
    if (!this.diagnostic) this.syncTargets();
    this.emit();
    if (this.diagnostic) throw new Error(this.diagnostic);
  }
  private syncTargets() {
    this.db.targets.forEach((v, i) => this.engine.setTension(i, v));
  }
  private transaction(change: () => void) {
    if (this.diagnostic) throw new Error(this.diagnostic);
    const before = clone(this.db);
    try {
      const raw = this.storage.getItem(this.key);
      const revision = raw ? (JSON.parse(raw) as Database).revision : 0;
      if (revision !== this.db.revision)
        throw new Error("模拟历史已由其他页面更新；请关闭其他演示页面，再重新读取历史。未覆盖已有记录");
      change();
      for (const a of this.db.alarms) if (!needsAction(a)) {
        a.closedAt ??= Date.now();
        a.closedRevision ??= this.db.revision + 1;
      }
      this.db.revision++;
      this.storage.setItem(this.key, JSON.stringify(this.db));
    } catch (e) {
      this.db = before;
      this.diagnostic = e instanceof Error ? e.message : String(e);
      this.emit();
      throw e;
    }
    this.syncTargets();
  }
  private emit() {
    this.current = this.engine.snapshot(this.structure);
    this.auditSnapshot?.(this.read());
    for (const listener of this.listeners) listener(this.read());
  }
  read() {
    const value = clone(this.current);
    if (value.quality === "valid" && Date.now() - value.updatedAt > 2000) {
      value.quality = "stale";
      value.fieldQuality = { tension: "stale" };
      value.units.forEach((unit) => {
        unit.deviation = null;
      });
    }
    return value;
  }
  async refresh() {
    if (this.disposed) throw new Error("数据服务已释放");
    this.emit();
    return this.read();
  }
  subscribe(listener: (snapshot: Snapshot) => void) {
    if (this.disposed) throw new Error("数据服务已释放");
    this.listeners.add(listener);
    listener(this.read());
    return () => {
      this.listeners.delete(listener);
    };
  }
  tensionTargets() {
    return this.engine.tensionTargets();
  }
  objects(): BusinessObject[] {
    return [
      { id: "machine", type: "machine", deviceId: this.device.id },
      ...Array.from({ length: this.structure.units }, (_, i) => ({
        id: `PU${i + 1}`,
        type: "unit" as const,
        deviceId: this.device.id,
      })),
      ...["unwinder", "rewinder"].map((id) => ({
        id,
        type: "reel" as const,
        deviceId: this.device.id,
      })),
      ...["T1", "T2", "T3", "T4"].map((id) => ({
        id,
        type: "tension" as const,
        deviceId: this.device.id,
      })),
    ];
  }
  activateStructure(structure: Structure) {
    if (JSON.stringify(structure) === JSON.stringify(this.structure)) return;
    const errors = capabilityErrors(this.device, structure, []);
    if (errors.length) throw new Error(errors.join("；"));
    if (this.pending().length) throw new Error("存在未完成控制操作");
    this.structure = clone(structure);
    this.emit();
  }
  scenario() {
    return this.engine.scenario;
  }
  setProductionSpeed(speed: number, seconds = 0) {
    this.engine.setProductionSpeed(speed, seconds); this.engine.scenario = speed > 0 ? "running" : "stopped"; this.emit();
  }
  setScenario(scenario: Scenario) {
    this.engine.setProductionSpeed(undefined);
    this.engine.scenario = scenario;
    this.emit();
    this.recordSample(false);
  }
  setOutcome(outcome: CommandOutcome) {
    this.outcome = outcome;
  }
  setAlarmOutcome(outcome: CommandOutcome | 'partial') { this.alarmOutcome = outcome; this.alarmSequence = 0; }
  injectAlarm(scope: AlarmRecord['scope'], sourceId: string, faultCode: string, resetRequired = false) {
    if (!this.objects().some(o => o.id === sourceId && (scope === 'signal' ? o.type === 'unit' : o.type === scope)))
      throw new Error('当前设备结构中没有此报警来源');
    const now = Date.now();
    this.transaction(() => this.db.alarms.unshift({
      id: `demo:${recordId()}`, deviceId: this.device.id, scope, sourceId,
      faultCode, conditionSource: 'demo', title: { machine: '整机条件异常', unit: '单元状态异常', signal: '检测信号异常', tension: '张力区段异常' }[scope],
      message: '模拟警告条件；在演示控制台恢复。锁存仅用于验证确认与复位流程，不模拟停机联锁。',
      severity: 'warning', occurredAt: now, active: true, acknowledged: false, resetRequired,
      events: [{ type: 'occurred', at: now, source: 'mock-condition' }],
    }));
    this.emit();
  }
  recoverAlarm(id: string) {
    if (this.read().quality !== 'valid') throw new Error('数据过期，不能验证条件恢复');
    const a = this.db.alarms.find(a => a.id === id);
    if (!a || a.conditionSource !== 'demo' || a.diagnosticAxis) throw new Error('请通过设备场景恢复此报警');
    this.transaction(() => { if (a.active) { a.active = false; a.recoveredAt = Date.now(); (a.events ??= []).push({ type: 'recovered', at: a.recoveredAt, source: 'mock-condition' }); if (!needsAction(a)) a.closedAt = Date.now(); } });
    this.emit();
  }
  syncDiagnosticAlarm(axis: DiagnosticAxis, active: boolean) {
    const existing=this.db.alarms.find(a=>a.diagnosticAxis===axis.id && a.active);
    if(active && !existing) {
      const at=Date.now();
      this.transaction(()=>this.db.alarms.unshift({ id: `drive:${recordId()}`, deviceId:this.device.id,
        sourceId:axis.sourceId, scope:axis.id.startsWith('PU')?'unit':'tension', diagnosticAxis:axis.id,
        diagnosticIdentity:{vendor:axis.vendor,model:axis.model,firmware:axis.firmware},
        faultCode:axis.faultCode,conditionSource:'demo',title:axis.label+'驱动故障',message:'驱动错误锁存，请进入设备诊断核对；演示数据不代表实际停机联锁。',
        severity:'warning',occurredAt:at,active:true,acknowledged:false,resetRequired:false,
        events:[{type:'occurred',at,source:'mock-condition'}] }));
      this.emit();
    } else if(!active && existing) {
      this.transaction(()=>{ existing.active=false;existing.recoveredAt=Date.now();(existing.events??=[]).push({type:'recovered',at:existing.recoveredAt,source:'mock-condition'}); });this.emit();
    }
  }
  seedAlarmHistory() {
    const now = Date.now();
    this.transaction(() => {
      for (let i = 0; i < 45; i++) this.db.alarms.push({
        id: `history:${recordId()}`, deviceId: this.device.id, scope: 'machine', sourceId: 'machine', faultCode: i % 2 ? '001.02' : '001.01',
        title: '历史报警演示样本', message: '预置的已闭环历史样本，非当前人员操作。', conditionSource: 'demo',
        severity: 'warning', closedAt: now, occurredAt: now - (i + 1) * 60000, recoveredAt: now - i * 60000, active: false, acknowledged: true, resetRequired: false,
        events: [{ type: 'occurred', at: now - (i + 1) * 60000, source: 'mock-condition' }, { type: 'recovered', at: now - i * 60000, source: 'mock-condition' }],
      });
    }); this.emit();
  }
  acknowledgeBatch(id: string, alarmIds: string[]) {
    if (!id.trim() || !alarmIds.length || new Set(alarmIds).size !== alarmIds.length) throw new Error('批次范围无效');
    const existing = this.db.operations.filter(o => o.batchId === id);
    if (existing.length && (existing.length !== alarmIds.length || existing.some((o, i) => o.target !== alarmIds[i]))) throw new Error('批次编号已使用，不能改变范围或补发');
    return alarmIds.map((target, i) => this.submit({ id: `${id}:${i}`, batchId: id, batchTotal: alarmIds.length, batchTargets: [...alarmIds], target, action: 'acknowledge-alarm' }));
  }
  private applyAlarm(op: Operation) {
    const alarm = this.db.alarms.find(a => a.id === op.target)!;
    if (op.action === 'acknowledge-alarm') {
      if (!alarm.acknowledged) {
        if (this.read().quality !== 'valid') alarm.closurePending = true;
        alarm.acknowledged = true;
        (alarm.events ??= []).push({ type: 'acknowledged', at: Date.now(), source: 'person', requestId: op.id, actor: op.actor });
      } else op.reason = '已由其他操作确认，未重复执行';
    } else {
      const pending = alarm.operationPending;
      delete alarm.operationPending;
      resetAlarm(alarm, true);
      alarm.operationPending = pending;
      (alarm.events ??= []).push({ type: 'reset', at: Date.now(), source: 'person', requestId: op.id, actor: op.actor });
    }
    if (!needsAction(alarm)) alarm.closedAt = Date.now();
    op.after = { active: alarm.active, acknowledged: alarm.acknowledged, resetRequired: alarm.resetRequired };
  }
  private rejection(request: CommandRequest, accepted = false): string | undefined {
    const current = this.read();
    if (
      !accepted && !this.identity.can(
        request.action === "acknowledge-alarm" ? "acknowledge" : "operate",
      )
    )
      return "当前身份无操作权限或会话已失效";
    if (request.action !== "acknowledge-alarm" && current.quality !== "valid")
      return "数据无效或过期，请恢复连接后核对";
    if (request.action === "set-tension") {
      if (current.fieldQuality?.tension !== "valid") return "张力数据已过期";
      if (!this.device.capabilities.modules.includes("tension"))
        return "设备不支持张力操作";
      if (!/^T[1234]$/.test(request.target)) return "目标张力区段不存在";
      if (
        typeof request.value !== "number" ||
        !Number.isFinite(request.value) ||
        request.value < 0 ||
        request.value > 300
      )
        return "超出演示参数范围 0–300 N（非设备限值）";
      if (current.running) return "当前模拟规则仅允许停机设置张力";
    } else if (["acknowledge-alarm", "reset-alarm"].includes(request.action)) {
      const alarm = this.db.alarms.find((a) => a.id === request.target);
      if (!alarm) return "报警目标不存在";
      if (request.action === "reset-alarm" && !canReset({ ...alarm, operationPending: alarm.operationPending === request.id ? undefined : alarm.operationPending }, true))
        return "报警尚未满足复位条件";
    } else return "操作尚未实现";
    return undefined;
  }
  submit(request: CommandRequest): Operation {
    if (this.disposed) throw new Error("数据服务已释放");
    if (!request.id.trim()) throw new Error("操作编号不能为空");
    const existing = this.db.operations.find((o) => o.id === request.id);
    if (existing) {
      if (
        existing.target !== request.target ||
        existing.action !== request.action ||
        existing.value !== request.value || existing.batchId !== request.batchId
      )
        throw new Error("操作编号已用于其他请求");
      return clone(existing);
    }
    const reason =
      this.rejection(request) ??
      (this.pending().some((o) => o.target === request.target)
        ? "该对象存在未完成或结果未知的操作"
        : undefined);
    const now = Date.now();
    const identity = this.identity.current();
    const alarm = request.action !== 'set-tension' ? this.db.alarms.find(a => a.id === request.target) : undefined;
    const outcome: CommandOutcome = this.alarmOutcome === 'partial' ? (['success', 'reject', 'timeout', 'timeout-applied'] as const)[(alarm && !reason ? this.alarmSequence++ : this.alarmSequence) % 4] : this.alarmOutcome;
    const deferred = !!alarm && (request.action === 'acknowledge-alarm'
      ? !alarm.acknowledged && (outcome !== 'success' || !!request.batchId)
      : outcome !== 'success');
    const op: Operation = {
      ...clone(request),
      deviceId: this.device.id,
      actor: identity.id,
      actorSnapshot: { id: identity.id, name: identity.name, role: identity.role },
      ...(alarm ? { alarmSnapshot: { sourceId: alarm.sourceId, title: alarm.title, faultCode: alarm.faultCode }, before: { active: alarm.active, acknowledged: alarm.acknowledged, resetRequired: alarm.resetRequired } } : {}),
      source: "mock",
      status: reason ? "rejected" : "requested",
      requestedAt: now,
      updatedAt: now,
      reason,
      ...(request.action === "set-tension" ? { beforeValue: this.db.targets[Number(request.target.slice(1)) - 1] } : {}),
    };
    this.transaction(() => {
      this.db.operations.push(op);
      this.db.evidence[op.id] = false;
      if (!reason && request.action !== "set-tension" && !deferred) {
        this.applyAlarm(op);
        op.status = 'completed';
        this.db.evidence[op.id] = true;
      }
      if (!reason && deferred && alarm) alarm.operationPending = op.id;
      op.transitions = [{ at: now, status: op.status, reason: op.reason }];
    });
    if (!reason && (request.action === 'set-tension' || deferred))
      this.jobs.set(op.id, { step: 0, outcome: request.action === 'set-tension' ? this.outcome : outcome });
    this.emit();
    return clone(op);
  }
  query(id: string) {
    const op = this.db.operations.find((o) => o.id === id);
    return op ? clone(op) : undefined;
  }
  pending() {
    return clone(this.db.operations.filter(unfinished));
  }
  reconcile(id: string): Operation {
    const targetOp = this.db.operations.find(o => o.id === id);
    if (!this.identity.can(targetOp?.action === 'acknowledge-alarm' ? 'acknowledge' : 'operate')) throw new Error("当前身份无核对权限");
    if (
      this.read().quality !== "valid" ||
      (targetOp?.action === "set-tension" && this.read().fieldQuality?.tension !== "valid")
    )
      throw new Error("数据未恢复，结果仍待核对");
    const op = this.db.operations.find((o) => o.id === id);
    if (!op) throw new Error("操作不存在");
    if (op.status !== "unknown") return clone(op);
    this.transaction(() => {
      // A specific per-request result is required, never mere equality with a cached value.
      if (this.db.evidence[id] === undefined) {
        op.reason = "尚无完成证据，继续保留结果未知";
        return;
      }
      op.status = this.db.evidence[id] ? "completed" : "not-applied";
      op.reason = this.db.evidence[id]
        ? "已核对模拟执行证据"
        : "已核对本次模拟请求未生效";
      const alarm = this.db.alarms.find(a => a.operationPending === op.id);
      if (alarm) delete alarm.operationPending;
      op.updatedAt = Date.now();
      (op.transitions ??= []).push({ at: op.updatedAt, status: op.status, reason: op.reason });
    });
    this.emit();
    return this.query(id)!;
  }
  advance() {
    if (this.disposed) return;
    this.engine.advance();
    this.current = this.engine.snapshot(this.structure);
    for (const [id, job] of this.jobs) {
      try {
        this.transaction(() => {
          const op = this.db.operations.find((o) => o.id === id)!;
          // A session change cannot cancel device work that has already been accepted.
          const reason = op.action !== 'set-tension' && job.step > 1 ? undefined : this.rejection(op, job.step > 0);
          if (reason) {
            op.status = "unknown";
            op.reason = reason;
            if (this.db.evidence[id] === undefined)
              this.db.evidence[id] = false;
          } else if (job.step === 0) {
            op.status = job.outcome === "reject" ? "rejected" : "accepted";
            if (job.outcome === "reject") op.reason = "模拟设备拒绝请求";
          } else if (job.step === 1) {
            const applied = job.outcome !== "timeout";
            if (applied) {
              if (op.action === 'set-tension') {
                const index = Number(op.target.slice(1)) - 1;
                this.db.targets[index] = op.value!;
              } else this.applyAlarm(op);
            }
            this.db.evidence[id] = applied;
            op.status = job.outcome.startsWith("timeout")
              ? "unknown"
              : "readback";
            if (op.status === "readback" && op.action === "set-tension") op.readback = op.value;
            else if (op.status === "unknown") op.reason = "响应超时，请核对结果；未自动重试";
          } else op.status = "completed";
          if (['completed','rejected','not-applied'].includes(op.status)) {
            const alarm = this.db.alarms.find(a => a.operationPending === op.id);
            if (alarm) delete alarm.operationPending;
          }
          op.updatedAt = Date.now();
          (op.transitions ??= []).push({ at: op.updatedAt, status: op.status, reason: op.reason });
        });
        job.step++;
        if (
          ["completed", "rejected", "unknown"].includes(this.query(id)!.status)
        )
          this.jobs.delete(id);
      } catch {
        this.jobs.delete(id);
      }
    }
    this.emit();
    this.recordSample(true);
  }
  private recordSample(includeSample: boolean) {
    if (this.diagnostic) return;
    try {
      this.transaction(() => {
        syncAlarms(this.db.alarms, this.current);
        this.db.alarms.forEach(a => { a.deviceId ??= this.device.id; });
        if (includeSample) {
          this.db.samples.push({
            time: Date.now(),
            sampledAt: this.current.updatedAt,
            source: "mock",
            quality: this.current.quality,
            tensionQuality: this.current.quality === "valid"
              ? (this.current.fieldQuality?.tension ?? "valid")
              : this.current.quality,
            deviationQuality: this.current.quality,
            tension:
              this.current.quality === "valid" &&
              this.current.fieldQuality?.tension === "valid"
                ? [...this.current.tension]
                : null,
            deviation:
              this.current.quality === "valid"
                ? Object.fromEntries(this.current.units.map(unit => [unit.id, unit.deviation]))
                : null,
          });
          this.db.samples = this.db.samples.slice(-600);
        }
      });
    } catch {
      /* Diagnostic is exposed by history.error; monitoring remains available. */
    }
    this.emit();
  }
  operations(q: HistoryQuery = {}) {
    return clone(
      this.db.operations.filter(
        (o) =>
          filterTime(o.requestedAt, q) && (!q.target || o.target === q.target),
      ),
    );
  }
  revision() { return this.db.revision; }
  alarms() {
    return clone(this.db.alarms);
  }
  samples(q: HistoryQuery = {}) {
    return clone(this.db.samples.filter((s) => filterTime(s.time, q)));
  }
  error() {
    return this.diagnostic;
  }
  reset() {
    this.transaction(() => {
      const revision = this.db.revision;
      this.db = { ...empty(), revision };
    });
    this.jobs.clear();
    this.alarmOutcome = 'success';
    this.alarmSequence = 0;
    this.engine = new MockMachineAdapter();
    this.syncTargets();
    this.emit();
  }
  dispose() {
    this.disposed = true;
    this.listeners.clear();
    this.jobs.clear();
    this.engine.dispose();
  }
}

export function createMockServices(
  storage: StoragePort = {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
  profile = mockDevice(),
): WorkbenchServices {
  const device = clone(profile);
  const identity = new MockIdentityService(storage, `gravure-workspace-demo:${device.id.toLowerCase()}:identity:v1`);
  const audit = new AuditJournal(storage, device.id, () => { identity.checkTimeouts(); return identity.current(); });
  identity.setPolicyAudit((before, after, actor) => {
    const at = Date.now();
    audit.capture({
      id: recordId(),
      deviceId: device.id,
      category: 'accounts',
      action: 'session-idle-policy',
      target: 'idle-timeout',
      source: 'person',
      actor: { id: actor.id, name: actor.name, role: actor.role },
      at,
      updatedAt: at,
      status: 'completed',
      changes: [{ field: 'idleMinutes', before, after, actual: after }],
      timeline: [{ at, status: 'completed', detail: '统一空闲时长已生效' }],
    }); });
  storage = auditStorage(storage, audit, device.id);
  const configuration = auditedConfiguration(new BrowserMockConfigurationService(storage, device.id), audit, device.id, () => identity.current());
  let structure = defaultConfig().structure;
  try {
    structure = configuration.load()?.published?.config.structure ?? structure;
  } catch {
    /* Store reports config damage. */
  }
  const runtime = new MockRuntime(storage, device, identity, structure);
  const process = auditedProcess(new MockProcessRuntime(storage, device.id, () => { const { id, name } = identity.current(); return { id, name }; }), audit, device.id, () => identity.current());
  const accounts = auditedFailures(new MockAccounts(storage, `gravure-workspace-demo:${device.id.toLowerCase()}:accounts:v1`, () => identity.current(), a => identity.authenticate(a), () => identity.logout()), audit, device.id, () => identity.current(), 'accounts', 'accounts', ['save','remove']);
  identity.setValidator(id => accounts.valid(id));
  function configurationStateAxes(){try{return configuration.load()?.published?.config.structure??structure;}catch{return structure;}}
  const settings = new MockSettings(storage, device.id, () => {
    let blocked=runtime.error();
    const p=process.read();
    if(p.engineering.jog || p.corrections.some(c=>['pending','unknown'].includes(c.status)) || p.locks.some(l=>['searching','unknown'].includes(l.status)) || ['running','unknown'].includes(p.preRegister?.status??'') || ['pending','unknown'].includes(p.phaseRestore?.status??''))blocked='工艺操作未完成或待核对 / Process operation pending';
    try {if(configuration.load()?.publication || runtime.pending().length)blocked='存在未完成操作 / Pending operation';}
    catch {blocked='配置记录不可用 / Configuration unavailable';}
    return {identity:identity.current(),snapshot:runtime.read(),blocked,axes:configurationStateAxes()};
  });
  runtime.auditSnapshot = snapshot => updateMotionRecords(audit, snapshot);
  // Every session starts stopped, including first use without saved process data.
  return {
    device,
    audit: { query: (...args) => audit.query(...args), detail: id => audit.detail(id), prepareExport: f => audit.prepareExport(f), confirmExport: token => audit.confirmExport(token), error: () => audit.error(), reload: () => { for (const suffix of ['runtime','settings','accounts','diagnostics','deviation-statistics']) storage.getItem(`gravure-workspace-demo:${device.id.toLowerCase()}:${suffix}:v1`); storage.getItem(`gravure-workspace-demo:${device.id}:process:v1`); audit.reload(); } },
    accounts, settings: auditedFailures(settings, audit, device.id, () => identity.current(), 'parameters', 'settings', ['submit','restore','reconcile','backup']),
    diagnostics: auditedFailures(new MockDiagnostics(storage, device.id, () => {
      identity.checkTimeouts();
      let blocked=runtime.error();
      try { if(configuration.load()?.publication || runtime.pending().length) blocked='存在未完成操作，请先核对'; }
      catch { blocked='配置记录不可用，请先恢复'; }
      return { snapshot:runtime.read(), process:process.read(), identity:identity.current(),
        blocked: !identity.can('operate') ? '当前身份无轴错误确认权限' : blocked };
    }, (axis,active)=>runtime.syncDiagnosticAlarm(axis,active)), audit, device.id, () => identity.current(), 'device', 'diagnostics', ['request','reconcile']),
    deviationStatistics: auditedFailures(new DeviationStatisticsService(storage, device.id, () => {
      identity.checkTimeouts();
      const snapshot = runtime.read();
      return { identity: identity.current(), snapshot, rules: statisticsRules(process.read(), snapshot.units.length),
        blocked: configuration.load()?.publication || runtime.pending().length ? '存在未完成操作，请先核对结果' : '' };
    }), audit, device.id, () => identity.current(), 'device', 'statistics', ['reset','configure']),
    configuration,
    identity,
    state: runtime,
    commands: runtime,
    history: runtime,
    demo: {
      scenario: () => runtime.scenario(),
      setScenario: (s) => runtime.setScenario(s),
      setProductionSpeed: (speed, seconds) => runtime.setProductionSpeed(speed, seconds),
      advance: () => runtime.advance(),
      setRole: (role) => identity.select(role),
      expireIdentity: () => identity.expire(),
      expirePrivileges: () => identity.expirePrivileges(),
      reauthenticate: () => identity.reauthenticate(),
      setOutcome: (o) => runtime.setOutcome(o),
      setAlarmOutcome: (o) => runtime.setAlarmOutcome(o),
      injectAlarm: (...args) => runtime.injectAlarm(...args),
      recoverAlarm: (id) => runtime.recoverAlarm(id),
      seedAlarmHistory: () => runtime.seedAlarmHistory(),
      reset: () => runtime.reset(),
      activateStructure: (s) => runtime.activateStructure(s),
    },
    process,
  };
}
