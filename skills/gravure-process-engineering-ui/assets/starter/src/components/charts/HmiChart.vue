<script setup lang="ts">
import { locale } from '../../i18n';
import { uiText } from '../../i18n/index';

import { onMounted, onBeforeUnmount, shallowRef, watch, useTemplateRef } from 'vue';
import type { EChartsType } from 'echarts/core';
import type { ChartOptionFactory, ChartPalette } from './options';
const props = defineProps<{ option: ChartOptionFactory; label: string; resetKey?: string; zoom?: boolean; passive?: boolean; emptyText?: string }>();
const emit = defineEmits<{ 'zoom-change': [zoomed: boolean] }>();
const host = useTemplateRef<HTMLDivElement>('host');
const state = shallowRef<'loading' | 'ready' | 'error'>('loading');
const zoomed = shallowRef(false);
const resourceFailed = shallowRef(false);
let chart: EChartsType | undefined, alive = true, loading = false;
let resizeObserver: ResizeObserver | undefined, themeObserver: MutationObserver | undefined;
let pinned: { startValue: number; endValue: number } | undefined;
function palette(): ChartPalette {
  const css = getComputedStyle(host.value!);
  const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { text: color('--ui-text', '#233b4d'), muted: color('--ui-muted', '#526d80'), border: color('--ui-border', '#c5d3df'), surface: color('--ui-surface', '#f7fbfe'), accent: color('--ui-chart-vertical', '#087d9c'), horizontal: color('--ui-chart-horizontal', '#8b47b5'), warning: color('--ui-warning', '#976800'), font: css.fontFamily };
}
function fail(stage: string, error: unknown) {
  // Keep the original exception available: the fallback alone cannot distinguish
  // dependency loading, initialization, option rendering and resize failures.
  console.warn(`[HmiChart] ${props.label}: ${stage}`, error);
  chart?.dispose(); chart = undefined; state.value = 'error';
}
function update() {
  if (!chart || !host.value) return;
  try {
    const option = props.option(palette());
    if (pinned && props.zoom) option.dataZoom = [{ ...((option.dataZoom as any[])?.[0] ?? {}), ...pinned, rangeMode: ['value', 'value'] }];
    chart.setOption(option, { replaceMerge: ['series'], lazyUpdate: false });
  } catch (error) { fail('render', error); }
}
function resetZoom() {
  pinned = undefined; zoomed.value = false;
  emit('zoom-change', false);
  try { chart?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 }); }
  catch (error) { fail('zoom-reset', error); }
}
async function initialize() {
  if (!alive || loading || chart || !host.value?.clientWidth || !host.value.clientHeight) return;
  loading = true; state.value = 'loading';
  let imported = false;
  try {
    const runtime = await import('./runtime');
    imported = true; resourceFailed.value = false;
    if (!alive || !host.value) return;
    chart = runtime.init(host.value, undefined, { renderer: 'svg' });
    // The labelled host owns the accessible image; avoid a second unnamed SVG image.
    host.value.querySelector('svg')?.setAttribute('aria-hidden', 'true');
    chart.on('datazoom', () => {
      const zoom = (chart?.getOption().dataZoom as any[])?.[0];
      zoomed.value = !!zoom && (zoom.start > 0 || zoom.end < 100);
      pinned = zoomed.value ? { startValue: zoom.startValue, endValue: zoom.endValue } : undefined;
      emit('zoom-change', zoomed.value);
    });
    state.value = 'ready'; update();
  } catch (error) { if (alive) { resourceFailed.value = !imported; fail(imported ? 'initialize' : 'import', error); } }
  finally { loading = false; }
}
function retry() {
  // Failed ESM requests are cached by the browser. A user-initiated reload is explicit.
  if (resourceFailed.value) window.location.reload(); else void initialize();
}
function resize() {
  if (!host.value?.clientWidth || !host.value.clientHeight) return;
  if (!chart) { if (state.value !== 'error') void initialize(); return; }
  try { chart.resize(); }
  catch (error) { fail('resize', error); }
}
watch(locale, update, { flush: 'post' });
watch(() => props.option, update, { flush: 'post' });
watch(() => props.resetKey, () => { resetZoom(); update(); }, { flush: 'post' });
onMounted(() => {
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host.value!);
  const theme = host.value!.closest('[data-background]');
  themeObserver = new MutationObserver(update);
  if (theme) themeObserver.observe(theme, { attributes: true, attributeFilter: ['data-background', 'class'] });
  window.addEventListener('resize', resize);
  void initialize();
});
onBeforeUnmount(() => {
  alive = false; resizeObserver?.disconnect(); themeObserver?.disconnect();
  window.removeEventListener('resize', resize); chart?.dispose(); chart = undefined;
});
</script>
<template>
  <div class="hmi-chart" :class="{ 'chart-passive': passive, 'chart-with-zoom': zoom }" :data-chart-state="state">
    <div ref="host" class="hmi-chart-surface" role="img" :aria-label="uiText(label)" :aria-description="uiText(emptyText)" />
    <div v-if="state !== 'ready'" class="chart-load-state" role="status">
      <span>{{ uiText(state === 'error' ? resourceFailed ? '图表暂不可用，刷新前请先保存未提交编辑' : '图表加载失败，数据摘要仍可查看' : '正在加载图表…') }}</span>
      <button v-if="state === 'error' && !passive" type="button" @click="retry">{{ uiText(resourceFailed ? '刷新页面' : '重试图表') }}</button>
    </div>
    <span v-if="state === 'ready' && emptyText" class="chart-empty" :class="{ 'empty-with-zoom': zoom }">{{ uiText(emptyText) }}</span>
    <div v-if="zoom && state === 'ready'" class="chart-controls">
      <span role="status">{{ uiText(zoomed ? '固定时间段' : '跟随实时') }}</span>
      <button class="chart-zoom-reset" type="button" :disabled="!zoomed" @click="resetZoom">{{ uiText("恢复完整时间范围") }}</button>
    </div>
  </div>
</template>
<style scoped>
.hmi-chart { position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0; }
.hmi-chart-surface { width: 100%; height: 100%; }
.chart-empty { position: absolute; inset: 30px 24px 48px 48px; display: grid; place-items: center; color: var(--ui-muted); font-size: 16px; pointer-events: none; }
.empty-with-zoom { bottom: 112px; }
.chart-passive .chart-empty { inset: 0; font-size: 14px; }
.chart-passive { pointer-events: none; }
.chart-load-state { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: var(--ui-muted); font-size: 14px; background: var(--ui-surface); }
.chart-with-zoom { display: flex; flex-direction: column; }
.chart-with-zoom .hmi-chart-surface { flex: 1; height: auto; min-height: 0; }
.chart-controls { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; padding: 2px 8px; color: var(--ui-muted); font-size: 13px; }
.chart-zoom-reset { min-height: 32px; padding: 2px 8px; font-size: 14px; border: 0; border-radius: 4px; background: var(--ui-soft); color: var(--ui-accent); }
.chart-zoom-reset:disabled { color: var(--ui-muted); opacity: .65; }
</style>
