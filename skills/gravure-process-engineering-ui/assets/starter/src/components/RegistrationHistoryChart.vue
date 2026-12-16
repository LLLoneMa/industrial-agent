<script setup lang="ts">
import { uiText } from '../i18n/index';

import { computed, shallowRef, watch } from 'vue';
import type { ProcessSample } from '../domain/processEngineering';
import HmiChart from './charts/HmiChart.vue';
import { historyOption, registrationData, type ChartOptionFactory } from './charts/options';
const props = defineProps<{ samples: ProcessSample[]; unitId: string; start: number; end: number; extent: number; tolerance: number; detailed?: boolean }>();
const resetKey = computed(() => `${props.unitId}:${Math.round(props.end - props.start)}`);
const snapshot = shallowRef<{ key: string; start: number; end: number; samples: ProcessSample[] }>();
const view = computed(() => snapshot.value?.key === resetKey.value && props.detailed ? snapshot.value : props);
function zoomChanged(zoomed: boolean) {
  if (!zoomed) { snapshot.value = undefined; return; }
  if (!props.detailed || snapshot.value) return;
  // Keep one bounded view, independent of the rolling live cache. Live sampling continues.
  snapshot.value = {
    key: resetKey.value, start: props.start, end: props.end,
    samples: props.samples.filter(s => s.unitId === props.unitId && s.at >= props.start && s.at <= props.end).map(s => ({ ...s })),
  };
}
watch([resetKey, () => props.detailed], () => { snapshot.value = undefined; });
const data = computed(() => registrationData(view.value.samples, props.unitId, view.value.start, view.value.end, props.extent));
const counts = computed(() => data.value.map(axis => axis.filter(point => point[2] !== null).length));
const empty = computed(() => counts.value.every(n => !n));
const overflow = computed(() => data.value.some(axis => axis.some(point => point[2] !== null && Math.abs(point[2]) > props.extent)));
const option = computed<ChartOptionFactory>(() => {
  const config = { data: data.value, names: ['纵向', '横向'], start: view.value.start, end: view.value.end, min: -props.extent, max: props.extent, unit: 'mm', detailed: !!props.detailed, tolerance: props.tolerance, zoom: !!props.detailed };
  return palette => historyOption(palette, config);
});
</script>
<template>
  <div class="deviation-history" :class="{ 'history-detailed': detailed }">
    <span v-if="detailed" class="axis-unit">{{ uiText("偏差 / mm · 纵向 ") }}{{ uiText(counts[0]) }}{{ uiText(" / 横向 ") }}{{ uiText(counts[1]) }}{{ uiText(" 有效样本") }}</span>
    <div class="history-plot">
      <HmiChart :empty-text="empty ? '暂无有效偏差样本' : undefined" :option="option" :label="`${unitId} 纵向及横向偏差历史，量程正负${extent}毫米`" :reset-key="resetKey" :zoom="detailed" :passive="!detailed" @zoom-change="zoomChanged" />
    </div>
    <span v-if="overflow || tolerance > extent" class="chart-overflow">{{ uiText(tolerance > extent ? '公差超出量程，请扩大量程' : '存在超量程样本') }}</span>
  </div>
</template>
<style scoped>
.deviation-history { position: relative; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.history-plot { position: relative; flex: 1; min-height: 60px; min-width: 0; }
.chart-overflow { flex-shrink: 0; color: var(--ui-warning); font-size: 14px; line-height: 1.5; }
.axis-unit { color: var(--ui-muted); font-size: 14px; }
.history-detailed { height: 100%; }
</style>
