<script setup lang="ts">
import ElSelect from './ui/HmiSelect.vue';
import { uiText } from '../i18n/index';

import { computed, ref, watch } from 'vue';
import { ElCheckbox, ElOption } from 'element-plus';
import HmiNumberInput from './ui/HmiNumberInput.vue';
import type { Recipe } from '../domain/process';
import { qualityDefaults, type UnitQuality } from '../domain/processEngineering';
import {
  tensionFields,
  materialExample,
  preparationMetadata,
  batchFields,
  previewBatch,
  applyBatch,
  type BatchKey,
} from '../domain/preparation';
const model = defineModel<Recipe>({ required: true });
const props = defineProps<{ kind: 'material' | 'batch' }>();
const selectedZones = ref<string[]>([]),
  ids = ref<string[]>([]),
  keys = ref<BatchKey[]>([]);
const values = ref<UnitQuality>(qualityDefaults()),
  overwrite = ref(false),
  preview = ref(false),
  message = ref('');
const rows = computed(() => {
  try {
    return {
      items: previewBatch(
        model.value,
        ids.value,
        Object.fromEntries(keys.value.map((k) => [k, values.value[k]])),
        overwrite.value
      ),
      error: '',
    };
  } catch (e) {
    return { items: [], error: (e as Error).message };
  }
});
watch(
  [ids, keys, values, overwrite, model],
  () => {
    preview.value = false;
  },
  { deep: true }
);
function adopt() {
  model.value.tensions ??= {};
  for (const [id] of tensionFields)
    if (selectedZones.value.includes(id)) {
      model.value.tensions[id] = materialExample.values[id];
      preparationMetadata(model.value).pendingMaterial = preparationMetadata(
        model.value
      ).pendingMaterial.filter((x) => x !== id);
    }
  preparationMetadata(model.value).materialSource = materialExample.id;
  message.value = '已写入准备草稿，尚未保存或应用';
}
function batch() {
  if (!preview.value || !ids.value.length || !keys.value.length) return;
  model.value = applyBatch(
    model.value,
    ids.value,
    Object.fromEntries(keys.value.map((k) => [k, values.value[k]])),
    overwrite.value
  );
  preview.value = false;
  message.value = '批量设置已写入草稿，跳过项保持原值；尚未应用';
}
const displayValue = (value: string | number) =>
  value === 'manual' ? '手动' : value === 'auto' ? '自动' : value;
const label = (key: BatchKey) =>
  key === 'inkMode' ? '递墨模式' : batchFields.find((f) => f[0] === key)?.[1];
</script>
<template>
  <section class="preparation-tools hmi-element">
    <template v-if="props.kind === 'material'">
      <h4>{{ uiText("四区段张力与材料建议") }}</h4>
      <p>
        {{ uiText(materialExample.name) }}{{ uiText(" · 来源：演示数据；不按材料名称推算，不作为真实生产推荐。改变材料、膜厚或幅宽后需逐区段复核。 ") }}</p>
      <div class="tension-list">
        <div class="zone-entry" v-for="[id, name] in tensionFields" :key="id">
          {{ uiText(name) }}{{ uiText("张力 N ") }}<HmiNumberInput
            :label="uiText(name + '张力 N')"
            :min="1"
            :max="500"
            :model-value="model.tensions?.[id]"
            @update:model-value="(model.tensions ??= {})[id] = $event"
          />
          <span
            >{{ uiText(model.tensions?.[id] ?? '未记录，保持设备设定') }}{{ uiText(" → 示例 ") }}{{ uiText(materialExample.values[id]) }} N</span
          >
          <ElCheckbox :model-value="selectedZones.includes(id)" @change="checked => selectedZones = checked ? [...selectedZones, id] : selectedZones.filter(value => value !== id)">{{ uiText("采用此区段示例") }}</ElCheckbox>
          <button
            v-if="model.preparation?.pendingMaterial.includes(id)"
            type="button"
            class="button"
            @click="
              model.preparation.pendingMaterial = model.preparation.pendingMaterial.filter(
                (x) => x !== id
              )
            "
          >{{ uiText(" 确认") }}{{ uiText(name) }}{{ uiText("当前值 ") }}</button>
          <small v-else>{{ uiText("已复核／材料未变更") }}</small>
        </div>
      </div>
      <button type="button" class="button" :disabled="!selectedZones.length" @click="adopt">{{ uiText(" 将所选建议写入草稿 ") }}</button>
    </template>
    <template v-else>
      <h4>{{ uiText("修改哪些色组") }}</h4>
      <p v-if="!model.units.length">{{ uiText("请先选择本单参与色组。") }}</p>
      <div class="choices" role="group" :aria-label='uiText("批量修改目标色组")'>
        <ElCheckbox v-for="id in model.units" :key="id" :model-value="ids.includes(id)" class="target-choice" :aria-label="uiText('批量目标 ' + id)" @change="checked => ids = checked ? [...ids, id] : ids.filter(value => value !== id)">{{ uiText(id) }}</ElCheckbox>
      </div>
      <h4 class="batch-heading">{{ uiText("修改哪些参数") }}</h4>
      <p id="batch-field-help">{{ uiText("勾选表示本次修改该参数；未勾选的参数保持原值。") }}</p>
      <div class="batch-parameters" aria-describedby="batch-field-help">
        <div
          class="batch-row"
          v-for="[key, title, unit, min, max, step] in batchFields"
          :key="key"
          :class="{ selected: keys.includes(key) }"
        >
          <ElCheckbox :model-value="keys.includes(key)" class="batch-field-choice" :aria-label="uiText('修改' + title)" @change="checked => keys = checked ? [...keys, key] : keys.filter(value => value !== key)">
            <span
              >{{ uiText(title) }} <small>{{ uiText(unit) }}</small></span
            >
          </ElCheckbox>
          <HmiNumberInput
            v-model="values[key]"
            :label="uiText('批量' + title)"
            :min="min"
            :max="max"
            :disabled="!keys.includes(key)"
          />
        </div>
        <div class="batch-row" :class="{ selected: keys.includes('inkMode') }">
          <ElCheckbox :model-value="keys.includes('inkMode')" class="batch-field-choice" :aria-label='uiText("修改递墨模式")' @change="checked => keys = checked ? [...keys, 'inkMode'] : keys.filter(value => value !== 'inkMode')">
            <span>{{ uiText("递墨模式") }}</span>
          </ElCheckbox>
          <ElSelect
            :aria-label='uiText("批量递墨模式")'
            v-model="values.inkMode"
            :disabled="!keys.includes('inkMode')"
            :teleported="false"
          >
            <ElOption value="manual" :label="uiText('手动')"  data-hmi-option-value="manual" />
            <ElOption value="auto" :label="uiText('自动')"  data-hmi-option-value="auto" />
          </ElSelect>
        </div>
      </div>
      <ElCheckbox v-model="overwrite" class="overwrite-choice">{{ uiText("同时覆盖所选参数的逐组调整（默认保留）") }}</ElCheckbox>
      <p>{{ uiText("预览并确认后仅写入当前配方草稿，保存与应用需另外操作。") }}</p>
      <button
        type="button"
        class="button"
        :disabled="!ids.length || !keys.length"
        @click="preview = true"
      >{{ uiText(" 预览批量变更 ") }}</button>
      <div v-if="preview" role="status">
        <p v-if="rows.error">{{ uiText(rows.error) }}</p>
        <p v-for="row in rows.items" :key="row.id + row.key">
          {{ uiText(row.id) }} · {{ uiText(label(row.key)) }}：{{ uiText(displayValue(row.before)) }} →
          {{ uiText(displayValue(row.reason ? row.before : row.after)) }} · {{ uiText(row.reason || '将更新') }}
        </p>
        <button
          type="button"
          class="button primary"
          :disabled="!!rows.error || !rows.items.some((r) => !r.reason)"
          @click="batch"
        >{{ uiText(" 确认写入草稿 ") }}</button>
      </div>
    </template>
    <p v-if="message" role="status">{{ uiText(message) }}</p>
  </section>
</template>
<style scoped>
.preparation-tools {
  padding: 16px;
  margin: 16px 0;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
}
.tension-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 12px 0;
}
label {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  font-size: 13px;
}
.tension-list > label,
.zone-entry {
  display: flex;
  gap: 8px;
  font-size: 13px;
  align-items: flex-start;
  flex-direction: column;
}
input:not([type='checkbox']),
select {
  width: 100%;
  min-height: 36px;
  background: var(--ui-surface);
  color: var(--ui-text);
  border: 1px solid var(--ui-border);
  border-radius: 5px;
}
input[type='checkbox'] {
  width: 18px;
  height: 18px;
  min-height: 18px;
  min-width: 18px;
  flex: 0 0 18px;
  margin: 0;
  padding: 0;
  accent-color: var(--ui-accent);
}
p,
small {
  font-size: 12px;
  color: var(--ui-muted);
}
.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
h4 {
  margin: 0 0 8px;
}
.batch-heading {
  margin-top: 20px;
}
.target-choice {
  min-height: 44px;
  padding: 0 12px;
  margin: 0;
  border: 1px solid var(--ui-border);
  border-radius: 6px;
}
.target-choice:has(:checked) {
  border-color: var(--ui-accent);
  background: var(--ui-surface);
}
.batch-parameters {
  max-width: 880px;
  margin: 12px 0 16px;
}
.batch-row {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(160px, 280px);
  align-items: center;
  gap: 24px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-border);
}
.batch-row.selected {
  background: var(--ui-surface);
}
.batch-field-choice {
  min-height: 44px;
  margin: 0;
  flex-wrap: nowrap;
  cursor: pointer;
}
.batch-field-choice small {
  margin-left: 6px;
  font-weight: 400;
}
.batch-row > input,
.batch-row > select {
  margin: 0;
  min-height: 44px;
}
.batch-row > :disabled {
  opacity: 0.55;
}
.overwrite-choice {
  min-height: 44px;
  margin: 0;
}
input:focus-visible,
select:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
</style>
