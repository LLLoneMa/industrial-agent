import type { Snapshot } from './machine';
import type { ProcessSnapshot } from './process';
import { recipeProcess, selectedSignalFrame } from './processEngineering';

// Display diagnostics only; command eligibility remains in the process service.
export function preparationTargetGuidance(state: ProcessSnapshot, snapshot: Snapshot) {
  const recipe = state.appliedRecipe;
  if (!recipe) return [];
  const reference = recipeProcess(recipe).reference;
  return recipe.units
    .filter((id) => id !== reference)
    .flatMap((id) => {
      const unit = snapshot.units.find((u) => u.id === id);
      const frame = selectedSignalFrame(state, id);
      const reason = !unit
        ? '当前设备中缺少此色组'
        : !state.windows.some((w) => w.unitId === id && w.applied)
          ? '未设置有效检测窗'
          : snapshot.quality !== 'valid'
            ? '设备数据无效，等待连接恢复'
            : frame &&
                (frame.quality !== 'valid' ||
                  frame.recovering ||
                  frame.fault ||
                  !frame.samples.length || frame.jointValid === false)
              ? `检测信号无效：${frame.jointReason || '检查双光眼与采样'}`
              : !Number.isFinite(unit.deviation)
                ? '偏差反馈无效，核对本组与参考组信号'
                : unit.alarm && !unit.deviationAlarm
                  ? '存在设备报警，请检查报警详情'
                  : state.production.status === 'running' && unit.alarm
                    ? '偏差超限，请检查套准'
                    : '';
      return reason
        ? [
            {
              id,
              reason,
              action: !unit ? 'recipe' : reason.includes('报警') ? 'alarms' : 'detection',
            },
          ]
        : [];
    });
}
