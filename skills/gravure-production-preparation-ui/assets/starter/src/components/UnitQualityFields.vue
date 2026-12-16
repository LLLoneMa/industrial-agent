<script setup lang="ts">
import ElSelect from './ui/HmiSelect.vue';
import { uiText } from '../i18n/index';

import HelpPopover from "./HelpPopover.vue";
import { computed } from 'vue';
import { ElOption } from 'element-plus';
import HmiNumberInput from './ui/HmiNumberInput.vue';
import { qualityFields, type UnitQuality } from '../domain/processEngineering';
defineProps<{ compact?: boolean }>();
const emit = defineEmits<{ edited: [key: keyof UnitQuality] }>();
const model = defineModel<UnitQuality>({ required: true });
const visibleFields = computed(() => qualityFields.filter(([key]) =>
  key !== (model.value.inkMode === 'auto' ? 'inkFrequency' : 'inkAutoRatio')
));
</script>
<template>
  <div class="quality-fields hmi-element" :class="{ compact }">
    <label v-for="[key, title, unit, min, max, step] in visibleFields" :key="key">
      {{ uiText(title) }}（{{ uiText(unit) }}）
      <HmiNumberInput
        :model-value="key === 'inkAutoRatio' ? (model[key] ?? 100) : model[key]"
        @update:model-value="model[key] = $event; emit('edited', key)"
        :label="uiText(title)"
        :min="min"
        :max="max"
      />
      <small>{{ uiText(min) }}–{{ uiText(max) }} {{ uiText(unit) }} · Mock</small>
    </label>
    <div class="select-field"><span>{{ uiText("递墨模式") }}</span><ElSelect v-model="model.inkMode" :aria-label="uiText('递墨模式')" :teleported="false" @change="emit('edited', 'inkMode')">
        <ElOption value="manual" :label="uiText('手动')"  data-hmi-option-value="manual" />
        <ElOption value="auto" :label="uiText('自动')"  data-hmi-option-value="auto" />
      </ElSelect></div>
    <HelpPopover :title='uiText("模拟参数")' help-label="模拟参数说明"><p>{{ uiText("自动模式按线速度跟随，100%为基准输出，切换模式保留各自设定。烘箱温度为设定值，尚无真实温度读回。") }}</p><p>{{ uiText("新建烘箱示例60°C，输入范围20–120°C，需按材料与油墨调整。自动递墨比例0–200%，100%表示Mock基准：300 m/min对应50 Hz；输出限制0–50 Hz，不是辊面线速度比，真实驱动需标定。") }}</p></HelpPopover>
  </div>
</template>
<style scoped>
.quality-fields.compact { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 16px; }
.quality-fields.compact label { margin: 0; gap: 4px; line-height: 1.4; }
.quality-fields.compact input, .quality-fields.compact select { margin-top: 0; }
.quality-fields .help-popover { grid-column: 1 / -1; }
.quality-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
label, .select-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  min-width: 0;
}
input,
select {
  width: 100%;
  box-sizing: border-box;
  min-height: 42px;
  padding: 8px;
  color: var(--ui-text);
  background: var(--ui-surface);
  border: 1px solid var(--ui-border);
  border-radius: 6px;
}
small,
p {
  color: var(--ui-muted);
  font-size: 12px;
}
p {
  grid-column: 1 / -1;
}
@media (max-width: 600px) {
  .quality-fields {
    grid-template-columns: 1fr;
  }
}
</style>
