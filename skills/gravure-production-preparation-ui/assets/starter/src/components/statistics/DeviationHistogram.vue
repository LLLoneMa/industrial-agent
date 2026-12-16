<script setup lang="ts">
import { computed } from 'vue';
import type { DeviationSegment } from '../../domain/deviationStatistics';
import HmiChart from '../charts/HmiChart.vue';
import { histogramOption, type ChartOptionFactory } from '../charts/options';
const props = defineProps<{ segment?: DeviationSegment; tolerance: number; label: string; maximumCount?: number }>();
const option = computed<ChartOptionFactory>(() => {
  const bins = props.segment?.bins.slice() ?? Array(42).fill(0), tolerance = props.tolerance, maximum = props.maximumCount;
  return palette => histogramOption(palette, bins, tolerance, maximum);
});
</script>
<template>
  <div class="deviation-histogram">
    <HmiChart :empty-text="!segment?.valid ? '无数据' : undefined" :option="option" :label="`${label}，有效样本 ${segment?.valid ?? 0}，公差内 ${segment?.within ?? 0}，公差 ±${tolerance} mm`" />
    <span class="overflow-label overflow-low">&lt; −0.20</span><span class="overflow-label overflow-high">&gt; +0.20</span>
  </div>
</template>
<style scoped>
.deviation-histogram { position: relative; height: 240px; width: 100%; }
.overflow-label { position: absolute; bottom: 0; font-size: 12px; color: var(--ui-warning); pointer-events: none; }
.overflow-low { left: 28px; } .overflow-high { right: 8px; }
</style>
