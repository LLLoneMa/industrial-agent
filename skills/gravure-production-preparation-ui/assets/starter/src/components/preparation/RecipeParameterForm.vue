<script setup lang="ts">
import { uiText } from '../../i18n/index';

import type { Recipe } from '../../domain/process';
import { preparationMetadata, tensionFields } from '../../domain/preparation';
import PreparationTools from '../PreparationTools.vue';
import RecipeProcessFields from '../RecipeProcessFields.vue';
import { ElCheckbox, ElInput } from 'element-plus';
import HmiNumberInput from '../ui/HmiNumberInput.vue';
import { usePersonalDraft } from '../../composables/usePersonalDraft';
import { computed } from 'vue';
defineProps<{ step: number; focusUnit?: string; disabled: boolean; units: { id: string }[] }>();
const draft = defineModel<Recipe>({ required: true });
const rawByRecipe = usePersonalDraft<Record<string, Record<string, string>>>(
  'recipe-raw',
  () => ({})
);
const raw = computed(
  () => rawByRecipe.value[draft.value.id] ?? (rawByRecipe.value[draft.value.id] = {})
);
function markMaterialChanged() {
  preparationMetadata(draft.value).pendingMaterial = tensionFields.map(([id]) => id);
}
</script>
<template>
  <fieldset class="recipe-edit-fields hmi-element" :disabled="disabled">
    <div v-show="step === 1">
      <div class="process-fields">
        <label>{{ uiText('名称') }}<ElInput v-model="draft.name" inputmode="none" data-inputmode="zh" data-hmi-keyboard /></label
        ><label>{{ uiText('编号') }}<ElInput v-model="draft.code" inputmode="none" data-inputmode="en" data-hmi-keyboard /></label
        ><label
          >{{ uiText('基础材料') }}<ElInput
            v-model="draft.material"
            @input="markMaterialChanged"
            inputmode="none" data-inputmode="zh" data-hmi-keyboard
            list="process-materials" /><datalist id="process-materials">
            <option value="PET 12μm" />
            <option value="BOPP 20μm" />
            <option value="纸张 80g" /></datalist></label
        ><label
          >{{ uiText('膜厚 μm') }}<HmiNumberInput
            v-model="draft.thickness"
            :raw-value="raw.thickness"
            @raw-input="raw.thickness = $event"
            @update:model-value="markMaterialChanged"
            :min="1" /></label
        ><label
          >{{ uiText('幅宽 mm') }}<HmiNumberInput
            v-model="draft.width"
            :raw-value="raw.width"
            @raw-input="raw.width = $event"
            @update:model-value="markMaterialChanged"
            :min="1" /></label
        ><label>{{ uiText('版周 mm') }}<HmiNumberInput v-model="draft.circumference" :raw-value="raw.circumference"
            @raw-input="raw.circumference = $event"
            :min="1" /></label
        ><label>{{ uiText('目标速度 m/min') }}<HmiNumberInput v-model="draft.speed" :raw-value="raw.speed"
            @raw-input="raw.speed = $event"
            :min="1" /></label
        ><label>{{ uiText('备注') }}<ElInput v-model="draft.notes" inputmode="none" data-inputmode="zh" data-hmi-keyboard /></label>
      </div>
      <div class="process-tool-actions">
        <button
          class="button"
          v-for="speed in draft.process?.presets ?? []"
          :key="speed"
          @click="draft.speed = speed"
        >{{ uiText(' 预设 ') }}{{ uiText(speed) }} m/min</button
        ><button
          class="button"
          @click="
            draft.speed = Math.max(1, (draft.speed ?? 120) - (draft.process?.speedStep ?? 10))
          "
        >{{ uiText(' 降低目标一步') }}</button
        ><button
          class="button"
          @click="
            draft.speed = Math.min(
              draft.process?.maxSpeed ?? 300,
              (draft.speed ?? 120) + (draft.process?.speedStep ?? 10)
            )
          "
        >{{ uiText(' 提高目标一步 ') }}</button>
      </div>
      <PreparationTools v-model="draft" kind="material" />
    </div>
    <div v-if="step === 2" class="participating-units">
      <p>{{ uiText('参与色组（不改变设备数量）') }}</p>
      <ElCheckbox v-for="u in units" :key="u.id" :model-value="draft.units.includes(u.id)" class="unit-check" @change="
          (checked) =>
            (draft.units = checked
              ? [...draft.units, u.id]
              : draft.units.filter((id) => id !== u.id))
        "
        >{{ uiText(u.id) }}</ElCheckbox>
    </div>
    <RecipeProcessFields
      :focus-unit="focusUnit"
      v-if="step === 1 || step === 2"
      v-model="draft"
      :section="step === 1 ? 'global' : 'units'"
    />
    <details v-if="step === 2" class="batch-disclosure">
      <summary>{{ uiText('批量修改多个色组 ') }}<span>{{ uiText('可选 · 将相同参数写入多个参与色组') }}</span></summary>
      <PreparationTools v-model="draft" kind="batch" />
    </details>
  </fieldset>
</template>
<style scoped src="../../processWorkbench.css"></style>

<style scoped>
.batch-disclosure {
  margin-top: 20px;
  border-top: 1px solid var(--ui-border);
}
.batch-disclosure > summary {
  padding: 16px 0;
  min-height: 48px;
  cursor: pointer;
  font-weight: 600;
}
.batch-disclosure > summary span {
  margin-left: 12px;
  color: var(--ui-muted);
  font-size: 13px;
  font-weight: 400;
}
.batch-disclosure > summary:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
</style>
