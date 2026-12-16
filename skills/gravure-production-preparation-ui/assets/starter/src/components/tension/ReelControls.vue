<script setup lang="ts">
import { uiText, dateLocale } from '../../i18n/index';

import TouchNumberField from './TouchNumberField.vue';
import { ElCheckbox } from 'element-plus';
import { computed, ref } from 'vue';
import { useWorkbench } from '../../stores/workbench';
import { type EngineeringCommand } from '../../domain/processEngineering';
const s = useWorkbench(),
  message = ref('');
const blocked = computed(
  () =>
    s.processOperationBlockReason ||
    (s.snapshot.quality !== 'valid'
      ? '数据无效，请恢复通信后操作。'
      : s.snapshot.running
        ? '设备运行中，请停机后操作。'
        : '')
);
const e = computed(() => s.processState.engineering);
const reels = computed(() =>
  s.processState.reels.filter(
    (r) =>
      r.axis === 'A' ||
      (r.id === 'unwinder' ? s.activeConfig.structure.unwind : s.activeConfig.structure.rewind) ===
        2
  )
);
const selectedAxes = ref<Partial<Record<'unwinder' | 'rewinder', 'A' | 'B'>>>({});
const sides = computed(() => (['unwinder', 'rewinder'] as const).flatMap(id => {
  const axes = reels.value.filter(r => r.id === id);
  const selected = axes.find(r => r.axis === selectedAxes.value[id]) ?? axes.find(r => r.active) ?? axes[0];
  return selected ? [{ id, name: id === 'unwinder' ? '放卷' : '收卷', axes, selected }] : [];
}));
const valid = computed(() => s.snapshot.quality === 'valid');
function remaining(r: (typeof reels.value)[number]) {
  return Math.max(0, (e.value.reelLimits[`${r.id}:${r.axis}`] ?? 20000) - r.length);
}
function estimate(r: (typeof reels.value)[number]) {
  return valid.value && s.snapshot.running && Number.isFinite(s.snapshot.speed) && s.snapshot.speed > 0 && r.active
    ? (remaining(r) / s.snapshot.speed).toFixed(1) + ' min' : '—';
}
function run(fn: () => unknown) {
  try {
    fn();
    message.value = '已完成，请核对读回';
  } catch (error) {
    message.value = (error as Error).message;
  }
}
function act(c: EngineeringCommand) {
  run(() => s.processAction(c));
}
</script>
<template>
  <div class="reel-manager">
    <p v-if="blocked" class="reel-notice" role="status">{{ uiText(blocked) }}</p>
    <div class="reel-sides">
      <section v-for="side in sides" :key="side.id" class="reel-side" :aria-label="uiText(side.name + '管理')">
        <header class="reel-side-header">
          <h3>{{ uiText(side.name) }}</h3>
          <div v-if="side.axes.length > 1" class="axis-selector" :aria-label="uiText(side.name + '轴选择')" role="group">
            <button v-for="axis in side.axes" :key="axis.axis" :aria-pressed="side.selected.axis === axis.axis"
              @click="selectedAxes[side.id] = axis.axis">{{ uiText(axis.axis) }}{{ uiText("轴 ") }}<span>{{ uiText(valid ? (axis.active ? '活动' : '备用') : '待核对') }}</span></button>
          </div>
          <span v-else class="single-axis">{{ uiText("A轴 · 单轴") }}</span>
        </header>
        <div class="reel-axis-body" :key="side.selected.axis">
          <div class="reel-axis-status">
            <strong>{{ uiText(side.selected.axis) }}{{ uiText("轴 · ") }}{{ uiText(valid ? (side.selected.active ? '活动' : '备用') : '状态待核对') }}</strong>
            <span>{{ uiText(!valid ? '运行状态未知' : s.snapshot.running && side.selected.active ? '运行' : '停止') }}</span>
          </div>
          <div class="reel-metrics">
            <div><span>{{ uiText("本轴计长 ") }}<small>m</small></span><strong data-reading="length">{{ uiText(valid ? side.selected.length.toFixed(1) : '—') }}</strong></div>
            <div><span>{{ uiText("距到长 ") }}<small>m</small></span><strong data-reading="remaining">{{ uiText(valid ? remaining(side.selected).toFixed(1) : '—') }}</strong></div>
            <div><span>{{ uiText("预计到长") }}</span><strong class="estimate">{{ uiText(estimate(side.selected)) }}</strong></div>
          </div>
          <div class="reel-fields">
            <label>{{ uiText("卷径 mm") }}<TouchNumberField :label="`${side.name}${side.selected.axis}轴卷径 mm`" :value="side.selected.diameter" :min="50" :max="1500" :disabled="!!blocked"
              :apply="value => s.setProcessReelDiameter(side.id, value, side.selected.axis)" /></label>
            <label>{{ uiText("到长报警 m") }}<TouchNumberField :label="`${side.name}${side.selected.axis}轴到长报警 m`" :value="e.reelLimits[`${side.id}:${side.selected.axis}`] ?? 20000" :min="1" :max="1000000" :disabled="!!blocked"
              :apply="value => s.processAction({ type: 'reel-limit', id: side.id, axis: side.selected.axis, length: value })" /></label>
          </div>

        </div>
        <footer class="reel-side-total">
          <div><span>{{ uiText("本侧累计 ") }}<strong data-reading="total">{{ uiText(valid ? (e.reelTotals[side.id] ?? 0).toFixed(1) : '—') }}</strong> m</span><span>{{ uiText("换卷 ") }}<strong>{{ uiText(valid ? e.reelCounts[side.id] ?? 0 : '—') }}</strong>{{ uiText(" 次") }}</span></div>
        </footer>
      </section>
    </div>
    <p v-if="message" class="reel-notice reel-result" role="status">{{ uiText(message) }}</p>
    <details class="reel-secondary">
      <summary>{{ uiText("缓存策略与最近操作 ") }}</summary>
    <div class="row hmi-element">
      <ElCheckbox :model-value="e.resetOnReel" @change="checked => act({ type: 'history-policy', reel: !!checked, plate: e.resetOnPlate })">{{ uiText("换卷清除参与色组偏差显示缓存（保留复位记录）") }}</ElCheckbox>
      <ElCheckbox :model-value="e.resetOnPlate" @change="checked => act({ type: 'history-policy', reel: e.resetOnReel, plate: !!checked })">{{ uiText("换版/配方应用清除偏差显示缓存") }}</ElCheckbox>
    </div>
    <p v-for="(event, i) in s.processState.reelEvents.slice(-8)" :key="i">
      {{ uiText(new Date(event.at).toLocaleTimeString(dateLocale(), { hour12: false })) }} {{ uiText(event.reelId === 'unwinder' ? '放卷' : '收卷') }}
      {{ uiText(event.scope === 'total' ? '本侧累计' : event.axis + '轴') }}：{{ uiText(event.detail) }}
    </p>
    </details>

  </div>
</template>
<style scoped>
.reel-manager { color: var(--ui-text); }
.reel-notice { margin: 0 0 10px; padding: 10px 14px; border-left: 3px solid var(--ui-accent); background: var(--ui-soft); font-size: 16px; line-height: 1.5; }
.reel-sides { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.reel-side { min-width: 0; border: 1px solid var(--ui-border); border-radius: 12px; background: var(--ui-surface); overflow: hidden; }
.reel-side-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 70px; padding: 10px 18px; border-bottom: 1px solid var(--ui-border); }
.reel-side-header h3 { margin: 0; font-size: 22px; }
.axis-selector { display: flex; gap: 6px; }
.axis-selector button { min-height: 48px; padding: 8px 14px; font-size: 18px; }
.axis-selector button[aria-pressed='true'] { background: var(--ui-selected); color: var(--ui-accent); border-color: var(--ui-accent); }
.axis-selector span, .single-axis { font-size: 16px; color: var(--ui-muted); }
.reel-axis-body { padding: 10px 18px; }
.reel-axis-status { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; font-size: 16px; color: var(--ui-muted); }
.reel-axis-status strong { color: var(--ui-text); font-size: 18px; margin-right: auto; }
.reel-metrics { display: grid; grid-template-columns: 1.2fr 1.2fr 1fr; gap: 12px; padding: 8px 0; }
.reel-metrics > div { display: flex; flex-direction: column; min-width: 0; gap: 6px; }
.reel-metrics span { color: var(--ui-muted); font-size: 16px; }
.reel-metrics small { font-size: 14px; }
.reel-metrics strong { font-size: 30px; line-height: 1.2; font-variant-numeric: tabular-nums; }
.reel-metrics .estimate { font-size: 24px; line-height: 1.5; }
.reel-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding-bottom: 10px; }
.reel-fields label { display: flex; flex-direction: column; align-items: stretch; gap: 6px; margin: 0; font-size: 16px; color: var(--ui-muted); }
.reel-fields :deep(.touch-number-field) { min-width: 0; width: 100%; min-height: 48px; }
.reel-side-total { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 18px; background: var(--ui-soft); border-top: 1px solid var(--ui-border); }
.reel-side-total > div { display: flex; flex-direction: column; gap: 4px; color: var(--ui-muted); font-size: 16px; }
.reel-side-total strong { color: var(--ui-text); font-variant-numeric: tabular-nums; }
.reel-result { margin: 8px 0 0; }
.reel-secondary { margin-top: 10px; border-top: 1px solid var(--ui-border); }
.reel-secondary summary { min-height: 48px; padding: 12px 4px; color: var(--ui-text); cursor: pointer; font-size: 16px; }
.reel-secondary .row { display: flex; flex-wrap: wrap; gap: 12px; padding: 8px 0; }
.reel-secondary p { margin: 8px 0; font-size: 16px; color: var(--ui-muted); }
@media (max-width: 1000px) { .reel-sides { grid-template-columns: 1fr; } }

</style>
