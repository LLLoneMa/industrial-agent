<script setup lang="ts">
import { computed } from 'vue';
const props = defineProps<{
  history: { time: number; speed: number; values: Record<string, number | null> }[];
  selected: string;
}>();
const readings = computed(() =>
  props.history
    .map((row) => row.values[props.selected])
    .filter((value): value is number => Number.isFinite(value)),
);
const maximum = computed(() => Math.max(...readings.value.map(Math.abs)));
const mean = computed(
  () => readings.value.reduce((sum, value) => sum + Math.abs(value), 0) / readings.value.length,
);
</script>
<template>
  <section>
    <h2>套准统计 · {{ selected }}</h2>
    <p>纵向偏差 · 最近 {{ history.length }} 个采样点</p>
    <template v-if="readings.length">
      <p>有效样本 {{ readings.length }} 次</p>
      <p>最大绝对偏差 {{ maximum.toFixed(3) }} mm</p>
      <p>平均绝对偏差 {{ mean.toFixed(3) }} mm</p>
    </template>
    <p v-else>暂无跟随组有效采样</p>
  </section>
</template>
