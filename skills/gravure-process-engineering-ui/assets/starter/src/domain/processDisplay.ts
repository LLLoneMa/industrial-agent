import type { Snapshot } from './machine';
import type { ProductionState } from './process';

export function motionFeedback(snapshot: Snapshot, production: ProductionState) {
  if (snapshot.quality !== 'valid')
    return { motion: '反馈无效', request: '结果待核对' };
  if (production.status === 'unknown')
    return { motion: processDisplay(snapshot, production.status).motion, request: '结果待核对' };
  if (!snapshot.motion) {
    const unstarted = production.status === 'idle' && !production.reason &&
      !snapshot.running && snapshot.speed === 0 && snapshot.targetSpeed === 0;
    return unstarted
      ? { motion: '尚未发起运动请求', request: '尚未发起' }
      : { motion: '未提供运动反馈', request: '缺少完成反馈，请核对' };
  }
  const changing = ['accelerating', 'decelerating'].includes(snapshot.motion.status);
  return {
    motion: processDisplay(snapshot, production.status).motion,
    request: changing ? '执行中' : Number.isFinite(snapshot.speed) && snapshot.speed === snapshot.targetSpeed
      ? '已到达目标速度' : '待核对目标速度',
    remaining: changing && Number.isFinite(snapshot.motion.remainingSeconds)
      ? snapshot.motion.remainingSeconds.toFixed(1) : undefined,
  };
}

/** Display live evidence without turning an unstarted workflow into a stopped machine. */
export function processDisplay(snapshot: Snapshot, stage: ProductionState['status']) {
  if (snapshot.quality !== 'valid') return { stage: '工况待核对', motion: '反馈无效' };
  const motion = snapshot.motion
    ? { accelerating: '加速中', decelerating: '减速中', steady: '稳速', stopped: '已停止' }[
        snapshot.motion.status
      ]
    : '未提供反馈';
  if (snapshot.motion?.status === 'accelerating') return { stage: '加速中', motion };
  if (snapshot.motion?.status === 'decelerating') return { stage: '减速中', motion };
  if (!snapshot.running && snapshot.speed === 0) return {
    stage: stage === 'unknown' ? '已停止 · 运行阶段待核对' : '已停止', motion,
  };
  if (stage === 'unknown') return { stage: '运行阶段待核对', motion };
  const names = {
    idle: '运行中（未进入调机流程）',
    'low-speed': '低速空转',
    linking: '联动走料',
    running: '运行中',
  };
  return { stage: names[stage], motion };
}

/** Invalid samples never masquerade as stopped or zero speed. */
export function liveSpeed(snapshot: Snapshot): string {
  return snapshot.quality === 'valid' && Number.isFinite(snapshot.speed)
    ? snapshot.speed.toFixed(2) : '—';
}
