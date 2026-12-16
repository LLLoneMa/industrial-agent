<script setup lang="ts">
import { uiText, dateLocale } from '../i18n/index';

import { computed, ref, shallowRef, nextTick, watch } from 'vue';
import { useWorkbench } from '../stores/workbench';
import { recipeProcess } from '../domain/processEngineering';
import { useRoute, useRouter } from 'vue-router';
import { defaultWorkflow } from '../domain/workflow';
import PhaseUnitDetail from './phase/PhaseUnitDetail.vue';
import PreparationPageHelp from './preparation/PreparationPageHelp.vue';
import { ElTable, ElTableColumn } from 'element-plus';
import HmiNumberInput from './ui/HmiNumberInput.vue';
const route = useRoute();
const router = useRouter();
const props = defineProps<{ embedded?: boolean; readOnly?: boolean }>();
const target = ref<HTMLElement>();
const preTarget = ref<HTMLButtonElement>();
const s = useWorkbench();
const message = shallowRef('');
const selected = shallowRef('');
const pageSize = 5;
const p = computed(() =>
  s.processState.appliedRecipe ? recipeProcess(s.processState.appliedRecipe) : undefined
);
const units = computed(() => s.processState.appliedRecipe?.units ?? []);
const selectedUnit = computed(() => p.value?.units[selected.value]);
const pageIndex = computed(() =>
  Math.max(0, Math.floor(units.value.indexOf(selected.value) / pageSize))
);
const pageCount = computed(() => Math.ceil(units.value.length / pageSize));
const visibleUnits = computed(() =>
  units.value.slice(pageIndex.value * pageSize, (pageIndex.value + 1) * pageSize)
);
const visibleRows = computed(() => visibleUnits.value.map(id => ({ id })));
function phaseRowClass({ row }: { row: { id: string } }) { return row.id === selected.value ? 'phase-selected' : ''; }
const workflow = computed(() => s.activeConfig.workflow ?? defaultWorkflow());
const blocked = computed(
  () => props.readOnly || s.preview || !s.canEngineer || s.pending || s.unresolved
);
const phaseText = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) ? value.toFixed(3) : '未知';
const statusLabels: Record<string, string> = {
  idle: '未执行',
  partial: '部分完成',
  missing: '目标缺失',
  running: '执行中',
  pending: '等待反馈',
  completed: '已完成',
  failed: '未完成',
  unknown: '结果待核对',
  cancelled: '已取消',
  interrupted: '已中断',
};
watch(
  [() => route.query.object, units],
  ([id]) => {
    if (!props.embedded && typeof id === 'string' && units.value.includes(id)) selected.value = id;
    else if (!units.value.includes(selected.value))
      selected.value = units.value.find((id) => id !== p.value?.reference) ?? units.value[0] ?? '';
  },
  { immediate: true }
);
watch(
  () => route.query.focus,
  async () => {
    if (props.embedded) return;
    await nextTick();
    (route.query.focus === 'preregister'
      ? (preTarget.value ?? target.value)
      : target.value
    )?.focus();
  },
  { immediate: true }
);
function selectUnit(id: string) {
  selected.value = id;
  if (!props.embedded) void router.replace({ query: { ...route.query, object: id } });
}
function run(fn: () => unknown, showReceipt = true) {
  if (blocked.value) {
    message.value = '当前身份或配置状态不允许操作';
    return;
  }
  try {
    fn();
    message.value = showReceipt ? '请求已提交，请核对实际读回与结果' : '';
  } catch (error) {
    message.value = (error as Error).message;
  }
}
function currentDifference(id: string) {
  const values = s.processState.phaseValues;
  return s.snapshot.quality !== 'valid'
    ? '无效'
    : values[id] === undefined || values[p.value!.reference] === undefined
      ? '未知'
      : phaseText(values[id] - values[p.value!.reference]);
}
function resultFor(id: string) {
  const restore = s.processState.phaseRestore;
  const pre = s.processState.preRegister;
  if (
    restore?.unitId === id &&
    (['pending', 'unknown'].includes(restore.status) || !pre || restore.updatedAt >= pre.updatedAt)
  )
    return statusLabels[restore.status];
  const result =
    s.processState.preRegister?.targetResults?.[id] ?? s.processState.engineering.phaseBatch[id];
  return result ? (statusLabels[result] ?? (result.length > 8 ? '未完成，见详情' : result)) : '—';
}
</script>

<template>
  <section
    ref="target"
    class="engineering-panel phase-workspace"
    tabindex="-1"
    :aria-label='uiText("相位工作区")'
  >
    <template v-if="p && units.length">
      <div class="phase-context">
        <span
          >{{ uiText("基准 ") }}<strong>{{ uiText(p.reference) }}</strong></span
        ><span>{{ uiText("零位 ") }}{{ uiText(p.mechanicalZero) }}°</span> <span>{{ uiText("料长 ") }}{{ uiText(p.webLength) }} mm</span
        ><span>{{ uiText("版周 ") }}{{ uiText(s.processState.appliedRecipe?.circumference ?? 500) }} mm</span>
        <span>{{ uiText(p.webPath === 'direct' ? '正向' : '反向') }}{{ uiText("走料") }}</span>
        <span class="phase-unit-label">{{ uiText("相位数值单位：mm") }}</span>
        <PreparationPageHelp v-if="embedded" section="phase" engineering />
      </div>
      <fieldset :disabled="blocked" class="phase-toolbar">
        <span class="phase-batch-label">{{ uiText("全部 ") }}{{ uiText(units.length) }}{{ uiText(" 个参与组") }}</span>
        <button @click="run(() => s.processAction({ type: 'phase-all', action: 'save' }))">{{ uiText(" 保存全部参与相位（不运动） ") }}</button>
        <button
          v-if="workflow.restoreEnabled"
          @click="run(() => s.processAction({ type: 'phase-all', action: 'restore' }))"
        >{{ uiText(" 恢复全部参与相位 ") }}</button>
        <div class="phase-preregister">
          <button
            v-if="workflow.modes.includes('A')"
            ref="preTarget"
            @click="run(() => s.startProcessPreRegister('A'))"
          >{{ uiText(" 预对版 A ") }}</button>
          <button
            v-if="workflow.modes.includes('B')"
            @click="run(() => s.startProcessPreRegister('B'))"
          >{{ uiText(" 预对版 B ") }}</button>
        </div>
      </fieldset>
      <div class="phase-body">
        <div class="phase-list">
          <ElTable role="table" class="phase-table hmi-element" :data="visibleRows" row-key="id" :row-class-name="phaseRowClass" :aria-label='uiText("参与色组相位（mm）")' @row-click="row => selectUnit(row.id)">
            <ElTableColumn :label="uiText('色组')" min-width="115"><template #default="{ row }"><button class="phase-select" :data-phase-unit="row.id" :aria-label="uiText('选择 ' + row.id)" :aria-pressed="selected === row.id" @click.stop="selectUnit(row.id)">{{ uiText(row.id) }}<span v-if="row.id === p.reference">{{ uiText('基准') }}</span></button></template></ElTableColumn>
            <ElTableColumn :label="uiText('当前相位')" min-width="110"><template #default="{ row }">{{ uiText(s.snapshot.quality === 'valid' ? phaseText(s.processState.phaseValues[row.id]) : '无效') }}</template></ElTableColumn>
            <ElTableColumn :label="uiText('当前差')" min-width="105"><template #default="{ row }">{{ uiText(currentDifference(row.id)) }}</template></ElTableColumn>
            <ElTableColumn :label="uiText('已保存')" min-width="100"><template #default="{ row }">{{ uiText(phaseText(s.processState.phases.find(x => x.unitId === row.id)?.saved)) }}</template></ElTableColumn>
            <ElTableColumn :label="uiText('设定差')" min-width="100"><template #default="{ row }">{{ uiText(phaseText(p.units[row.id].setDifference)) }}</template></ElTableColumn>
            <ElTableColumn :label="uiText('补偿')" min-width="130"><template #default="{ row }">
              <span v-if="row.id === p.reference" class="phase-na">{{ uiText('不适用') }}</span>
              <HmiNumberInput v-else :model-value="s.processState.phases.find(x => x.unitId === row.id)?.compensation ?? p.units[row.id].compensation" :disabled="blocked" :label="uiText(row.id + '相位补偿')" @focus="selectUnit(row.id)" @change="value => run(() => s.setProcessPhaseCompensation(row.id, value))" @click.stop />
            </template></ElTableColumn>
            <ElTableColumn :label="uiText('执行结果')" min-width="125"><template #default="{ row }"><span class="phase-row-result">{{ uiText(resultFor(row.id)) }}</span></template></ElTableColumn>
          </ElTable>
          <nav class="phase-pagination" :aria-label='uiText("相位色组分页")'>
            <section class="phase-list-summary">
              <span
                >{{ uiText("参与色组 ") }}{{ uiText(pageIndex * pageSize + 1) }}–{{
                  uiText(Math.min((pageIndex + 1) * pageSize, units.length))
                }}
                / {{ uiText(units.length) }}</span
              >
              <div class="phase-auto">{{ uiText(" 自动保存：") }}{{ uiText(p.autoPhase ? '启用' : '关闭') }} · ≥{{ uiText(p.autoPhaseMinSpeed) }}{{ uiText(" m/min · 每 5 秒最多一次 · 最近：") }}{{
                  uiText(s.processState.engineering.autoPhaseAt
                    ? new Date(s.processState.engineering.autoPhaseAt).toLocaleTimeString(dateLocale(), { hour12: false })
                    : '未触发')
                }}
              </div>
            </section>
            <div v-if="pageCount > 1">
              <button
                :disabled="pageIndex === 0"
                @click="selectUnit(units[(pageIndex - 1) * pageSize])"
              >{{ uiText(" 上一页") }}</button
              ><span>{{ uiText(pageIndex + 1) }} / {{ uiText(pageCount) }}</span
              ><button
                :disabled="pageIndex === pageCount - 1"
                @click="selectUnit(units[(pageIndex + 1) * pageSize])"
              >{{ uiText(" 下一页 ") }}</button>
            </div>
            <span v-else>{{ uiText("选择色组后在右侧操作") }}</span>
          </nav>
        </div>
        <PhaseUnitDetail
          v-if="selectedUnit"
          :id="selected"
          :unit="selectedUnit"
          :reference="selected === p.reference"
          :blocked="!!blocked"
          :restore-enabled="workflow.restoreEnabled"
          :mounting="s.processState.engineering.mounting[selected]"
          :first-pass="s.processState.engineering.firstPass[selected]"
          :batch-result="s.processState.engineering.phaseBatch[selected]"
          :pre-result="
            s.processState.preRegister?.targetResults?.[selected]
              ? statusLabels[s.processState.preRegister.targetResults[selected]]
              : undefined
          "
          @save="run(() => s.saveProcessPhase(selected))"
          @restore="run(() => s.restoreProcessPhase(selected))"
          @mount="run(() => s.processAction({ type: 'mount', unitId: selected }))"
          @capture="run(() => s.processAction({ type: 'capture-pass', unitId: selected }))"
        />
      </div>
      <footer class="phase-feedback" aria-live="polite">
        <div>
          <strong>{{ uiText("预对版 ") }}{{ uiText(s.processState.preRegister?.progress ?? 0) }}%</strong
          ><span
            >{{
              uiText(statusLabels[s.processState.preRegister?.status ?? 'idle'] ??
              s.processState.preRegister?.status)
            }}{{
              uiText(s.processState.preRegister?.reason ? ' · ' + s.processState.preRegister.reason : '')
            }}</span
          ><button
            v-if="s.processState.preRegister?.status === 'unknown'"
            :disabled="blocked"
            @click="run(() => s.reconcileProcessPreRegister(), false)"
          >{{ uiText(" 核对预对版 ") }}</button>
        </div>
        <div v-if="s.processState.phaseRestore" role="status">
          <strong>{{ uiText(s.processState.phaseRestore.unitId) }}{{ uiText(" 相位恢复") }}</strong
          ><span
            >{{ uiText(statusLabels[s.processState.phaseRestore.status]) }} ·
            {{ uiText(s.processState.phaseRestore.reason) }}</span
          ><button
            v-if="s.processState.phaseRestore.status === 'unknown'"
            :disabled="blocked"
            @click="run(() => s.reconcileProcessPhaseRestore(), false)"
          >{{ uiText(" 核对相位恢复 ") }}</button>
        </div>
        <p
          v-if="
            message &&
            message !== s.processState.preRegister?.reason &&
            message !== s.processState.phaseRestore?.reason
          "
          role="status"
        >
          {{ uiText(message) }}
        </p>
      </footer>
    </template>
    <p v-else>{{ uiText("尚未应用配方，请在“生产准备 → 工艺与配方”选择并应用配方。") }}</p>
  </section>
</template>

<style scoped>
.phase-workspace {
  color: var(--ui-text);
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0;
}
.phase-context {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 24px;
  color: var(--ui-muted);
  font-size: 16px;
}
.phase-unit-label {
  margin-left: auto;
}
.phase-context strong {
  color: var(--ui-text);
}
.phase-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  border: 0;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.phase-batch-label {
  font-size: 16px;
  color: var(--ui-muted);
}
.phase-preregister {
  display: flex;
  gap: 10px;
  margin-left: auto;
}
.phase-workspace button {
  min-height: 48px;
  border: 1px solid var(--ui-border);
  padding: 8px 14px;
  border-radius: 7px;
  color: var(--ui-text);
  background: var(--ui-soft);
  font-size: 18px;
  cursor: pointer;
}
.phase-workspace button:disabled {
  opacity: 0.45;
  cursor: default;
}
.phase-workspace button:hover:not(:disabled) {
  border-color: var(--ui-accent);
  background: var(--ui-hover);
}
.phase-workspace :is(button, input):focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
.phase-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 350px;
  align-items: start;
  gap: 18px;
}
.phase-list {
  min-width: 0;
}
.phase-workspace .phase-table {
  margin: 0;
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
.phase-workspace .phase-table :deep(.el-table__header-wrapper th.el-table__cell) { height: 46px; padding: 0; }
.phase-workspace .phase-table :deep(.el-table__body-wrapper td.el-table__cell) { height: 50px; padding: 0; }
.phase-workspace .phase-table :deep(.el-table__cell .cell) { padding: 0 8px; white-space: nowrap; }
.phase-workspace .phase-table :deep(tr.phase-selected td.el-table__cell) { background: var(--ui-selected); }
.phase-workspace .phase-table th {
  text-align: right;
  color: var(--ui-muted);
  font-weight: 500;
  padding: 10px 12px;
  background: var(--ui-soft);
  border-bottom: 1px solid var(--ui-border);
  white-space: nowrap;
}
.phase-table th span {
  font-size: 14px;
}
.phase-table td {
  text-align: right;
  padding: 3px 12px;
  height: 54px;
  border-bottom: 1px solid var(--ui-border);
}
.phase-table :is(th, td):first-child {
  text-align: left;
  padding-left: 8px;
}
.phase-table :is(th, td):last-child {
  text-align: left;
  width: 120px;
}
.phase-table tr.phase-selected {
  background: var(--ui-selected);
}
.phase-table tbody tr {
  cursor: pointer;
}
.phase-table tbody tr:not(.phase-selected):hover {
  background: var(--ui-hover);
}
.phase-table .phase-select {
  width: 100%;
  min-width: 94px;
  display: flex;
  align-items: center;
  gap: 8px;
  background: transparent;
  border-color: transparent;
  padding: 8px;
  font-weight: 600;
}
.phase-selected .phase-select {
  color: var(--ui-accent);
}
.phase-select span {
  font-size: 14px;
  font-weight: 400;
}
.phase-table :deep(.el-input) {
  width: 100%;
  min-width: 88px;
}
.phase-na {
  color: var(--ui-muted);
}
.phase-row-result {
  overflow-wrap: anywhere;
  font-size: 16px;
}
.phase-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  color: var(--ui-muted);
  font-size: 16px;
  margin-top: 6px;
}
.phase-pagination > div {
  display: flex;
  align-items: center;
  gap: 12px;
}
.phase-auto {
  font-size: 16px;
  line-height: 1.6;
  color: var(--ui-muted);
  padding-top: 0;
}
.phase-feedback {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 20px;
  border-top: 1px solid var(--ui-border);
  padding-top: 12px;
  font-size: 16px;
}
.phase-feedback > div {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 20px;
}
.phase-feedback > div + div {
  margin-top: 0;
}
.phase-feedback strong {
  white-space: nowrap;
}
.phase-feedback span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--ui-muted);
}
.phase-feedback p {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--ui-text);
}
</style>
