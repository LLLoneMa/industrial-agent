import { translate, dateLocale } from '../../i18n';
import type { EChartsOption } from 'echarts';
import type { ProcessSample } from '../../domain/processEngineering';

export interface ChartPalette { text: string; muted: string; border: string; surface: string; accent: string; horizontal: string; warning: string; font: string }
export type ChartOptionFactory = (palette: ChartPalette) => EChartsOption;
export type TimedValue = { at: number; value: number | null };
// Third dimension retains the actual value when a display range clips the line.
export function timedData(samples: TimedValue[], extent?: number): Array<[number, number | null, number | null]> {
  const data: Array<[number, number | null, number | null]> = [];
  let previous: number | undefined;
  for (const sample of samples) {
    if (previous !== undefined && sample.at - previous > 1500) data.push([previous + 1, null, null]);
    const value = sample.value !== null && Number.isFinite(sample.value) ? sample.value : null;
    data.push([sample.at, value === null ? null : extent === undefined ? value : Math.max(-extent, Math.min(extent, value)), value]);
    previous = sample.at;
  }
  return data;
}
export function registrationData(samples: ProcessSample[], unit: string, start: number, end: number, extent: number) {
  const selected = samples.filter(s => s.unitId === unit && s.at >= start && s.at <= end);
  return (['vertical', 'horizontal'] as const).map(axis => timedData(selected.map(s => ({ at: s.at, value: s[axis] })), extent));
}
export function binLabel(index: number) {
  if (index === 0) return '< −0.20 mm';
  if (index === 41) return '> +0.20 mm';
  return `[${(-.2 + (index - 1) * .01).toFixed(2)}, ${(-.2 + index * .01).toFixed(2)}${index === 40 ? ']' : ')'} mm`;
}
const time = (value: number) => new Date(value).toLocaleTimeString(dateLocale(), { hour12: false });
function base(p: ChartPalette): EChartsOption {
  return { animation: false, textStyle: { fontFamily: p.font, fontSize: 14, color: p.text },
    tooltip: { renderMode: 'richText', confine: true, triggerOn: 'mousemove|click|mousewheel', backgroundColor: p.surface, borderColor: p.border, textStyle: { color: p.text, fontSize: 15 } },
  };
}
function valueAxis(p: ChartPalette) {
  return { type: 'value' as const, axisLabel: { color: p.muted, fontSize: 14 }, nameTextStyle: { color: p.muted, fontSize: 14 }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: p.border, type: 'dashed' as const } } };
}
export function histogramOption(p: ChartPalette, bins: number[], tolerance: number, maximumCount = 0): EChartsOption {
  const maximum = Math.max(2, Math.ceil(Math.max(maximumCount, ...bins, 0) / 2) * 2);
  const band = Math.min(.2, tolerance);
  return { ...base(p), grid: { left: 48, right: 24, top: 34, bottom: 48 },
    xAxis: { ...valueAxis(p), min: -.25, max: .25, interval: .05, name: translate('偏差 mm'), nameLocation: 'middle', nameGap: 30, splitLine: { show: false },
      axisLabel: { color: p.muted, fontSize: 14, showMinLabel: false, showMaxLabel: false, formatter: (v: number) => Math.abs(v * 10 - Math.round(v * 10)) > 1e-8 ? '' : v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}` } },
    yAxis: { ...valueAxis(p), min: 0, max: maximum, minInterval: 1, splitNumber: 2, name: translate('样本数') },
    tooltip: { ...base(p).tooltip, trigger: 'item', formatter: (item: any) => `${binLabel(item.dataIndex)}\n${item.value[1]} ${translate('个样本')}` },
    series: [{ type: 'bar', name: translate('偏差分布'), barWidth: '72%', data: Array.from({ length: 42 }, (_, i) => ({
      value: [i === 0 ? -.215 : i === 41 ? .215 : -.195 + (i - 1) * .01, bins[i] ?? 0],
      itemStyle: { color: i === 0 || i === 41 ? p.warning : p.accent, borderRadius: [2, 2, 0, 0] },
    })),
    markArea: { silent: true, itemStyle: { color: p.accent, opacity: .09 }, data: [[{ xAxis: -band }, { xAxis: band }]] },
    markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: p.accent, opacity: .65, type: 'dashed' }, data: [{ xAxis: -band }, { xAxis: band }] },
    }],
  };
}
export function historyOption(p: ChartPalette, config: { data: ReturnType<typeof timedData>[]; names: string[]; start: number; end: number; min: number; max: number; unit: string; detailed: boolean; tolerance?: number; zoom?: boolean }): EChartsOption {
  const { data, names, start, end, min, max, unit, detailed, tolerance, zoom } = config;
  return { ...base(p), grid: { left: detailed ? 62 : 8, right: detailed ? 20 : 8, top: detailed ? 28 : 8, bottom: zoom ? 60 : detailed ? 34 : 8 },
    xAxis: { type: 'time', min: start, max: Math.max(start + 1, end), show: detailed, splitNumber: 3, axisLabel: { color: p.muted, fontSize: 13, hideOverlap: true, formatter: time }, axisLine: { lineStyle: { color: p.border } }, axisTick: { show: false }, splitLine: { show: false } },
    yAxis: { ...valueAxis(p), min, max, splitNumber: 4, ...(min < 0 ? { interval: (max - min) / 4 } : {}), name: detailed ? unit : '', axisLabel: { show: detailed, color: p.muted, fontSize: 14, formatter: (v: number) => `${v > 0 && min < 0 ? '+' : ''}${Number(v.toFixed(3))}` } },
    tooltip: { ...base(p).tooltip, show: detailed, trigger: 'axis', formatter: (items: any) => {
      const entries = (Array.isArray(items) ? items : [items]).filter((i: any) => i.value?.[2] !== null && i.value?.[2] !== undefined);
      return entries.length ? `${time(entries[0].value[0])}\n${entries.map((i: any) => `${i.seriesName}  ${Number(i.value[2]).toFixed(unit === 'N' ? 1 : 3)} ${unit}`).join('\n')}` : translate('无有效样本');
    } },
    ...(zoom ? { dataZoom: [{ id: 'history-slider', type: 'slider' as const, xAxisIndex: 0, bottom: 8, height: 22, filterMode: 'none' as const, showDetail: false, borderColor: p.border, textStyle: { color: p.muted }, dataBackground: { lineStyle: { color: p.muted }, areaStyle: { color: p.border } }, selectedDataBackground: { lineStyle: { color: p.accent }, areaStyle: { color: p.accent } }, moveHandleSize: 8 }] } : {}),
    series: data.map((values, index) => ({ id: names[index], name: translate(names[index]!), type: 'line' as const, data: values, encode: { x: 0, y: 1 }, connectNulls: false, smooth: false, showSymbol: true, symbol: 'circle', symbolSize: detailed ? 4 : 2, lineStyle: { width: 2, color: index ? p.horizontal : p.accent }, itemStyle: { color: index ? p.horizontal : p.accent }, silent: !detailed,
      ...(index === 0 && min < 0 ? { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: p.warning, type: 'dashed' as const }, data: [{ yAxis: 0, lineStyle: { color: p.muted, type: 'solid' as const, opacity: .55 } }, ...(tolerance !== undefined && tolerance <= max ? [{ yAxis: tolerance }, { yAxis: -tolerance }] : [])] } } : {}),
    })),
  };
}
