<script setup lang="ts">
import { uiText } from '../i18n/index';

import { computed, ref, watch } from 'vue';
import { useWorkbench } from '../stores/workbench';
import {
  recipeProcess,
  qualityDefaults,
  mockInkFrequency,
  selectedSignalFrame,
  type UnitQuality,
} from '../domain/processEngineering';
import UnitQualityFields from './UnitQualityFields.vue';
const props = defineProps<{ initialUnit?: string }>();
const emit = defineEmits<{ close: [] }>();
const s = useWorkbench();
const recipe = computed(() => s.processState.appliedRecipe);
const selected = ref('');
const draft = ref<UnitQuality>(qualityDefaults());
const message = ref('');
const version = ref('');
const baseline = ref('');
const current = computed(() => recipe.value?.units.includes(selected.value) ? value(selected.value) : undefined);
const blocked = computed(() => s.processOperationBlockReason || (!s.canEngineer ? '修改需要机长／工艺权限。' : s.snapshot.quality !== 'valid' ? '设备数据无效，请恢复通信后操作。' : ''));

function identity() {
  return `${recipe.value?.id}:${recipe.value?.version}`;
}
function value(id: string): UnitQuality {
  return s.processState.engineering.qualityOverrides[id] ?? recipeProcess(recipe.value!).units[id];
}
function qualityValue(v: UnitQuality): UnitQuality {
  return {
    tolerance: v.tolerance, inkTemperature: v.inkTemperature, bladePressure: v.bladePressure,
    inkFrequency: v.inkFrequency, inkAutoRatio: v.inkAutoRatio ?? 100, inkMode: v.inkMode,
  };
}
const runtimeConflict = computed(() => !!current.value && baseline.value !== JSON.stringify(qualityValue(current.value)));
function edit(id: string) {
  selected.value = id;
  const v = value(id);
  draft.value = qualityValue(v);
  baseline.value = JSON.stringify(draft.value);
  version.value = identity();
  message.value = '';
}
watch(() => props.initialUnit, id => { if (id && recipe.value?.units.includes(id) && s.snapshot.units.some(u => u.id === id)) edit(id); }, { immediate: true });
function save() {
  try {
    if (version.value !== identity()) throw new Error('配方已切换，请重新选择色组');
    if (runtimeConflict.value) throw new Error('当前运行设定已变化，请重新载入后再编辑。');
    s.processAction({ type: 'unit-quality', unitId: selected.value, value: { ...draft.value } });
    baseline.value = JSON.stringify(qualityValue(value(selected.value)));
    message.value = `${selected.value} 微调已生效；已确认配方保持不变`;
    // Keep the selected object visible so the operator can check the applied values.
  } catch (e) {
    message.value = (e as Error).message;
  }
}
function status(id: string) {
  const u = s.snapshot.units.find((u) => u.id === id);
  const frame = selectedSignalFrame(s.processState, id);
  const lock = s.processState.locks.find((l) => l.unitId === id);
  if (
    s.snapshot.quality !== 'valid' ||
    (frame && (frame.quality !== 'valid' || frame.fault || frame.recovering || frame.jointValid === false)) ||
    (u?.alarm && !u.deviationAlarm)
  )
    return '异常';
  if (lock?.status === 'no-result') return '丢标';
  if (u?.deviationAlarm) return '越界';
  if (u?.reference) return '首色基准';
  return u?.deviation == null ? '待锁标' : '套色偏差在公差内';
}
</script>
<template>
  <section class="quality-panel">
    <div class="quality-context"><span>{{ uiText("仅调整当前运行 · 不写回配方") }}</span><span>{{ uiText(recipe?.units.length ?? 0) }}{{ uiText(" 个参与色组") }}</span></div>
    <p v-if="!recipe">{{ uiText("请先确认并应用配方。") }}</p>
    <div v-else class="quality-workspace">
      <div class="quality-cards" :aria-label='uiText("参与色组选择")' tabindex="0">
        <button v-for="id in recipe.units" :key="id" class="quality-card" :aria-label="uiText('微调 ' + id)" :aria-pressed="selected === id" @click="edit(id)">
          <span class="quality-card-title"><strong>{{ uiText(id) }}</strong><span v-if="recipeProcess(recipe).units[id].colorName !== id">{{ uiText(recipeProcess(recipe).units[id].colorName) }}</span></span>
          <span class="quality-card-status">{{ uiText(status(id)) }}</span>
          <span class="quality-card-values">±{{ uiText(value(id).tolerance) }} mm <span>{{ uiText(value(id).inkTemperature) }} °C</span></span>
        </button>
      </div>
      <form v-if="selected && current" class="quality-editor" @submit.prevent="save">
        <header class="quality-editor-heading"><div><h3>{{ uiText(selected) }}{{ uiText(" · 运行参数微调") }}</h3><span>{{ uiText(status(selected)) }}</span></div><button type="button" class="button" @click="selected = ''; message = ''; emit('close')">{{ uiText("取消") }}</button></header>
        <div class="quality-editor-body">
          <div class="quality-readback" :aria-label='uiText("当前运行设定与模拟输出")'>
            <div><span>{{ uiText("运行公差") }}</span><strong>±{{ uiText(current.tolerance) }} <small>mm</small></strong></div>
            <div><span>{{ uiText("烘箱设定") }}</span><strong>{{ uiText(current.inkTemperature) }} <small>°C</small></strong></div>
            <div><span>{{ uiText("刮刀设定") }}</span><strong>{{ uiText(current.bladePressure) }} <small>MPa</small></strong></div>
            <div><span>{{ uiText(current.inkMode === 'auto' ? '自动递墨输出' : '手动递墨输出') }}</span><strong>{{ uiText(s.snapshot.quality === 'valid' ? mockInkFrequency(current, s.snapshot.speed).toFixed(1) : '—') }} <small>{{ uiText("Hz · 模拟") }}</small></strong></div>
          </div>
          <p class="quality-recipe-reference">{{ uiText("配方设定：公差 ±") }}{{ uiText(recipeProcess(recipe).units[selected].tolerance) }}{{ uiText(" mm · 烘箱 ") }}{{ uiText(recipeProcess(recipe).units[selected].inkTemperature) }} °C</p>
          <fieldset :disabled="!!blocked"><UnitQualityFields v-model="draft" compact /></fieldset>
          <div v-if="runtimeConflict" role="alert" class="quality-conflict"><p>{{ uiText('当前运行设定已变化，请重新载入后再编辑。') }}</p><button type="button" class="button" @click="edit(selected)">{{ uiText('重新载入运行设定') }}</button></div>
        </div>
        <footer class="quality-editor-footer"><div><p v-if="blocked" role="status">{{ uiText(blocked) }}</p><p v-if="message" role="status">{{ uiText(message) }}</p><span v-if="!blocked && !message">{{ uiText("核对 ") }}{{ uiText(selected) }}{{ uiText(" 参数后应用") }}</span></div><button class="button primary" :disabled="!!blocked">{{ uiText("应用微调") }}</button></footer>
      </form>
      <div v-else class="quality-empty"><h3>{{ uiText("选择需要微调的色组") }}</h3><p>{{ uiText("左侧显示参与色组的状态与运行设定。") }}</p><p>{{ uiText("选中后在这里核对参数、编辑并应用。") }}</p></div>
    </div>
  </section>
</template>
<style scoped>
.quality-panel { height: 100%; min-height: 0; display: flex; flex-direction: column; color: var(--ui-text); }
.quality-context { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 12px; color: var(--ui-muted); font-size: 16px; }
.quality-workspace { display: grid; grid-template-columns: 290px minmax(0, 1fr); gap: 18px; flex: 1; min-height: 0; }
.quality-cards { overflow-y: auto; min-height: 0; padding-right: 6px; display: flex; flex-direction: column; gap: 10px; }
.quality-card { display: flex; flex-direction: column; flex: 0 0 auto; gap: 6px; text-align: left; padding: 14px 16px; border: 1px solid var(--ui-border); border-radius: 10px; background: var(--ui-surface); color: var(--ui-text); cursor: pointer; }
.quality-card[aria-pressed='true'] { border-color: var(--ui-accent); background: var(--ui-selected); box-shadow: inset 3px 0 var(--ui-accent); }
.quality-card-title { display: flex; gap: 10px; align-items: center; font-size: 18px; }
.quality-card-title strong { font-size: 22px; }
.quality-card-status { color: var(--ui-muted); font-size: 16px; }
.quality-card-values { display: flex; justify-content: space-between; font-size: 18px; font-variant-numeric: tabular-nums; }
.quality-editor { display: flex; flex-direction: column; min-height: 0; min-width: 0; border: 1px solid var(--ui-border); border-radius: 12px; background: var(--ui-surface); overflow: hidden; }
.quality-editor-heading { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 8px 20px; border-bottom: 1px solid var(--ui-border); }
.quality-editor-heading h3 { margin: 0 0 4px; font-size: 22px; }
.quality-editor-heading span { color: var(--ui-muted); font-size: 16px; }
.quality-editor-body { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 20px; }
.quality-readback { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.quality-readback > div { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; background: var(--ui-soft); border-radius: 8px; }
.quality-readback span, .quality-readback small { color: var(--ui-muted); font-size: 16px; font-weight: 400; }
.quality-readback strong { font-size: 24px; font-variant-numeric: tabular-nums; }
.quality-recipe-reference { margin: 4px 0 8px; font-size: 16px; color: var(--ui-muted); }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
.quality-editor-footer { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 10px 20px; border-top: 1px solid var(--ui-border); background: var(--ui-soft); }
.quality-editor-footer div { min-width: 0; color: var(--ui-muted); font-size: 16px; }
.quality-editor-footer p { margin: 0; line-height: 1.6; }
.quality-editor-footer button { flex-shrink: 0; }
.quality-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1px dashed var(--ui-border); border-radius: 12px; color: var(--ui-muted); }
.quality-empty h3 { font-size: 22px; color: var(--ui-text); }
.quality-empty p { margin: 6px 0; font-size: 18px; }
@media (max-width: 1000px) { .quality-workspace { grid-template-columns: 220px minmax(0, 1fr); } .quality-readback { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
