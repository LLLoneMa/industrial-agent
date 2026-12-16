import type { ProcessSample } from './processEngineering';

export type DeviationAxis = 'vertical' | 'horizontal';

// All charts use the same explicit window; missing samples remain gaps.
export function deviationTrace(samples: ProcessSample[], unitId: string, axis: DeviationAxis, start: number, end: number, extent: number) {
  const segments: string[] = [];
  let line = '', previous: number | undefined;
  let count = 0, overflow = false;
  const points: Array<{ x: number; y: number }> = [];
  for (const sample of samples) {
    if (sample.unitId !== unitId || sample.at < start || sample.at > end) continue;
    const value = sample[axis];
    if (value === null || !Number.isFinite(value)) {
      if (line) segments.push(line);
      line = ''; previous = sample.at; continue;
    }
    if (previous !== undefined && sample.at - previous > 1500) {
      if (line) segments.push(line);
      line = '';
    }
    overflow ||= Math.abs(value) > extent;
    const x = (sample.at - start) * 600 / Math.max(1, end - start);
    const y = 100 - Math.max(-extent, Math.min(extent, value)) * 80 / extent;
    points.push({ x, y });
    line += `${line ? ' L' : 'M'}${x},${y}`;
    previous = sample.at; count++;
  }
  if (line) segments.push(line);
  return { segments, points, count, overflow };
}

export function automaticLabel(automatic?: { status: string }) {
  if (!automatic) return '未启用';
  return ({ off: '手动', tracking: '自动跟踪', blocked: '自动受阻' } as Record<string, string>)[automatic.status] ?? '状态待核对';
}

export function deviationText(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(3)}` : '—';
}
