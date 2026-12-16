<script setup lang="ts">
import ElSelect from './ui/HmiSelect.vue';
import { uiText, locale } from '../i18n/index';

import { computed, watch } from 'vue';
import { ElCheckbox, ElColorPicker, ElConfigProvider, ElInput, ElOption } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import en from 'element-plus/es/locale/lang/en';
import HmiNumberInput from './ui/HmiNumberInput.vue';
import { protectField, type BatchKey } from '../domain/preparation';
const props = defineProps<{ section?: 'global' | 'units' | 'all'; focusUnit?: string }>();
import UnitQualityFields from './UnitQualityFields.vue';
import type { Recipe } from '../domain/process';
import { recipeProcess } from '../domain/processEngineering';
const model = defineModel<Recipe>({ required: true });
watch(
  () => [model.value.id, model.value.units.join(',')],
  () => {
    model.value.process = recipeProcess(model.value);
  },
  { immediate: true }
);
const p = computed(() => model.value.process!);
const fields = [
  ['maxSpeed', '最高速度 m/min', 1, 600],
  ['idleSpeed', '空转速度 m/min', 1, 600],
  ['linkedSpeed', '联动速度 m/min', 1, 600],
  ['acceleration', '加速时间 s', 0.1, 120],
  ['deceleration', '减速时间 s', 0.1, 120],
  ['stopTime', '停止时间 s', 0.1, 120],
  ['emergencyTime', '急停时间 s（模拟参数）', 0.1, 120],
  ['speedStep', '速度增减步长', 0.1, 100],
  ['mechanicalZero', '机械零位 °', -360, 360],
  ['webLength', '走料长度 mm', 0, 100000],
  ['autoPhaseMinSpeed', '自动保存最低速度 m/min', 0, 600],
] as const;
function presets(value: string) {
  p.value.presets = value.split(',').map(Number);
}
</script>
<template>
  <section class="engineering-fields">
    <h3>{{ uiText("配方设定（随配方保存、确认并应用后生效）") }}</h3>
    <div v-if="props.section !== 'units'" class="field-grid hmi-element">
      <label>{{ uiText("工作组") }}<ElInput v-model="model.group" :placeholder='uiText("默认工作组")' inputmode="none" data-inputmode="zh" data-hmi-keyboard /></label
      ><label>{{ uiText("首色（自动）") }}<ElInput :model-value="p.reference" readonly /></label>
      <label v-for="[key, title, min, max] in fields" :key="key"
        >{{ uiText(title) }}<HmiNumberInput v-model="p[key]" :label="uiText(title)" :min="min" :max="max"
      /></label>
      <label
        >{{ uiText("速度预设 m/min（逗号分隔）") }}<ElInput
          :model-value="p.presets.join(',')" inputmode="none" data-inputmode="en" data-hmi-keyboard
          @change="presets" /></label
      ><div class="select-field"><span>{{ uiText("走料方式") }}</span><ElSelect v-model="p.webPath" :aria-label="uiText('走料方式')" :teleported="false">
          <ElOption value="direct" :label="uiText('正向走料')"  data-hmi-option-value="direct" />
          <ElOption value="reverse" :label="uiText('反向走料')"  data-hmi-option-value="reverse" />
        </ElSelect></div
      ><ElCheckbox v-model="p.autoPhase">{{ uiText("满足速度及有效数据条件后自动保存相位（5秒间隔）") }}</ElCheckbox
      >
    </div>
    <template v-if="props.section !== 'global'">
    <details v-for="id in model.units" :key="id" :data-recipe-unit="id" :open="props.focusUnit === id">
      <summary>
        {{ uiText(id) }} · {{ uiText(p.units[id].colorName) }} · {{ uiText(id === p.reference ? '套准基准' : '参与印刷') }}
      </summary>
      <UnitQualityFields v-model="p.units[id]" @edited="key => { if (key !== 'tolerance') protectField(model, id, key as BatchKey); }" />
      <div class="field-grid hmi-element">
        <label>{{ uiText("工艺色名称") }}<ElInput v-model="p.units[id].colorName" inputmode="none" data-inputmode="zh" data-hmi-keyboard /></label
        ><div class="color-field"><span>{{ uiText("显示色") }}</span><ElConfigProvider :locale="locale === 'en' ? en : zhCn"><ElColorPicker v-model="p.units[id].color" :aria-label="uiText(id + '显示色')" :teleported="false" /></ElConfigProvider></div>
        <template v-if="id !== p.reference"
          ><div class="select-field"><span>{{ uiText("纵向跟随") }}</span><ElSelect :aria-label="uiText('纵向跟随')" v-model="p.units[id].follow" :teleported="false">
              <ElOption value="first" :label="uiText('跟基准')"  data-hmi-option-value="first" />
              <ElOption value="previous" :label="uiText('跟前色')"  data-hmi-option-value="previous" />
              <ElOption value="custom" :label="uiText('指定色组')"  data-hmi-option-value="custom" />
            </ElSelect></div
          ><div class="select-field"><span>{{ uiText("指定前色") }}</span><ElSelect :aria-label="uiText('指定前色')" v-model="p.units[id].reference" :teleported="false">
              <ElOption v-for="target in model.units.filter((x) => x !== id)" :key="target" :value="target" :label='uiText(target)'  :data-hmi-option-value="String(target)" />
            </ElSelect></div
          ><div class="select-field"><span>{{ uiText("横向参考") }}</span><ElSelect :aria-label="uiText('横向参考')" v-model="p.units[id].horizontalReference" :teleported="false">
              <ElOption v-for="target in model.units.filter((x) => x !== id)" :key="target" :value="target" :label='uiText(target)'  :data-hmi-option-value="String(target)" />
            </ElSelect></div
          ></template
        >
        <div class="select-field"><span>{{ uiText("标形") }}</span><ElSelect :aria-label="uiText('标形')" v-model="p.units[id].markShape" :teleported="false">
            <ElOption value="line" :label="uiText('线形')"  data-hmi-option-value="line" />
            <ElOption value="triangle" :label="uiText('三角形')"  data-hmi-option-value="triangle" />
          </ElSelect></div
        ><label>{{ uiText("色标角度 °") }}<HmiNumberInput v-model="p.units[id].markAngle" :label="uiText('色标角度 °')" /></label
        ><label>{{ uiText("标序") }}<HmiNumberInput v-model="p.units[id].markOrder" :label="uiText('标序')" /></label>
        <ElCheckbox v-model="p.units[id].singleMark">{{ uiText("单标模式（双光眼共同检测）") }}</ElCheckbox
        >
        <div class="select-field"><span>{{ uiText("顺逆标") }}</span><ElSelect :aria-label="uiText('顺逆标')" v-model="p.units[id].markDirection" :teleported="false">
            <ElOption value="forward" :label="uiText('顺标')"  data-hmi-option-value="forward" />
            <ElOption value="reverse" :label="uiText('逆标')"  data-hmi-option-value="reverse" />
          </ElSelect></div
        ><div class="select-field"><span>{{ uiText("正反印刷") }}</span><ElSelect :aria-label="uiText('正反印刷')" v-model="p.units[id].printSide" :teleported="false">
            <ElOption value="front" :label="uiText('正面')"  data-hmi-option-value="front" />
            <ElOption value="back" :label="uiText('反面')"  data-hmi-option-value="back" />
          </ElSelect></div
        ><div class="select-field"><span>{{ uiText("套印") }}</span><ElSelect :aria-label="uiText('套印')" v-model="p.units[id].overprint" :teleported="false">
            <ElOption value="normal" :label="uiText('标准')"  data-hmi-option-value="normal" />
            <ElOption value="overprint" :label="uiText('套印')"  data-hmi-option-value="overprint" />
          </ElSelect></div
        ><div class="select-field"><span>{{ uiText("压力方向") }}</span><ElSelect :aria-label="uiText('压力方向')" v-model="p.units[id].pressure" :teleported="false">
            <ElOption value="positive" :label="uiText('正压')"  data-hmi-option-value="positive" />
            <ElOption value="negative" :label="uiText('逆压')"  data-hmi-option-value="negative" />
          </ElSelect></div
        >
        <label>{{ uiText("版辊身份") }}<ElInput v-model="p.units[id].rollerId" inputmode="none" data-inputmode="en" data-hmi-keyboard /></label
        ><label>{{ uiText("装版键槽角 °") }}<HmiNumberInput v-model="p.units[id].keyAngle" :label="uiText('装版键槽角 °')" /></label
        ><ElCheckbox v-model="p.units[id].mountStop">{{ uiText("装版定点停止") }}</ElCheckbox
        ><ElCheckbox v-model="p.units[id].secondPass">{{ uiText("二次印刷") }}</ElCheckbox>
        <label
          >{{ uiText("细调步幅 mm") }}<HmiNumberInput v-model="p.units[id].fineStep" :label="uiText('细调步幅 mm')" /></label
        ><label
          >{{ uiText("粗调步幅 mm") }}<HmiNumberInput v-model="p.units[id].coarseStep" :label="uiText('粗调步幅 mm')" /></label
        ><label
          >{{ uiText("设定相位差 mm") }}<HmiNumberInput v-model="p.units[id].setDifference" :label="uiText('设定相位差 mm')" /></label
        ><label
          >{{ uiText("试印补偿 mm") }}<HmiNumberInput v-model="p.units[id].compensation" :label="uiText('试印补偿 mm')"
        /></label>
      </div>
    </details>
    </template>
    <p>{{ uiText("保存只修改配方库。提取前会展示与当前配方的差异；停用色组不改变设备编号与安装数量。") }}</p>
  </section>
</template>
<style scoped>
.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
label {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}
.color-field, .select-field { min-width: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
input,
select {
  width: 100%;
  max-width: 100%;
  padding: 10px 12px;
  min-height: 42px;
  background: var(--ui-surface);
  color: var(--ui-text);
  border: 1px solid var(--ui-border);
  border-radius: 5px;
  min-width: 0;
}
input[type='checkbox'] {
  align-self: center;
  flex: 0 0 18px;
  margin: 0;
  padding: 0;
  min-width: 18px;
  min-height: 18px;
  width: 18px;
  height: 18px;
  accent-color: var(--ui-accent);
}
summary {
  cursor: pointer;
  padding: 12px;
  background: var(--ui-soft);
  margin: 10px 0;
}
details {
  border-bottom: 1px solid var(--ui-border);
}
p {
  font-size: 12px;
  color: var(--ui-muted);
}
h3 {
  font-size: 15px;
  margin: 22px 0 16px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-border);
}
summary {
  border-radius: 7px;
  color: var(--ui-text);
  font-size: 13px;
}
label {
  color: var(--ui-muted);
}
label:has(input[type='checkbox']) {
  flex-direction: row;
  align-items: center;
  flex-wrap: nowrap;
  align-self: end;
  min-height: 44px;
  margin: 0;
  gap: 10px;
  cursor: pointer;
}
.field-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
@media (max-width: 1300px) {
  .field-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .field-grid {
    grid-template-columns: 1fr;
  }
}
</style>
