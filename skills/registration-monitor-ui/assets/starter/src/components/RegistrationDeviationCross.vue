<script setup lang="ts">
import { uiText } from '../i18n/index';

import { computed } from 'vue';

// Read-only deviation plot shared by normal, compact and expanded registration cards.
const props = withDefaults(defineProps<{
  unitId: string;
  vertical: number | null;
  horizontal: number | null;
  tolerance: number;
  extent: number;
  alarm?: boolean;
  axisLabels?: boolean;
}>(), { axisLabels: true });
// Equal units on both axes; the circle is a reference radius, not a radial alarm rule.
const point = computed(() =>
  props.vertical === null || props.horizontal === null
    ? undefined
    : {
        x: 90 + Math.max(-1, Math.min(1, props.horizontal / props.extent)) * 64,
        y: 90 - Math.max(-1, Math.min(1, props.vertical / props.extent)) * 64,
      }
);
const radius = computed(() => props.tolerance / props.extent * 64);
</script>

<template>
  <svg class="deviation-cross" :class="{ alarm }" viewBox="0 0 180 180" role="img" :aria-label="uiText(`${unitId}只读偏差图`)">
    <circle class="plot-boundary" cx="90" cy="90" r="64" />
    <circle v-if="tolerance <= extent" class="tolerance-ring" cx="90" cy="90" :r="radius" />
    <path class="plot-axes" d="M20 90H160 M90 20V160 M155 85L160 90L155 95 M85 25L90 20L95 25" />
    <path v-if="point" class="point-guide" :d="`M90 ${point.y}H${point.x}V90`" />
    <circle v-if="point" class="deviation-point" :cx="point.x" :cy="point.y" r="5" />
    <text v-else x="90" y="95" text-anchor="middle">—</text>
    <template v-if="axisLabels !== false"><text x="99" y="20">{{ uiText("纵＋") }}</text><text x="142" y="112">{{ uiText("横＋") }}</text></template>
  </svg>
</template>

<style scoped>
.deviation-cross { display: block; }
.plot-boundary { fill: none; stroke: var(--ui-border); stroke-width: 1; }
.plot-axes { stroke: var(--ui-muted); opacity: .55; fill: none; stroke-width: 1.5; }
.tolerance-ring { fill: var(--ui-ok-bg); stroke: var(--ui-ok); stroke-dasharray: 3 3; stroke-width: 1.5; }
.point-guide { fill: none; stroke: var(--ui-accent); opacity: .6; stroke-dasharray: 2 3; }
.deviation-point { fill: var(--ui-accent); stroke: var(--ui-surface); stroke-width: 2; }
.alarm .deviation-point { fill: var(--ui-warning); }
.deviation-cross text { fill: var(--ui-muted); font-size: 13px; }
</style>
