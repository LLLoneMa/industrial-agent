import type { DetectionWindow, SignalFrame } from './process';
import type { EyeChannel, MarkCandidate, UnitProcess } from './processEngineering';

// Local Mock contract only. Real adapters must provide calibrated, aligned acquisition evidence.
export const jointMockRule = { phaseOffset: 0, tolerancePoints: 2, amplitudeScale: 1.25 } as const;
export function signalY(value: number, channel: EyeChannel) {
  const amplitude = Math.min(1, Math.abs(value) / jointMockRule.amplitudeScale);
  return 0.5 + (channel === 'upper' ? -0.5 : 0.5) * amplitude;
}
export function eyeReason(frame?: SignalFrame) {
  if (!frame?.samples.length) return '无采样';
  if (frame.fault) return frame.fault === 'eye' ? '光眼异常' : '零位异常';
  if (frame.recovering) return '恢复中';
  if (Date.now() - (frame.receivedAt ?? frame.startedAt) > 2000) return '信号中断／过期';
  return {
    valid: '',
    weak: '弱信号',
    incomplete: '不完整帧',
    stale: '信号中断／过期',
    invalid: '信号无效',
  }[frame.quality];
}
function peaks(
  frame: SignalFrame,
  channel: EyeChannel,
  window?: DetectionWindow,
  rule?: UnitProcess
): MarkCandidate[] {
  // Non-default mark recipes require explicit shape/order evidence from the adapter.
  if (
    !frame.marks &&
    rule &&
    (rule.markShape !== 'line' ||
      rule.markAngle !== 0 ||
      rule.markOrder !== Number(frame.unitId.slice(2)))
  )
    return [];
  // Input is normalized mark response from the Mock adapter, independent of legacy T1/T2 polarity.
  const values = frame.samples.map(Math.abs);
  const threshold = Math.max(0.05, Math.max(...values) * 0.55);
  return values.flatMap((v, i) => {
    const position = i / Math.max(1, values.length - 1),
      y = signalY(v, channel);
    if (
      i === 0 ||
      i === values.length - 1 ||
      v < threshold ||
      v <= values[i - 1] ||
      v < values[i + 1]
    )
      return [];
    if (
      window &&
      (position < window.x ||
        position > window.x + window.width ||
        y < window.y ||
        y > window.y + window.height)
    )
      return [];
    if (
      frame.marks &&
      rule &&
      !frame.marks.some(
        (m) =>
          Math.abs(m.position - position) <= 1 / (values.length - 1) &&
          m.shape === rule.markShape &&
          m.order === rule.markOrder &&
          Math.abs(((m.angle - rule.markAngle + 540) % 360) - 180) <= 2
      )
    )
      return [];
    return [
      {
        id: `${channel}-${frame.sequence}-${i}`,
        channel,
        position,
        amplitude: v,
        sequence: frame.sequence,
      },
    ];
  });
}
export function jointSignal(
  upper?: SignalFrame,
  lower?: SignalFrame,
  window?: DetectionWindow,
  rule?: UnitProcess
) {
  const upperReason = eyeReason(upper),
    lowerReason = eyeReason(lower);
  let reason = [upperReason && `上光眼：${upperReason}`, lowerReason && `下光眼：${lowerReason}`]
    .filter(Boolean)
    .join('；');
  const candidates: MarkCandidate[] = [];
  const synchronized = !!upper?.acquisitionId && upper.acquisitionId === lower?.acquisitionId;
  if (!reason && !synchronized) reason = '两路采集周期未对齐／缺少同步证据';
  const signalsValid = !reason;
  if (signalsValid && upper && lower) {
    const a = peaks(upper, 'upper', window, rule),
      b = peaks(lower, 'lower', window, rule);
    const tolerance =
      jointMockRule.tolerancePoints /
      Math.max(1, upper.samples.length - 1, lower.samples.length - 1);
    // Normalized positions are floating-point fractions: retain the inclusive
    // two-sample boundary without extending it by any meaningful sample distance.
    const pairs = a.flatMap((u) =>
      b
        .filter((l) => Math.abs(l.position - u.position - jointMockRule.phaseOffset) <= tolerance + Number.EPSILON * 8)
        .map((l) => ({ u, l }))
    );
    const ambiguous = pairs.some(
      (p) => pairs.filter((q) => q.u.id === p.u.id || q.l.id === p.l.id).length > 1
    );
    if (ambiguous) reason = '上下光眼候选配对有歧义，请缩小检测窗';
    else
      for (const { u, l } of pairs)
        candidates.push({
          ...u,
          id: `joint:${u.id}:${l.id}`,
          lowerPosition: l.position,
          lowerSequence: l.sequence,
          acquisitionId: upper.acquisitionId,
        });
    if (!reason && !candidates.length)
      reason =
        !a.length || !b.length ? '检测窗内未找到完整双路参考色标' : '上下光眼参考色标位置不匹配';
    if (rule && (rule.markDirection === 'reverse') !== (rule.printSide === 'back'))
      candidates.reverse();
  }
  return {
    upperReason,
    lowerReason,
    signalsValid,
    synchronized,
    valid: !reason,
    reason,
    candidates,
  };
}
