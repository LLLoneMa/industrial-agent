import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import type { Snapshot, UnitState, Structure } from './line/types';
import profile from './profile.json';

export const structure = profile as Structure;
const colors = ['#1597b8', '#cc457b', '#e8b833', '#374653', '#e36c4c', '#20a080', '#6a69be'];
export type Action = 'start' | 'stop' | 'recipe' | 'fault' | 'clear' | 'trim';
type Frame = {
  source: string;
  profile: typeof profile;
  sequence: number;
  revision: number;
  session: string;
  speed: number;
  units: UnitState[];
  history: { time: number; speed: number; values: Record<string, number | null> }[];
  events: { time: number; action: Action; value: number }[];
};

function valid(frame: Frame) {
  const p = frame.profile;
  return (
    frame.source === 'simulation' &&
    p.contract === profile.contract &&
    p.units === structure.units &&
    p.unwind === structure.unwind &&
    p.rewind === structure.rewind &&
    JSON.stringify(p.recipeUnits) === JSON.stringify(profile.recipeUnits) &&
    typeof frame.session === 'string' &&
    Number.isInteger(frame.sequence) &&
    Number.isInteger(frame.revision) &&
    Number.isFinite(frame.speed) &&
    frame.speed >= 0 &&
    Array.isArray(frame.units) &&
    frame.units.length === structure.units &&
    frame.units.filter((u) => u.reference).length === 1 &&
    frame.units.every(
      (unit, i) =>
        unit.id === 'PU' + (i + 1) &&
        typeof unit.participating === 'boolean' &&
        typeof unit.alarm === 'boolean' &&
        typeof unit.reference === 'boolean' &&
        (!unit.reference || unit.participating) &&
        (!unit.participating ||
          unit.reference ||
          (Number.isFinite(unit.deviation) && Number.isFinite(unit.horizontalDeviation))),
    ) &&
    Array.isArray(frame.history) &&
    Array.isArray(frame.events)
  );
}

export function usePress() {
  const frame = shallowRef<Frame>();
  const status = ref('正在连接仿真网关');
  const pending = ref(false);
  const message = ref('');
  let timer = 0,
    closed = false,
    lastChange = 0;
  let lastSession = '',
    lastSequence = -1;
  let awaiting: { session: string; revision: number; deadline: number } | undefined;
  const snapshot = computed<Snapshot>(() => ({
    quality: frame.value ? 'valid' : 'stale',
    running: !!frame.value?.speed,
    speed: frame.value?.speed ?? 0,
    units: frame.value?.units.map((unit, i) => ({ ...unit, color: colors[i % colors.length] })) ?? [],
  }));

  function lost(reason: string) {
    frame.value = undefined;
    status.value = reason;
    if (pending.value) message.value = '执行结果未知，请核对回读，勿重复发送';
    pending.value = false;
    awaiting = undefined;
  }

  async function poll() {
    try {
      const res = await fetch('/api/gravure', { cache: 'no-store', signal: AbortSignal.timeout(1400) });
      if (!res.ok) throw new Error();
      const next: Frame = await res.json();
      if (closed) return;
      if (!valid(next)) return lost('仿真数据与本机配置不符');
      if (lastSession !== next.session || lastSequence !== next.sequence) lastChange = Date.now();
      lastSession = next.session;
      lastSequence = next.sequence;
      if (Date.now() - lastChange > 1500) return lost('仿真周期停滞');
      frame.value = next;
      status.value = '仿真在线';
      if (awaiting) {
        if (awaiting.session !== next.session || Date.now() > awaiting.deadline) {
          message.value = '结果未知，请核对当前反馈';
        } else if (next.revision === awaiting.revision) {
          message.value = '已受理，等待周期回读';
          return;
        } else {
          message.value = '仿真指令已回读';
        }
        awaiting = undefined;
        pending.value = false;
      }
    } catch {
      lost('仿真连接中断');
    } finally {
      if (!closed) timer = window.setTimeout(poll, 300);
    }
  }

  async function send(action: Action, value = 0) {
    if (!frame.value || pending.value) return;
    const { revision, session } = frame.value;
    pending.value = true;
    message.value = '发送中';
    try {
      const res = await fetch('/api/gravure', {
        method: 'POST',
        signal: AbortSignal.timeout(1600),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, value, revision, session }),
      });
      if (res.status === 409) {
        pending.value = false;
        message.value = '仿真请求被拒绝，请核对状态或配方版本';
      } else if (
        res.status === 202 &&
        (await res.json()).accepted === true &&
        frame.value?.session === session
      ) {
        awaiting = { revision, session, deadline: Date.now() + 3000 };
        message.value = '已受理，等待周期回读';
      } else throw new Error();
    } catch {
      lost('仿真请求中断');
    }
  }
  onMounted(poll);
  onUnmounted(() => {
    closed = true;
    window.clearTimeout(timer);
  });
  return { frame, snapshot, send, status, pending, message };
}
