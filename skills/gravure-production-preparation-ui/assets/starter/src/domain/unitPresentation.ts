import type { Structure } from './config';
import type { Snapshot, UnitState } from './machine';

// Configuration defines identity; feedback only supplies runtime values.
export function configuredUnits(structure: Structure, snapshot: Snapshot) {
  return Array.from({ length: structure.units }, (_, index) => {
    const id = `PU${index + 1}`;
    const feedback = snapshot.units.find((unit) => unit.id === id);
    const placeholder: UnitState = {
      id,
      color: '#9dafba',
      colorName: '未配置',
      reference: index === 0,
      deviation: null,
      alarm: false,
    };
    return {
      ...(feedback ?? placeholder),
      hasFeedback: !!feedback,
      valid:
        !!feedback &&
        snapshot.quality === 'valid' &&
        (feedback.reference || Number.isFinite(feedback.deviation)),
    };
  });
}

export interface MachineObjectStatus {
  kind: 'normal' | 'alarm' | 'unknown' | 'inactive';
  label: string;
  description: string;
}

/** Current feedback only: recovered, unacknowledged history is not a live fault. */
export function machineObjectStatus(snapshot: Snapshot, id: string): MachineObjectStatus {
  if (snapshot.quality !== 'valid')
    return { kind: 'unknown', label: '数据无效', description: '数据无效，当前故障与运行状态未知' };
  if (id === 'unwinder' || id === 'rewinder') return { kind: 'normal', label: '', description: '' };
  const unit = snapshot.units.find((unit) => unit.id === id);
  if (!unit) return { kind: 'unknown', label: '无数据', description: '暂无运行数据，当前状态未知' };
  if (unit.alarm)
    return { kind: 'alarm', label: '报警', description: '当前存在报警，查看详情核对故障条件' };
  if (unit.participating === false)
    return { kind: 'inactive', label: '未参与', description: '未参与本单' };
  if (unit.signalReason) return { kind: 'unknown', label: '检测异常', description: unit.signalReason };
  if (
    !unit.reference &&
    (!Number.isFinite(unit.deviation) || !Number.isFinite(unit.horizontalDeviation))
  )
    return { kind: 'unknown', label: '偏差无效', description: '套准偏差反馈无效' };
  return { kind: 'normal', label: '', description: '' };
}

/** Animation eligibility is read from the current recipe feedback, never the build-time mesh. */
export function machineObjectMoving(snapshot: Snapshot, id: string): boolean {
  if (snapshot.quality !== 'valid' || !snapshot.running || !Number.isFinite(snapshot.speed) || snapshot.speed <= 0)
    return false;
  if (id === 'unwinder' || id === 'rewinder') return true;
  const unit = snapshot.units.find(unit => unit.id === id);
  return !!unit && unit.participating !== false;
}
