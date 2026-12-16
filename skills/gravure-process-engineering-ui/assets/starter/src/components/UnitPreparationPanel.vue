<script setup lang="ts">
import { uiText } from '../i18n/index';

import { computed, nextTick, ref, watch } from 'vue';
import { useWorkbench } from '../stores/workbench';
import { recipeProcess, qualityDiffers } from '../domain/processEngineering';
import { ElTable, ElTableColumn } from 'element-plus';
import AppliedUnitDetails from './preparation/AppliedUnitDetails.vue';
const props = defineProps<{ selectedUnit?: string }>();
const emit = defineEmits<{ recipe: [unitId?: string]; select: [unitId: string]; engineering: [unitId: string] }>();
const s = useWorkbench();
const recipe = computed(() => s.processState.appliedRecipe);
const process = computed(() => (recipe.value ? recipeProcess(recipe.value) : undefined));
const installed = computed(() => new Set(s.snapshot.units.map((u) => u.id)));
const participating = computed(() => [...new Set(recipe.value?.units ?? [])]);
const inactive = computed(() => s.snapshot.units.filter((u) => !participating.value.includes(u.id)));
const adjusted = computed(() => participating.value.filter((id) => process.value?.units[id] && qualityDiffers(process.value.units[id], s.processState.engineering.qualityOverrides[id])));
const missing = computed(() => participating.value.filter((id) => !installed.value.has(id)));
const selected = computed(() => props.selectedUnit && participating.value.includes(props.selectedUnit) ? props.selectedUnit : '');
const details = ref<HTMLElement>();
watch(selected, async value => { if (value) { await nextTick(); details.value?.scrollIntoView({ block: 'nearest' }); } }, { immediate: true });
const source = computed(() => s.processState.recipes.find(r => r.id === recipe.value?.id));
</script>
<template>
  <section class="unit-preparation" :aria-label='uiText("生效配方色组检查")'>
    <div class="unit-check-toolbar">
      <div class="unit-check-summary">
        <strong>{{ uiText("参与色组 ") }}<b>{{ uiText(participating.length) }}</b></strong>
        <span>{{ uiText("配方设定 · 只读") }}</span>
      </div>
      <details v-if="recipe" class="unit-check-source">
        <summary>{{ uiText("配方信息") }}</summary>
        <p><strong>{{ recipe.name }}</strong> · v{{ uiText(recipe.version) }}{{ uiText(" · 生效快照。保存并应用配方后更新；运行微调不计入本表。") }}</p>
      </details>
      <button class="button" @click="emit('recipe')">{{ uiText(recipe ? '打开配方库' : '选择配方') }}</button>
    </div>
    <p v-if="!recipe" class="unit-check-empty">{{ uiText("尚未应用配方，请先在“工艺与配方”中选择、确认并应用。") }}</p>
    <template v-else>
      <div v-if="missing.length || adjusted.length" class="unit-check-notices" :class="{ 'is-difference': !missing.length }" role="status">
        <p v-if="missing.length">{{ uiText("设备缺少 ") }}{{ uiText(missing.join('、')) }}{{ uiText("，请核对配方与设备配置。") }}</p>
        <p v-if="adjusted.length">{{ uiText(adjusted.join('、')) }}{{ uiText(" 运行设定与配方不同，展开参数可查看差异。") }}</p>
      </div>
      <ElTable v-if="participating.length" class="unit-check-table hmi-element" :data="participating.map(id => ({ id }))" row-key="id" :aria-label='uiText("参与色组配方设定")'>
        <ElTableColumn :label="uiText('色组')" min-width="155"><template #default="{ row }"><div :data-check-unit="row.id" class="unit-identity"><strong>{{ uiText(row.id) }}</strong><span v-if="row.id === process?.reference" class="unit-reference">{{ uiText('基准') }}</span><span v-if="!installed.has(row.id)" class="unit-warning">{{ uiText('设备缺失') }}</span><span v-if="adjusted.includes(row.id)" class="unit-difference">{{ uiText('运行设定不同') }}</span></div><span v-if="process?.units[row.id]?.colorName && process.units[row.id].colorName !== row.id" class="unit-color">{{ uiText(process.units[row.id].colorName) }}</span></template></ElTableColumn>
        <ElTableColumn :label="uiText('版辊编号')" min-width="165"><template #default="{ row }">{{ uiText(process?.units[row.id]?.rollerId || '未填写') }}</template></ElTableColumn>
        <ElTableColumn :label="uiText('套色公差 mm')" min-width="130"><template #default="{ row }"><span class="unit-value">{{ process?.units[row.id] ? '±' + uiText(process.units[row.id].tolerance) : '—' }}</span></template></ElTableColumn>
        <ElTableColumn :label="uiText('烘箱设定 °C')" min-width="130"><template #default="{ row }"><span class="unit-value">{{ uiText(process?.units[row.id]?.inkTemperature ?? '—') }}</span></template></ElTableColumn>
        <ElTableColumn :label="uiText('刮刀设定 MPa')" min-width="140"><template #default="{ row }"><span class="unit-value">{{ uiText(process?.units[row.id]?.bladePressure ?? '—') }}</span></template></ElTableColumn>
        <ElTableColumn :label="uiText('递墨设定')" min-width="140"><template #default="{ row }"><span v-if="process?.units[row.id]" class="unit-ink">{{ uiText(process.units[row.id].inkMode === 'auto' ? '自动跟随' : '手动') }}<strong>{{ uiText(process.units[row.id].inkMode === 'manual' ? process.units[row.id].inkFrequency : process.units[row.id].inkAutoRatio ?? 100) }}{{ process.units[row.id].inkMode === 'manual' ? ' Hz' : '%' }}</strong></span><span v-else class="unit-warning">{{ uiText('配方参数缺失，请核对配方。') }}</span></template></ElTableColumn>
        <ElTableColumn :label="uiText('配方参数')" min-width="140"><template #default="{ row }"><button class="button" :aria-label="uiText(`查看 ${row.id} 配方参数`)" :aria-expanded="selected === row.id" @click="emit('select', selected === row.id ? '' : row.id)">{{ uiText(selected === row.id ? '收起参数' : '查看参数') }}</button></template></ElTableColumn>
      </ElTable>
      <section v-if="selected" ref="details" class="unit-detail-card" :aria-label="uiText(selected + ' 生效参数')">
        <header><div><h3>{{ selected }} · {{ uiText('生效参数') }}</h3><p>{{ recipe.name }} · v{{ recipe.version }} · {{ uiText('生效快照') }}</p></div><button class="button" @click="emit('select', '')">{{ uiText('收起参数') }}</button></header>
        <p v-if="source && source.version !== recipe.version" class="unit-warning">{{ uiText('配方库已有不同版本，以下仍为当前生效快照。') }}</p>
        <AppliedUnitDetails v-if="process?.units[selected]" :unit-id="selected" :value="process.units[selected]" :override="s.processState.engineering.qualityOverrides[selected]" :reference="selected === process.reference" />
        <p v-else>{{ uiText('配方参数缺失，请核对配方。') }}</p>
        <footer>
          <div><button class="button" :disabled="!source" @click="emit('recipe', selected)">{{ uiText('修改配方参数') }}</button><p>{{ uiText('进入配方库对应色组；保存后另行应用。') }}</p></div>
          <div v-if="installed.has(selected)"><button class="button" @click="emit('engineering', selected)">{{ uiText('运行微调') }}</button><p>{{ uiText('进入对应色组的运行设定，不写回配方。') }}</p></div>
          <p v-else class="unit-warning">{{ uiText('设备缺失，运行微调不适用。') }}</p>
        </footer>
        <p v-if="!source" class="unit-warning">{{ uiText('配方库中已无此配方，生效快照仍可查看。') }}</p>
      </section>
      <p v-if="!participating.length" class="unit-check-empty">{{ uiText("配方没有参与色组，请打开配方库核对。") }}</p>
      <section v-if="inactive.length" class="unit-inactive" :aria-label='uiText("未参与色组")'>
        <div class="unit-inactive-title"><strong>{{ uiText("未参与本单 ") }}<span>{{ uiText(inactive.length) }}</span></strong><span>{{ uiText("保留安装编号") }}</span></div>
        <ul><li v-for="unit in inactive" :key="unit.id">{{ uiText(unit.id) }}</li></ul>
      </section>
    </template>
  </section>
</template>
<style scoped>
.unit-preparation { color: var(--ui-text); }
.unit-detail-card { margin-top: 16px; border: 1px solid var(--ui-border); border-radius: 10px; padding: 16px; background: var(--ui-surface); }
.unit-detail-card header, .unit-detail-card footer { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.unit-detail-card h3 { margin: 0; }
.unit-detail-card p { margin: 6px 0 12px; color: var(--ui-muted); }
.unit-detail-card footer { justify-content: flex-start; flex-wrap: wrap; border-top: 1px solid var(--ui-border); padding-top: 12px; }
.unit-detail-card footer > div { flex: 1; min-width: 240px; }
.unit-check-toolbar, .unit-check-summary, .unit-identity, .unit-inactive-title { display: flex; align-items: center; gap: 12px; }
.unit-check-toolbar { justify-content: space-between; gap: 24px; }
.unit-check-summary { flex: 1; }
.unit-check-summary > strong { font-size: 20px; font-weight: 600; }
.unit-check-summary b { margin-left: 8px; color: var(--ui-accent); font-size: 24px; }
.unit-check-summary > span { border-left: 1px solid var(--ui-border); padding-left: 14px; color: var(--ui-muted); font-size: 16px; }
.unit-check-source { position: relative; margin: 0; color: var(--ui-muted); }
.unit-check-source summary { display: list-item; width: fit-content; padding: 12px 8px 12px 0; min-height: 48px; cursor: pointer; font-size: 16px; }
.unit-check-source summary:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.unit-check-source p { position: absolute; z-index: 5; right: 0; top: 100%; width: 480px; margin: 8px 0 0; padding: 16px; border: 1px solid var(--ui-border); border-radius: 8px; background: var(--ui-surface); box-shadow: var(--ui-shadow); line-height: 1.6; overflow-wrap: anywhere; }
.unit-check-notices { background: var(--ui-warning-bg); color: var(--ui-warning); border-left: 3px solid var(--ui-warning-border); padding: 10px 16px; margin-top: 12px; }
.unit-check-notices.is-difference { background: var(--ui-soft); color: var(--ui-muted); border-color: var(--ui-border); }
.unit-difference { color: var(--ui-accent); font-size: 14px; }
.unit-check-notices p { margin: 0; line-height: 1.6; }
.unit-check-table { margin: 12px 0 0; width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; border: 1px solid var(--ui-border); border-radius: 10px; background: var(--ui-surface); overflow: hidden; }
.unit-col { width: 17%; }
.roller-col { width: 20%; }
.ink-col { width: 15%; }
.action-col { width: 140px; }
.unit-check-table :is(th, td) { padding: 8px 16px; text-align: left; vertical-align: middle; overflow-wrap: anywhere; }
.unit-check-table thead th { background: var(--ui-soft); color: var(--ui-muted); font-weight: 500; height: 54px; }
.unit-check-table tbody tr + tr > * { border-top: 1px solid var(--ui-border); }
.unit-check-table tbody tr:hover { background: var(--ui-soft); }
.unit-check-table tbody th { font-weight: 400; }
.unit-identity strong { font-size: 20px; }
.unit-reference { padding: 3px 8px; border-radius: 5px; color: var(--ui-accent); background: var(--ui-selected); font-size: 16px; white-space: nowrap; }
.unit-color, .unit-warning { display: block; margin-top: 4px; font-size: 16px; }
.unit-color { color: var(--ui-muted); }
.unit-warning, .unit-detail-card p.unit-warning { color: var(--ui-warning); }
.unit-value, .unit-ink strong { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
.unit-ink > span { margin-right: 10px; color: var(--ui-muted); }
.unit-check-table small { color: var(--ui-muted); font-weight: 400; }
.unit-action .button { width: 100%; white-space: nowrap; padding: 10px; }
.unit-inactive { display: flex; align-items: center; flex-wrap: wrap; gap: 14px 24px; padding: 18px 0; }
.unit-inactive-title { gap: 12px; color: var(--ui-muted); font-size: 16px; }
.unit-inactive-title strong { color: var(--ui-text); font-weight: 500; }
.unit-inactive-title strong span { margin-left: 6px; }
.unit-inactive ul { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.unit-inactive li { padding: 7px 12px; border-radius: 6px; background: var(--ui-soft); color: var(--ui-muted); font-size: 16px; }
.unit-check-empty { padding: 28px; background: var(--ui-soft); border-radius: 10px; color: var(--ui-muted); }
</style>
