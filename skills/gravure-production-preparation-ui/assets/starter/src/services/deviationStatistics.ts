import { clone } from '../domain/config';
import {
  accumulateStatistics,
  emptyStatistics,
  configuredStatisticsRules,
  statisticsKey,
  statisticsRuleKey,
  statisticsOptions,
  validateStatisticsOptions,
  type DeviationStatisticsState,
  type StatisticsRule,
  type StatisticsOptions,
  type StatisticsPreview,
  type StatisticsEvent,
} from '../domain/deviationStatistics';
import type { Snapshot } from '../domain/machine';
import type { ProcessSnapshot } from '../domain/process';
import type { Identity } from '../domain/services';
import { recordId } from '../domain/recordId';
import { permissionReason } from './identity';

type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
type Access = () => {
  identity: Identity;
  rules: StatisticsRule[];
  snapshot: Snapshot;
  blocked?: string;
};
const count = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const validKey = (key: string) => /^PU\d+:(vertical|horizontal)$/.test(key);
export class DeviationStatisticsService {
  private state: DeviationStatisticsState;
  private diagnostic = '';
  private observedFrame = 0;
  readonly key: string;
  constructor(
    private storage: StoragePort,
    readonly deviceId: string,
    private access?: Access
  ) {
    this.key = `gravure-workspace-demo:${deviceId.toLowerCase()}:deviation-statistics:v1`;
    this.state = emptyStatistics(deviceId);
    this.reload();
  }
  read() {
    return clone(this.state);
  }
  error() {
    return this.diagnostic;
  }
  private parse(raw: string): DeviationStatisticsState {
    const state = JSON.parse(raw) as DeviationStatisticsState;
    if (
      state.version !== 1 ||
      state.deviceId !== this.deviceId ||
      !count(state.revision) ||
      !count(state.lastFrame) ||
      !state.current ||
      Array.isArray(state.current) ||
      !Array.isArray(state.archived)
    )
      throw Error('统计记录格式或设备归属无效');
    for (const s of [...Object.values(state.current), ...state.archived]) {
      if (
        !s ||
        typeof s.id !== 'string' ||
        !s.rule ||
        !/^PU\d+$/.test(s.rule.unitId) ||
        !['vertical', 'horizontal'].includes(s.rule.direction) ||
        !s.rule.applicable ||
        !Number.isFinite(s.rule.tolerance) ||
        s.rule.tolerance <= 0 ||
        !count(s.startedAt) ||
        ![s.valid, s.within, s.invalid, s.belowSpeed].every(count) ||
        s.within > s.valid ||
        !Array.isArray(s.bins) ||
        s.bins.length !== 42 ||
        !s.bins.every(count) ||
        s.bins.reduce((a, b) => a + b, 0) !== s.valid
      )
        throw Error('统计记录内容损坏');
    }
    if (
      state.options !== undefined &&
      (!state.options || Array.isArray(state.options) || typeof state.options !== 'object')
    )
      throw Error('统计规则损坏');
    for (const [key, options] of Object.entries(state.options ?? {})) {
      if (!validKey(key)) throw Error('统计规则对象无效');
      validateStatisticsOptions(options);
    }
    if (
      state.events !== undefined &&
      (!Array.isArray(state.events) ||
        state.events.some(
          (e) =>
            !e ||
            typeof e.id !== 'string' ||
            !count(e.at) ||
            !['settings', 'reset', 'automatic'].includes(e.action) ||
            !['person', 'process'].includes(e.source) ||
            !Array.isArray(e.targets) ||
            !e.targets.every(validKey) ||
            !Array.isArray(e.before) ||
            e.before.some(
              (b) => !validKey(b.key) || ![b.valid, b.within, b.invalid, b.belowSpeed].every(count)
            )
        ))
    )
      throw Error('统计事件记录损坏');
    for (const event of state.events ?? []) {
      if (event.afterOptions) validateStatisticsOptions(event.afterOptions);
      for (const options of Object.values(event.beforeOptions ?? {}))
        validateStatisticsOptions(options);
      if (
        event.source === 'person' &&
        (!event.actor || typeof event.actor.id !== 'string' || typeof event.actor.name !== 'string')
      )
        throw Error('统计操作人记录损坏');
    }
    if (
      state.processedReels !== undefined &&
      (!Array.isArray(state.processedReels) ||
        !state.processedReels.every((s) => typeof s === 'string'))
    )
      throw Error('统计事件游标损坏');
    if (
      state.plates !== undefined &&
      (!state.plates ||
        Array.isArray(state.plates) ||
        Object.values(state.plates).some((v) => typeof v !== 'string'))
    )
      throw Error('版辊记录损坏');
    return state;
  }
  reload() {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw && this.state.revision) throw Error('统计存储已缺失，保留当前已读取记录');
      if (raw) this.state = this.parse(raw);
      this.diagnostic = '';
    } catch (e) {
      this.diagnostic = String(e);
    }
  }
  private commit(next: DeviationStatisticsState) {
    if (this.diagnostic) throw Error(this.diagnostic);
    try {
      const raw = this.storage.getItem(this.key);
      if ((raw ? this.parse(raw).revision : 0) !== this.state.revision)
        throw Error('统计已由其他页面更新，请关闭其他演示页面后重新读取');
      next.revision = this.state.revision + 1;
      this.storage.setItem(this.key, JSON.stringify(next));
      this.state = next;
    } catch (error) {
      this.diagnostic = String(error);
      throw error;
    }
  }
  private context(permission: 'operate' | 'engineering') {
    if (!this.access) throw Error('统计写入未配置身份校验');
    const context = this.access();
    const reason = permissionReason(context.identity, permission) || context.blocked;
    if (reason) throw Error(reason);
    if (
      context.snapshot.quality !== 'valid' ||
      !Number.isFinite(context.snapshot.updatedAt) ||
      context.snapshot.updatedAt > Date.now() ||
      Date.now() - context.snapshot.updatedAt > 2000
    )
      throw Error('数据无效，请恢复后重新核对统计对象');
    if (this.diagnostic) throw Error(this.diagnostic);
    return context;
  }
  private signature(keys: string[], rules: StatisticsRule[]) {
    return JSON.stringify(
      keys.map((key) => {
        const rule = rules.find((r) => statisticsKey(r) === key && r.applicable);
        if (!rule) throw Error('统计对象已变化或不适用，请重新选择');
        return [
          key,
          statisticsRuleKey(rule),
          rule.rollerId,
          statisticsOptions(this.state, key),
          this.state.current[key]?.id,
        ];
      })
    );
  }
  private counts(state: DeviationStatisticsState, keys: string[]): StatisticsEvent['before'] {
    return keys.map((key) => {
      const segment = state.current[key];
      return {
        key,
        segmentId: segment?.id,
        valid: segment?.valid ?? 0,
        within: segment?.within ?? 0,
        invalid: segment?.invalid ?? 0,
        belowSpeed: segment?.belowSpeed ?? 0,
      };
    });
  }
  preview(keys: string[]): StatisticsPreview {
    const { identity, rules } = this.context('operate');
    if (!keys.length || new Set(keys).size !== keys.length || !keys.every(validKey))
      throw Error('请选择有效且不重复的统计对象');
    return {
      id: recordId(),
      keys: [...keys],
      signature: this.signature(keys, rules),
      actorId: identity.id,
      generation: identity.generation ?? 0,
      before: this.counts(this.state, keys),
    };
  }
  private archive(state: DeviationStatisticsState, keys: string[], reason: string, at: number) {
    for (const key of keys) {
      const segment = state.current[key];
      if (segment) state.archived.push({ ...segment, endedAt: at, endReason: reason });
      delete state.current[key];
    }
  }
  private change(preview: StatisticsPreview, options?: StatisticsOptions) {
    const { identity, rules } = this.context(options ? 'engineering' : 'operate');
    if (!preview.id || this.state.events?.some((event) => event.id === preview.id))
      throw Error('该操作已处理，请勿重复提交');
    if (
      identity.id !== preview.actorId ||
      (identity.generation ?? 0) !== preview.generation ||
      !preview.keys.length ||
      new Set(preview.keys).size !== preview.keys.length ||
      this.signature(preview.keys, rules) !== preview.signature
    )
      throw Error('身份或统计范围已变化，请重新预览');
    if (options) validateStatisticsOptions(options);
    const next = clone(this.state),
      at = Date.now();
    const event: StatisticsEvent = {
      id: preview.id,
      at,
      action: options ? 'settings' : 'reset',
      source: 'person',
      actor: { id: identity.id, name: identity.name, role: identity.role },
      targets: [...preview.keys],
      before: this.counts(next, preview.keys),
    };
    if (options) {
      event.beforeOptions = Object.fromEntries(
        preview.keys.map((key) => [key, statisticsOptions(next, key)])
      );
      event.afterOptions = clone(options);
      const changed = preview.keys.filter(
        (key) => statisticsOptions(next, key).minimumSpeed !== options.minimumSpeed
      );
      this.archive(next, changed, '速度门槛变更', at);
      next.options ??= {};
      for (const key of preview.keys) next.options[key] = clone(options);
    } else this.archive(next, preview.keys, '手动复位', at);
    (next.events ??= []).push(event);
    this.commit(next);
  }
  reset(preview: StatisticsPreview) {
    this.change(preview);
  }
  configure(preview: StatisticsPreview, options: StatisticsOptions) {
    this.change(preview, options);
  }
  private automatic(
    next: DeviationStatisticsState,
    rules: StatisticsRule[],
    process: ProcessSnapshot,
    now: number
  ) {
    const reels = process.reelEvents.filter((e) => e.action === 'switch' || e.action === 'splice');
    const eventKey = (e: (typeof reels)[number]) =>
      JSON.stringify([e.id, e.at, e.reelId, e.axis, e.action, e.detail]);
    const plateMap = Object.fromEntries(
      rules.filter((r) => r.applicable).map((r) => [statisticsKey(r), r.rollerId])
    );
    if (!next.contextInitialized) {
      next.processedReels = reels.map(eventKey);
      next.plates = plateMap;
      next.contextInitialized = true;
      return;
    }
    const reset = (keys: string[], trigger: string, at: number) => {
      if (!keys.length) return;
      const before = this.counts(next, keys);
      this.archive(next, keys, trigger, at);
      (next.events ??= []).push({
        id: recordId(),
        at,
        action: 'automatic',
        source: 'process',
        trigger,
        targets: keys,
        before,
      });
    };
    const seen = new Set(next.processedReels ?? []);
    for (const event of reels) {
      const id = eventKey(event);
      if (seen.has(id)) continue;
      const keys = rules
        .filter(
          (r) =>
            r.applicable &&
            [event.reelId, 'both'].includes(statisticsOptions(next, statisticsKey(r)).onReel)
        )
        .map(statisticsKey);
      reset(
        keys,
        `${event.reelId === 'unwinder' ? '放卷' : '收卷'}${event.axis}轴${event.action === 'switch' ? '换卷' : '接料'} · ${event.id}`,
        event.at
      );
      seen.add(id);
    }
    // Keep acknowledgements for all still-present source events, plus previous entries for restarted runtimes.
    next.processedReels = [...seen];
    const changedPlates = Object.keys(plateMap).filter(
      (key) =>
        next.plates?.[key] !== undefined &&
        next.plates[key] !== plateMap[key] &&
        statisticsOptions(next, key).onPlate
    );
    reset(
      changedPlates,
      '换版（已应用配方） · ' +
        changedPlates
          .map(
            (key) =>
              `${key.replace(':vertical', ' 纵向').replace(':horizontal', ' 横向')}：${next.plates?.[key]} → ${plateMap[key]}`
          )
          .join('；'),
      now
    );
    next.plates = plateMap;
  }
  ingest(snapshot: Snapshot, rules: StatisticsRule[], now = Date.now(), process?: ProcessSnapshot) {
    if (this.diagnostic) {
      this.observedFrame = Math.max(this.observedFrame, snapshot.updatedAt);
      return;
    }
    try {
      const next = clone(this.state);
      if (process) this.automatic(next, rules, process, now);
      const contextChanged =
        JSON.stringify([next.events, next.processedReels, next.plates, next.contextInitialized]) !==
        JSON.stringify([
          this.state.events,
          this.state.processedReels,
          this.state.plates,
          this.state.contextInitialized,
        ]);
      const fresh = snapshot.updatedAt > this.observedFrame;
      this.observedFrame = Math.max(this.observedFrame, snapshot.updatedAt);
      const sampled =
        fresh && accumulateStatistics(next, snapshot, configuredStatisticsRules(rules, next), now);
      if (sampled || contextChanged) this.commit(next);
    } catch (e) {
      this.diagnostic = String(e);
    }
  }
}
