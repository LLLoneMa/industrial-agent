<script setup lang="ts">
import { uiText } from '../../i18n/index';

import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useWorkbench } from '../../stores/workbench';
import { taperTarget, validateCurve } from '../../domain/processEngineering';
import TouchNumberField from './TouchNumberField.vue';
const s = useWorkbench();
const curve = ref({ ...s.processState.engineering.curve });
const baseline = ref(JSON.stringify(curve.value));
const dirty = computed(() => JSON.stringify(curve.value) !== baseline.value);
const pendingFields = ref<Record<string, boolean>>({});
const hasPendingFields = computed(() => Object.values(pendingFields.value).some(Boolean));
const editorRevision = ref(0);
const message = ref('');
const storageKey = `hmi-tension-curve-draft:v1:${s.device.id}:${s.identity.id}`;
try {
  const saved = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(storageKey);
  if (saved) {
    const parsed = JSON.parse(saved);
    for (const key of ['startDiameter', 'endDiameter', 'startTension', 'endTension']) {
      const value = parsed.curve?.[key];
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < (key.includes('Diameter') ? 50 : 1) ||
        value > (key.includes('Diameter') ? 1500 : 500)
      )
        throw new Error('草稿数值无效');
    }
    if (typeof parsed.baseline === 'string') {
      curve.value = parsed.curve;
      baseline.value = parsed.baseline;
      message.value = '已恢复未应用曲线草稿，请核对后再应用。';
    }
  }
} catch {
  message.value = '未能恢复曲线草稿，请重新核对。';
}
function persist() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (dirty.value)
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ curve: curve.value, baseline: baseline.value })
      );
    else sessionStorage.removeItem(storageKey);
  } catch {
    message.value = '浏览器未能保存曲线草稿，离页前请应用或放弃。';
  }
}
watch([curve, baseline], persist, { deep: true });
onBeforeUnmount(persist);
const labels = {
  startDiameter: '起始卷径 mm',
  endDiameter: '结束卷径 mm',
  startTension: '起始张力 N',
  endTension: '结束张力 N',
};
watch(
  () => s.processState.engineering.curve,
  (current) => {
    if (!dirty.value) {
      curve.value = { ...current };
      baseline.value = JSON.stringify(current);
    }
  },
  { deep: true }
);
function reset() {
  editorRevision.value++;
  pendingFields.value = {};
  curve.value = { ...s.processState.engineering.curve };
  baseline.value = JSON.stringify(curve.value);
  message.value = '';
}
function apply() {
  try {
    if (hasPendingFields.value) throw new Error('请先确认或取消输入框中的修改，再应用整条曲线。');
    if (baseline.value !== JSON.stringify(s.processState.engineering.curve))
      throw new Error('已应用曲线已变化，请放弃草稿后重新编辑。');
    validateCurve(curve.value);
    s.processAction({ type: 'curve', curve: { ...curve.value } });
    baseline.value = JSON.stringify(curve.value);
    message.value = '曲线已应用，请核对下方已应用值。';
  } catch (e) {
    message.value = (e as Error).message;
  }
}
const points = computed(() =>
  Array.from(
    { length: 21 },
    (_, i) =>
      `${i * 30},${180 - taperTarget(curve.value, curve.value.startDiameter + ((curve.value.endDiameter - curve.value.startDiameter) * i) / 20) / 3}`
  ).join(' ')
);
</script>
<template>
  <div>
    <p class="curve-guidance"><strong>{{ uiText("编辑草稿") }}</strong><span>{{ uiText("停机应用后生效 · 本会话保留未应用修改") }}</span></p>
    <div class="curve-fields">
      <label v-for="(label, key) in labels" :key="key"
        >{{ uiText(label)
        }}<TouchNumberField
          :key="`${key}:${editorRevision}`"
          :label="label"
          :value="curve[key]"
          :display-precision="2"
          :min="key.includes('Diameter') ? 50 : 1"
          :max="key.includes('Diameter') ? 1500 : 500"
          draft
          :apply="(value) => (curve[key] = value)"
          @pending="pendingFields[key] = $event"
      /></label>
    </div>
    <div class="curve-actions">
      <button
        :disabled="!dirty || hasPendingFields || s.snapshot.running || s.snapshot.quality !== 'valid'"
        @click="apply"
      >{{ uiText(" 停机应用曲线") }}</button
      ><button :disabled="!dirty && !hasPendingFields" @click="reset">{{ uiText("放弃曲线草稿") }}</button
      ><span>{{ uiText(dirty ? '有未应用修改' : '与已应用曲线一致') }}</span>
    </div>
    <p v-if="hasPendingFields" role="status">{{ uiText('请先确认或取消输入框中的修改，再应用整条曲线。') }}</p>
    <svg class="history" viewBox="0 0 600 200" :aria-label='uiText("卷径到张力的线性模拟曲线")'>
      <polyline :points="points" fill="none" stroke="var(--ui-accent)" stroke-width="2" />
    </svg>
    <p>{{ uiText(" 已应用：") }}{{ uiText(s.processState.engineering.curve.startDiameter) }}–{{
        uiText(s.processState.engineering.curve.endDiameter)
      }}
      mm / {{ uiText(Number(s.processState.engineering.curve.startTension.toFixed(2))) }}–{{
        uiText(Number(s.processState.engineering.curve.endTension.toFixed(2)))
      }}
      N
    </p>
    <p role="status">{{ uiText(message) }}</p>
  </div>
</template>
<style scoped>
.curve-guidance { display: flex; flex-wrap: wrap; gap: 16px; padding: 12px 16px; margin: 0 0 16px; border-radius: 8px; background: var(--ui-soft); color: var(--ui-muted); font-size: 16px; line-height: 1.6; }
.curve-guidance strong { color: var(--ui-text); }
.curve-fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.curve-fields label {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
}
.curve-actions {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 16px 0;
}
</style>
