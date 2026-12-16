<script setup lang="ts">
import ElSelect from './ui/HmiSelect.vue';
import { ElOption } from 'element-plus';
import { uiText, dateLocale } from '../i18n/index';

import PageReturnButton from './PageReturnButton.vue';
import HelpPopover from "./HelpPopover.vue";
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWorkbench } from '../stores/workbench';
import { configuredUnits } from '../domain/unitPresentation';
import { recipeProcess } from '../domain/processEngineering';
import { automaticLabel, deviationText } from '../domain/registrationView';
import RegistrationHistoryChart from './RegistrationHistoryChart.vue';
import RegistrationCorrectionPanel from './RegistrationCorrectionPanel.vue';
import RegistrationCorrectionReadback from './RegistrationCorrectionReadback.vue';
import RegistrationDeviationCross from './RegistrationDeviationCross.vue';
import DeviationStatisticsPanel from './statistics/DeviationStatisticsPanel.vue';
import { closeCurrentPage } from '../navigation';
import { childMenus } from '../domain/menuCatalog';
import { visibleMenuItems } from '../domain/menuConfiguration';
import { featureEnabled } from '../domain/features';

const store = useWorkbench(), route = useRoute(), router = useRouter();
const menuTabs = computed(() => visibleMenuItems(store.activeConfig, 'registration', childMenus.registration.filter(item => !item.feature || featureEnabled(store.activeConfig, item.feature)), item => item.id));
const statisticsAvailable = computed(() => featureEnabled(store.activeConfig, 'statistics'));
const statisticsMode = computed(() => statisticsAvailable.value && route.query.tab === 'statistics');
watch([statisticsAvailable, () => route.query.tab], ([available, tab]) => {
  if (!available && tab === 'statistics') router.replace({ query: { ...route.query, tab: 'current' } });
}, { immediate: true });
const historyMode = computed(() => route.query.tab === 'history');
const seconds = computed(() => [30, 60, 300].includes(Number(route.query.seconds)) ? Number(route.query.seconds) : 60);
const extent = computed(() => [0.2, 0.5, 1].includes(Number(route.query.scale)) ? Number(route.query.scale) : 0.2);
const process = computed(() => store.processState.appliedRecipe ? recipeProcess(store.processState.appliedRecipe) : undefined);
const units = computed(() => configuredUnits(store.activeConfig.structure, store.snapshot).map(feedback => {
  const unit = { ...feedback, participating: store.processState.appliedRecipe?.units.includes(feedback.id) ?? false, reference: process.value?.reference === feedback.id };
  const eligible = unit.hasFeedback && unit.participating === true && !unit.reference && store.snapshot.quality === 'valid';
  const vertical = eligible && Number.isFinite(unit.deviation) ? unit.deviation : null;
  const horizontal = eligible && Number.isFinite(unit.horizontalDeviation) ? unit.horizontalDeviation! : null;
  const tolerance = store.processState.engineering.qualityOverrides[unit.id]?.tolerance ?? process.value?.units[unit.id]?.tolerance ?? 0.05;
  const alarm = (vertical !== null && Math.abs(vertical) > tolerance) || (horizontal !== null && Math.abs(horizontal) > tolerance);
  const lock = store.processState.locks.find(lock => lock.unitId === unit.id);
  const state = !unit.hasFeedback ? '暂无反馈' : store.snapshot.quality !== 'valid' ? '数据无效或过期' : !unit.participating ? '未参与' : unit.reference ? '基准组' : vertical === null || horizontal === null ? '偏差无效' : alarm ? '偏差超限' : '公差内';
  const plotExtent = 0.2;
  return { ...unit, vertical, horizontal, tolerance, alarm, state, plotExtent,
    overflow: (vertical !== null && Math.abs(vertical) > plotExtent) || (horizontal !== null && Math.abs(horizontal) > plotExtent),
    lockText: !unit.hasFeedback || store.snapshot.quality !== 'valid' ? '锁标待核对' : lock?.status === 'locked' ? '已锁标' : '未锁标',
    mode: !unit.hasFeedback || store.snapshot.quality !== 'valid' ? '控制状态待核对' : automaticLabel(store.processState.automatic[unit.id]),
  };
}));
// History keeps a pinned detail object; current deviation starts with every unit at equal size.
// Each tab keeps its own selection: `object` is the expanded current-deviation unit, `trend` the history detail.
// Neither tab selects a unit by default.
const selected = computed(() => typeof route.query.trend === 'string' ? units.value.find(unit => unit.id === route.query.trend) : undefined);
const missingTrend = computed(() => historyMode.value && typeof route.query.trend === 'string' && !selected.value);
const expanded = computed(() => historyMode.value || !route.query.object ? undefined : units.value.find(unit => unit.id === route.query.object));
const missingObject = computed(() => !historyMode.value && !!route.query.object && !expanded.value);
const columns = computed(() => units.value.length > 10 ? 5 : units.value.length <= 6 ? 3 : 4);
// Balanced rows keep machine order; only the expanded unit's row changes proportions.
const perRow = computed(() => units.value.length <= 4 ? units.value.length : Math.ceil(units.value.length / Math.ceil(units.value.length / 7)));
const rows = computed(() => Array.from({ length: Math.ceil(units.value.length / perRow.value) }, (_, index) => units.value.slice(index * perRow.value, (index + 1) * perRow.value)));
const expandedRow = computed(() => rows.value.findIndex(row => row.some(unit => unit.id === expanded.value?.id)));
function rowColumns(row: typeof units.value) {
  const index = row.findIndex(unit => unit.id === expanded.value?.id);
  return Array.from({ length: perRow.value }, (_, column) => index < 0 ? 'minmax(0, 1fr)' : column === index ? 'minmax(920px, 4fr)' : 'minmax(0, 1fr)').join(' ');
}
const rowTemplate = computed(() => rows.value.map((_, index) => expandedRow.value < 0 ? 'minmax(0, 1fr)' : index === expandedRow.value ? `minmax(0, ${rows.value.length > 1 ? 3.2 : 1}fr)` : 'minmax(0, 1fr)').join(' '));
const unresolvedUnits = computed(() => new Set(store.processState.corrections.filter(item => ['pending', 'unknown'].includes(item.status)).map(item => item.unitId)));

// Cards move while the layout animates; ignore touches until positions settle.
const settling = shallowRef(false);
let settleTimer: ReturnType<typeof setTimeout> | undefined;
watch(() => expanded.value?.id, () => {
  settling.value = true;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => { settling.value = false; }, 260);
});
onBeforeUnmount(() => clearTimeout(settleTimer));
const summary = computed(() => ({ alarms: units.value.filter(u => u.alarm).length, invalid: units.value.filter(u => u.participating && !u.reference && (u.vertical === null || u.horizontal === null)).length }));
const samples = computed(() => store.processState.engineering.history);
const end = computed(() => Math.max(store.snapshot.updatedAt, samples.value.at(-1)?.at ?? 0));
const start = computed(() => end.value - seconds.value * 1000);
const timeLabel = (time: number) => new Date(time).toLocaleTimeString(dateLocale(), { hour12: false });
function query(change: Record<string, string>) {
  router.replace({ path: route.path, query: { ...route.query, ...change } });
}
function collapse(key: 'object' | 'trend' = 'object') {
  const { [key]: _removed, ...rest } = route.query;
  router.replace({ path: route.path, query: rest });
}
function openDetection(unitId: string) {
  if (store.preview) return;
  // Return to the same tab and selection; only that tab's own selection key is written.
  const back = { ...route.query, [historyMode.value ? 'trend' : 'object']: unitId };
  router.push({ path: '/lock', query: { object: unitId, returnTo: router.resolve({ path: route.path, query: back }).fullPath } });
}
</script>
<template>
  <section class="registration-monitor card" :aria-label='uiText("套准监测工作台")'>
    <header class="monitor-heading">
      <div class="monitor-title"><h3>{{ uiText(statisticsMode ? '套准监测' : historyMode ? '历史曲线' : '当前偏差') }} <small>{{ uiText(units.length) }}{{ uiText(" 色") }}</small></h3>
        <span v-if="!statisticsMode && summary.alarms" class="summary-warning" role="status">{{ uiText(summary.alarms) }}{{ uiText(" 组超限") }}</span>
        <span v-if="!statisticsMode && summary.invalid" class="summary-warning" role="status">{{ uiText(summary.invalid) }}{{ uiText(" 组偏差无效") }}</span>
        <span class="speed-summary">{{ uiText("实际 / 目标 ") }}<b>{{ uiText(store.snapshot.quality === 'valid' ? store.snapshot.speed.toFixed(1) : '—') }} / {{ uiText(store.snapshot.quality === 'valid' ? store.snapshot.targetSpeed.toFixed(1) : '—') }}</b> m/min</span>
      </div>
      <div class="monitor-tabs" :aria-label='uiText("监测内容")'>
        <HelpPopover v-if="!statisticsMode" class="monitor-help" :title="uiText(historyMode ? '历史曲线' : '当前偏差')" help-label="读图说明">
            <p>{{ uiText("单位 mm") }}</p>
            <template v-if="historyMode">
              <p>{{ uiText("纵向、横向曲线使用同一时间窗与量程，黄色虚线表示当前公差。缺样断开，超量程样本在边界显示并提示。") }}</p>
              <p>{{ uiText("详情上方是当前反馈，图表是所选时间窗内的历史样本；历史曲线不代表当前反馈有效。") }}</p>
              <p>{{ uiText("点击色组查看大图，点击“收起”取消选择。时间与量程对所有色组一致。") }}</p>
            </template>
            <template v-else>
              <p>{{ uiText("纵向正值向上，横向正值向右；统一量程 ±0.2 mm。虚线圆半径表示单轴公差参考，超限按纵、横向各自判定，以数值和状态为准。") }}</p>
              <p>{{ uiText("点击色组放大并微调，点击其他色组切换；“收起”回到全机等大。基准组、未参与组不计算自身偏差。") }}</p>
            </template>
            <p>{{ uiText("数据来源：Mock · 500 ms 更新；仅本浏览器缓存，非设备历史档案。") }}</p>
        </HelpPopover>
        <button v-for="item in menuTabs" :key="item.id" :aria-pressed="(route.query.tab || 'current') === item.id" @click="query({ tab: item.id })">{{ uiText(item.label) }}</button>
        <PageReturnButton label="关闭套准监测并返回来源" @click="closeCurrentPage(router)" />
      </div>
    </header>
    <DeviationStatisticsPanel v-if="statisticsMode" />
    <template v-else-if="historyMode">
    <div class="monitor-toolbar">
      <span class="history-series-legend" :aria-label='uiText("曲线图例")'><span><i class="legend-vertical" />{{ uiText("纵向") }}</span><span><i class="legend-horizontal" />{{ uiText("横向") }}</span></span>
      <div class="element-field">{{ uiText("时间 ") }}<ElSelect :aria-label="uiText('时间')" :model-value="seconds" @change="query({ seconds: String($event) })" :teleported="false"><ElOption :value="30" :label='uiText("30秒")'  data-hmi-option-value="30" /><ElOption :value="60" :label='uiText("1分钟")'  data-hmi-option-value="60" /><ElOption :value="300" :label='uiText("5分钟")'  data-hmi-option-value="300" /></ElSelect></div>
      <div class="element-field">{{ uiText("统一量程 ") }}<ElSelect :aria-label="uiText('统一量程')" :model-value="extent" @change="query({ scale: String($event) })" :teleported="false"><ElOption :value="0.2" label="±0.2 mm"  data-hmi-option-value="0.2" /><ElOption :value="0.5" label="±0.5 mm"  data-hmi-option-value="0.5" /><ElOption :value="1" label="±1 mm"  data-hmi-option-value="1" /></ElSelect></div>
      <span class="history-window">{{ uiText(timeLabel(start)) }} — {{ uiText(timeLabel(end)) }}</span>
      <span class="history-tolerance-key"><i />{{ uiText("当前公差") }}</span>
    </div>
    <div class="monitor-body">
      <div class="monitor-grid" :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }">
        <button v-for="unit in units" :key="unit.id" class="deviation-card" :class="{ selected: selected?.id === unit.id, alarm: unit.alarm }" :aria-label="uiText(`选择 ${unit.id}，${unit.state}`)" :aria-pressed="selected?.id === unit.id" @click="query({ trend: unit.id })">
          <span class="unit-heading"><b>{{ uiText(unit.id) }}</b><span><i :style="{ background: unit.color }" /><span v-if="unit.colorName !== unit.id">{{ uiText(unit.colorName) }}</span></span><strong>{{ uiText(unit.state) }}</strong></span>
          <p v-if="unit.reference || !unit.participating" class="history-not-applicable">{{ uiText(unit.reference ? '基准组不计算自身偏差' : '未参与本单') }}</p>
          <RegistrationHistoryChart v-else :samples="samples" :unit-id="unit.id" :start="start" :end="end" :extent="extent" :tolerance="unit.tolerance" />
          <span class="unit-footer"><span>{{ uiText("公差 ±") }}{{ uiText(unit.tolerance) }} mm</span><span>{{ uiText(unit.mode) }} · {{ uiText(unit.lockText) }}</span></span>
        </button>
      </div>
      <aside v-if="selected" class="monitor-detail">
        <div class="detail-heading"><h3><i class="unit-swatch" :style="{ background: selected.color }" />{{ uiText(selected.id) }}{{ uiText(" · 偏差趋势") }}</h3>
          <span class="history-detail-actions">
            <button :disabled="store.preview" @click="openDetection(selected.id)">{{ uiText(selected.reference || !selected.participating ? '查看检测信号' : '检测与锁标') }}</button>
            <button :aria-label='uiText("取消选择，收起偏差趋势")' @click="collapse('trend')">{{ uiText("收起") }}</button>
          </span></div>
        <div class="detail-status">
          <span class="state-chip" :class="{ warn: selected.alarm, muted: selected.reference || !selected.participating || selected.vertical === null || selected.horizontal === null }">{{ uiText(selected.state) }}</span>
          <p v-if="selected.signalReason" role="status">{{ uiText(selected.signalReason) }}</p>
          <p>{{ uiText(selected.mode) }}<template v-if="!selected.reference && selected.participating"> · {{ uiText(selected.lockText) }}</template></p>
        </div>
        <div class="history-live-values" :aria-label='uiText("当前偏差反馈")'>
          <span class="live-values-label">{{ uiText("当前反馈 ") }}<small>mm</small></span>
          <div class="detail-values">
            <span class="live-vertical"><small>{{ uiText("纵向") }}</small><b>{{ uiText(deviationText(selected.vertical)) }}</b></span>
            <span class="live-horizontal"><small>{{ uiText("横向") }}</small><b>{{ uiText(deviationText(selected.horizontal)) }}</b></span>
          </div>
        </div>
        <div v-if="unresolvedUnits.size" class="pending-readback"><RegistrationCorrectionReadback :unit-id="selected.id" pending-only /></div>
        <div class="detail-content">
          <div class="history-detail-caption"><strong>{{ uiText("偏差历史") }}</strong><span>{{ uiText("当前公差 ±") }}{{ uiText(selected.tolerance) }} mm</span></div>
          <RegistrationHistoryChart v-if="selected.participating && !selected.reference" detailed :samples="samples" :unit-id="selected.id" :start="start" :end="end" :extent="extent" :tolerance="selected.tolerance" />
          <p v-else class="history-detail-empty">{{ uiText(selected.reference ? '基准组不计算自身偏差' : '未参与本单') }}</p>
        </div>
      </aside>
      <aside v-else class="monitor-detail detail-empty">
        <h3>{{ uiText(missingTrend ? '请重新选择色组' : '偏差趋势') }}</h3>
        <p>{{ uiText(missingTrend ? `原选中色组 ${route.query.trend} 已不在当前配置中。` : '点击左侧色组，查看该组放大的纵横向偏差趋势。') }}</p>
        <RegistrationCorrectionReadback unit-id="" pending-only />
      </aside>
    </div>
    </template>
    <template v-else>
    <p v-if="missingObject" class="monitor-notice" role="status">{{ uiText("原选中色组 ") }}{{ uiText(route.query.object) }}{{ uiText(" 已不在当前配置中，请重新选择。") }}</p>
    <div v-if="unresolvedUnits.size && !expanded" class="pending-strip"><RegistrationCorrectionReadback unit-id="" pending-only /></div>
    <div class="current-grid" :class="{ settling }" :style="{ gridTemplateRows: rowTemplate }">
      <div v-for="(row, index) in rows" :key="index" class="current-row" :style="{ gridTemplateColumns: rowColumns(row) }">
        <article v-for="unit in row" :key="unit.id" class="deviation-card" :class="{ expanded: expanded?.id === unit.id, compact: expandedRow === index && expanded?.id !== unit.id, shrunk: expandedRow >= 0 && expandedRow !== index, alarm: unit.alarm, inactive: !unit.participating, invalid: unit.participating && !unit.reference && (unit.vertical === null || unit.horizontal === null) }">
          <template v-if="expanded?.id === unit.id">
            <div class="expanded-heading" role="group" :aria-label="uiText(`${unit.id} 套准微调`)">
              <i class="unit-swatch" :style="{ background: unit.color }" />
              <h3>{{ uiText(unit.id) }}<span v-if="unit.colorName !== unit.id">{{ uiText(unit.colorName) }}</span></h3>
              <span class="state-chip" :class="{ warn: unit.alarm || (unit.participating && !unit.reference && (unit.vertical === null || unit.horizontal === null)), muted: unit.reference || !unit.participating }">{{ uiText(unit.state) }}</span>
              <span v-if="unresolvedUnits.has(unit.id)" class="pending-badge">{{ uiText("修正待核对") }}</span>
              <span class="heading-actions">
                <button class="primary-action" :disabled="store.preview" @click="openDetection(unit.id)">{{ uiText(unit.reference || !unit.participating ? '查看检测信号' : '检测与锁标') }}</button>
                <button :aria-label='uiText("收起套准微调，回到全机视图")' @click="collapse()">{{ uiText("收起") }}</button>
              </span>
            </div>
            <div class="expanded-body">
              <RegistrationCorrectionPanel :unit-id="unit.id">
                <template #center><RegistrationDeviationCross :style="{ '--deviation-zoom': Math.max(1, Math.min(2, unit.plotExtent / Math.max(unit.tolerance, Math.abs(unit.vertical ?? 0), Math.abs(unit.horizontal ?? 0), 0.001))) }" :unit-id="unit.id" :vertical="unit.vertical" :horizontal="unit.horizontal" :tolerance="unit.tolerance" :extent="unit.plotExtent" :alarm="unit.alarm" :axis-labels="false" /></template>
                <template #summary>
                  <h4 class="readout-caption">{{ uiText("实测偏差") }}</h4>
                  <dl class="readout-values" :class="unit.alarm ? 'is-warn' : unit.vertical === null || unit.horizontal === null ? 'is-muted' : 'is-ok'">
                    <div><dt>{{ uiText("纵向") }}</dt><dd><b>{{ uiText(deviationText(unit.vertical)) }}</b><small>mm</small></dd></div>
                    <div><dt>{{ uiText("横向") }}</dt><dd><b>{{ uiText(deviationText(unit.horizontal)) }}</b><small>mm</small></dd></div>
                  </dl>
                  <dl class="readout-meta">
                    <div><dt>{{ uiText("公差") }}</dt><dd>±{{ uiText(unit.tolerance) }} mm</dd></div>
                    <div v-if="!unit.reference && unit.participating"><dt>{{ uiText("锁标") }}</dt><dd>{{ uiText(unit.lockText) }}</dd></div>
                  </dl>
                  <div v-if="unit.signalReason" class="detection-notice" role="status">
                    <strong>{{ uiText("检测异常") }}</strong><p>{{ uiText(unit.signalReason) }}</p>
                  </div>
                  <p v-if="unit.overflow || unit.tolerance > unit.plotExtent" class="overflow-note">{{ uiText(unit.overflow ? '偏差超量程 · 以数值为准' : '公差超出图示量程') }}</p>
                </template>
              </RegistrationCorrectionPanel>
            </div>
          </template>
          <button v-else class="card-select" :aria-label="uiText(`选择 ${unit.id}，${unit.state}`)" :aria-pressed="false" @click="query({ object: unit.id })">
            <span class="unit-heading"><b>{{ uiText(unit.id) }}</b><span class="unit-color"><i :style="{ background: unit.color }" /><span v-if="unit.colorName !== unit.id">{{ uiText(unit.colorName) }}</span></span><strong>{{ uiText(unit.state) }}</strong></span>
            <span class="unit-reading">
              <span class="deviation-values"><span><small>{{ uiText("纵向") }}</small> <b>{{ uiText(deviationText(unit.vertical)) }}</b></span><span><small>{{ uiText("横向") }}</small> <b>{{ uiText(deviationText(unit.horizontal)) }}</b></span></span>
              <RegistrationDeviationCross :style="{ '--deviation-zoom': Math.max(1, Math.min(2, unit.plotExtent / Math.max(unit.tolerance, Math.abs(unit.vertical ?? 0), Math.abs(unit.horizontal ?? 0), 0.001))) }" :unit-id="unit.id" :vertical="unit.vertical" :horizontal="unit.horizontal" :tolerance="unit.tolerance" :extent="unit.plotExtent" :alarm="unit.alarm" />
            </span>
            <span v-if="unresolvedUnits.has(unit.id)" class="pending-badge">{{ uiText("修正待核对") }}</span>
            <span v-else-if="unit.overflow || unit.tolerance > unit.plotExtent" class="overflow-note">{{ uiText(unit.overflow ? '偏差超量程 · 以数值为准' : '公差超出图示量程') }}</span>
            <span class="unit-footer"><span>{{ uiText("公差 ±") }}{{ uiText(unit.tolerance) }} mm</span><span>{{ uiText(unit.mode) }} · {{ uiText(unit.lockText) }}</span></span>
          </button>
        </article>
      </div>
    </div>
    </template>
    <footer v-if="store.preview" class="monitor-note">{{ uiText(statisticsMode ? '配置预览 · 统计读取运行配置，草稿不改变采样' : '配置预览 · 不执行设备操作') }}</footer>
  </section>
</template>
<style scoped>
.registration-monitor { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; gap: 12px; padding: 20px; overflow: hidden; }
.monitor-heading { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
h3, p { margin: 0; } h3 { font-size: 22px; } p { color: var(--ui-muted); line-height: 1.5; }
.monitor-title { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
.monitor-title h3 small { font-size: 16px; font-weight: 400; color: var(--ui-muted); margin-left: 10px; }
.speed-summary { font-size: 16px; color: var(--ui-muted); }
.speed-summary b { color: var(--ui-text); font-weight: 500; font-variant-numeric: tabular-nums; }
.summary-warning { color: var(--ui-warning); background: var(--ui-warning-bg); border: 1px solid var(--ui-warning-border); padding: 5px 10px; border-radius: 6px; font-size: 16px; }
button, select { color: var(--ui-text); background: var(--ui-soft); border: 1px solid var(--ui-border); border-radius: 10px; font: inherit; }
button { cursor: pointer; } button:disabled { opacity: .5; cursor: not-allowed; }
button:focus-visible, select:focus-visible { outline: 3px solid var(--ui-accent); outline-offset: 2px; }
.monitor-tabs { display: flex; gap: 8px; }.monitor-tabs button { min-height: 48px; padding: 10px 24px; font-size: 18px; }
.monitor-tabs button[aria-pressed=true] { background: var(--ui-primary); border-color: var(--ui-primary); color: var(--ui-on-primary); }
.monitor-toolbar { display: flex; align-items: center; gap: 16px; min-height: 48px; } select { padding: 8px; min-height: 44px; }
.monitor-toolbar span, .monitor-legend, .monitor-note { color: var(--ui-muted); font-size: 16px; }
.monitor-toolbar :is(label, .element-field) { display: flex; align-items: center; gap: 8px; font-size: 16px; }
.monitor-toolbar select { width: auto; min-width: 112px; font-size: 16px; }
.history-window { margin-left: auto; font-variant-numeric: tabular-nums; }
.history-tolerance-key { display: flex; align-items: center; gap: 8px; }
.history-tolerance-key i { width: 26px; border-top: 2px dashed var(--ui-warning); }
.history-series-legend, .history-series-legend > span { display: inline-flex; align-items: center; gap: 8px; }
.history-series-legend { gap: 16px; flex-shrink: 0; }
.history-series-legend i { width: 24px; border-top: 3px solid var(--ui-chart-vertical); }
.history-series-legend .legend-horizontal { border-color: var(--ui-chart-horizontal); }
.registration-monitor .monitor-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0,1fr) 520px; gap: 16px; }
.monitor-grid { display: grid; gap: 10px; grid-auto-rows: minmax(0,1fr); min-height: 0; }
.deviation-card { position: relative; padding: 12px; text-align: left; display: flex; flex-direction: column; gap: 6px; min-width: 0; min-height: 0; background: var(--ui-surface); border: 1px solid var(--ui-border); border-radius: 10px; }
.deviation-card.selected { border: 2px solid var(--ui-accent); padding: 11px; background: var(--ui-selected); }
.deviation-card.alarm { box-shadow: inset 0 4px var(--ui-warning); }
.unit-heading { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }.unit-heading b { font-size: 20px; }.unit-heading span { display: flex; align-items: center; gap: 4px; font-size: 13px; }.unit-heading i { width: 9px; height: 9px; border-radius: 50%; }.unit-heading strong { margin-left: auto; font-size: 13px; }.alarm .unit-heading strong { color: var(--ui-warning); }
.unit-reading { display: flex; align-items: center; flex: 1; min-height: 0; gap: 8px; }
.deviation-values { display: flex; flex-direction: column; flex: 1; justify-content: space-between; gap: 6px; }.deviation-values span { display: flex; align-items: baseline; justify-content: space-between; gap: 4px; color: var(--ui-muted); font-size: 13px; }.deviation-values b { font-size: 24px; font-variant-numeric: tabular-nums; color: var(--ui-text); }
.unit-reading .deviation-cross { width: 42%; height: 100%; min-height: 30px; max-height: 140px; }
.unit-footer { margin-top: auto; flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; font-size: 12px; color: var(--ui-muted); }
.monitor-detail { overflow: hidden; min-height: 0; padding: 20px; background: var(--ui-surface); border: 1px solid var(--ui-border); border-radius: 12px; display: flex; flex-direction: column; gap: 12px; }
.monitor-detail > :not(.detail-content) { flex-shrink: 0; }
.detail-status { display: flex; align-items: center; gap: 12px; }
.detail-status p { font-size: 16px; min-width: 0; }
.detail-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.detail-heading h3 { display: flex; align-items: center; gap: 10px; white-space: nowrap; font-size: 20px; }
.detail-heading button { flex-shrink: 0; min-height: 48px; padding: 8px 12px; font-size: 16px; background: var(--ui-soft); }
.history-detail-actions { display: flex; flex-direction: row; gap: 8px; flex-shrink: 0; }
.history-detail-actions button:first-child:not(:disabled) { color: var(--ui-accent); border-color: var(--ui-accent); background: var(--ui-selected); }
.detail-empty { justify-content: center; text-align: center; }
.detail-empty p { font-size: 16px; }
.pending-readback { min-height: 0; max-height: 150px; overflow-y: auto; }
.pending-readback :deep(.unfinished-list) { max-height: 100px; }
.pending-readback:empty { display: none; }
.detail-content { display: flex; flex-direction: column; gap: 12px; flex: 1; min-height: 0; border-top: 1px solid var(--ui-border); padding-top: 12px; }
.history-detail-caption { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-shrink: 0; font-size: 16px; }
.history-detail-caption span { color: var(--ui-muted); }
.history-live-values { display: flex; flex-direction: column; gap: 8px; }
.live-values-label { color: var(--ui-muted); font-size: 16px; }
.live-values-label small { margin-left: 4px; font-size: 16px; }
.detail-values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.detail-values > span { display: flex; flex-direction: column; gap: 4px; padding: 10px 14px; background: var(--ui-soft); border-radius: 8px; border-left: 3px solid var(--ui-chart-vertical); }
.detail-values .live-horizontal { border-left-color: var(--ui-chart-horizontal); }
.detail-values small { font-size: 16px; color: var(--ui-muted); }
.detail-values b { font-size: 32px; line-height: 1.2; font-variant-numeric: tabular-nums; }
.history-not-applicable, .history-detail-empty { margin: auto; font-size: 16px; text-align: center; }
.deviation-card :deep(.deviation-history), .detail-content :deep(.deviation-history) { flex: 1; min-height: 0; }
.monitor-grid .deviation-card :deep(svg) { min-height: 40px; }
.monitor-grid .unit-footer { flex-direction: column; gap: 2px; border-top: 1px solid var(--ui-border); padding-top: 8px; }
.monitor-note { flex-shrink: 0; }
/* Current deviation: in-place expansion keeps every unit visible in machine order. */
.monitor-notice { flex-shrink: 0; padding: 8px 12px; border-radius: 8px; background: var(--ui-soft); color: var(--ui-warning); font-size: 16px; }
.pending-strip { flex-shrink: 0; max-height: 150px; overflow-y: auto; }
.pending-strip :deep(.correction-readback) { margin: 0; }
.current-grid { flex: 1; min-height: 0; display: grid; gap: 10px; transition: grid-template-rows .22s ease; }
.current-row { display: grid; gap: 10px; min-height: 0; transition: grid-template-columns .22s ease; }
.current-grid.settling { pointer-events: none; }
.current-grid .deviation-card { padding: 0; overflow: hidden; }
.card-select { flex: 1; min-height: 0; width: 100%; display: flex; flex-direction: column; gap: 6px; padding: 12px; text-align: left; border: 0; border-radius: 10px; background: transparent; }
.card-select:hover { background: var(--ui-soft); }
.card-select :deep(.tolerance-ring),
.card-select :deep(.deviation-point),
.card-select :deep(.point-guide) {
  transform-origin: 90px 90px;
  transform: scale(var(--deviation-zoom, 1));
}
.card-select :deep(.tolerance-ring) { stroke-width: 1; stroke-dasharray: 2 2.5; }
.card-select :deep(.deviation-point) { stroke-width: 2; }
.card-select .unit-footer { padding-top: 6px; border-top: 1px solid var(--ui-border); }
/* Large, aligned readings above a dedicated plotting area. */
.current-grid .unit-heading { gap: 6px 8px; }
.current-grid .unit-heading strong { font-size: 16px; }
.current-grid .unit-reading { flex-direction: column; align-items: stretch; gap: 4px; }
.current-grid .deviation-values { flex: 0 0 auto; flex-direction: row; gap: 10px; }
.current-grid .deviation-values > span { flex: 1; min-width: 0; flex-direction: column; align-items: flex-start; gap: 0; }
.current-grid .deviation-values small { white-space: nowrap; font-size: 16px; color: var(--ui-muted); }
.current-grid .deviation-values b { font-size: 28px; white-space: nowrap; line-height: 1.3; letter-spacing: -.5px; }
.current-grid .unit-reading .deviation-cross { width: 100%; flex: 1; height: 0; min-height: 80px; max-height: 180px; }
.current-grid .unit-footer { flex-direction: column; gap: 2px; font-size: 16px; }
.current-grid .compact .unit-heading strong { margin-left: 0; width: 100%; }
.current-grid .compact .unit-color > span { display: none; }
.current-grid .compact .card-select { padding: 10px 8px; }
.current-grid .compact .deviation-values { flex-direction: column; gap: 10px; }
.current-grid .compact .deviation-values b { font-size: 24px; }
.current-grid .compact .unit-footer { font-size: 16px; overflow-wrap: anywhere; }
.current-grid .compact .unit-footer > span:first-child { display: none; }
.current-grid .shrunk .card-select { padding: 8px 12px; gap: 2px; }
.current-grid .shrunk .unit-reading { flex: 0 0 auto; }
.current-grid .shrunk .deviation-values > span { flex-direction: row; align-items: baseline; gap: 6px; }
.current-grid .shrunk .deviation-values b { font-size: 22px; }
.current-grid .shrunk .unit-reading .deviation-cross, .current-grid .shrunk .unit-footer > span:first-child { display: none; }
@media (prefers-reduced-motion: reduce) { .current-grid, .current-row { transition: none; } }
.pending-badge { align-self: flex-start; padding: 2px 8px; border-radius: 999px; background: var(--ui-soft); border: 1px solid var(--ui-warning); color: var(--ui-warning); font-size: 13px; font-weight: 600; }
.overflow-note { color: var(--ui-warning); font-size: 13px; }
.deviation-card.expanded { border: 2px solid var(--ui-accent); background: var(--ui-surface); padding: 0; gap: 0; box-shadow: 0 6px 18px var(--ui-shadow); }
.expanded-heading { box-shadow: inset 4px 0 var(--ui-accent); display: flex; align-items: center; gap: 12px; flex-shrink: 0; min-width: 0; padding: 10px 14px 10px 16px; border-bottom: 1px solid var(--ui-border); background: var(--ui-soft); }
.unit-swatch { width: 14px; height: 14px; border-radius: 50%; flex-shrink: 0; box-shadow: 0 0 0 3px var(--ui-surface); }
.expanded-heading h3 { display: flex; align-items: baseline; gap: 8px; font-size: 22px; white-space: nowrap; }
.expanded-heading h3 span { font-size: 16px; font-weight: 400; color: var(--ui-muted); }
.state-chip { padding: 3px 12px; border-radius: 999px; background: var(--ui-ok-bg); color: var(--ui-ok); font-size: 16px; font-weight: 600; white-space: nowrap; }
.state-chip.warn { background: var(--ui-warning-bg); color: var(--ui-warning); }
.state-chip.muted { background: var(--ui-soft); color: var(--ui-muted); }
.heading-actions { margin-left: auto; display: flex; gap: 8px; flex-shrink: 0; }
.heading-actions button { min-height: 48px; padding: 8px 16px; font-size: 16px; background: var(--ui-surface); }
.heading-actions .primary-action:not(:disabled) { background: var(--ui-primary); border-color: var(--ui-primary); color: var(--ui-on-primary); font-weight: 600; }
.expanded-body { flex: 1; min-height: 0; padding: 18px; container-type: size; }
/* Two stacked value tiles; the status colour sits on the tile edge, the number stays readable. */
.readout-values, .readout-meta { margin: 0; display: grid; font-size: 16px; }
/* The global `dl` rule lays children in two columns; tiles must stack in one. */
.readout-values { grid-template-columns: minmax(0, 1fr); gap: 8px; }
.readout-values div { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; gap: 6px; padding: 14px 12px; border-radius: 8px; border-left: 3px solid var(--ui-accent); background: var(--ui-soft); }
.readout-values.is-warn div { border-left-color: var(--ui-warning); background: var(--ui-warning-bg); }
.readout-values.is-muted div { border-left-color: var(--ui-border); }
.readout-values dt { color: var(--ui-muted); font-size: 16px; }
.readout-values dd { margin: 0; min-width: 0; text-align: right; white-space: nowrap; }
.readout-values b { font-size: 34px; line-height: 1.2; color: var(--ui-text); font-variant-numeric: tabular-nums; }
.readout-values.is-warn b { color: var(--ui-warning); }
.readout-values small { margin-left: 4px; font-size: 16px; color: var(--ui-muted); }
.readout-meta { grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; padding: 4px 4px 0; }
.readout-meta div { display: contents; }
.readout-meta dt { color: var(--ui-muted); font-size: 16px; white-space: nowrap; }
.readout-meta dd { margin: 0; min-width: 0; font-size: 16px; text-align: right; white-space: normal; overflow-wrap: anywhere; line-height: 1.45; }
.readout-caption { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--ui-muted); }
.detection-notice { padding: 10px 12px; border-left: 3px solid var(--ui-warning); border-radius: 0 6px 6px 0; background: var(--ui-warning-bg); overflow-wrap: anywhere; }
.detection-notice strong { display: block; color: var(--ui-warning); font-size: 16px; line-height: 1.4; margin-bottom: 4px; }
.detection-notice p { color: var(--ui-text); font-size: 16px; line-height: 1.5; }
.current-grid .invalid:not(.expanded) { border-top: 3px solid var(--ui-warning-border); }
.current-grid .invalid .unit-heading strong { color: var(--ui-warning); }
.current-grid .inactive { background: var(--ui-soft); }
.current-grid .inactive .unit-heading strong { color: var(--ui-muted); font-weight: 400; }
.current-grid .inactive .unit-footer { border-top-style: dashed; }
/* Preview and exception banners reduce available height; keep numeric rows compact. */
@container (max-height: 380px) {
  .readout-values div { grid-template-columns: auto minmax(0, 1fr); gap: 6px; padding: 8px; }
  .readout-values dd { text-align: right; }
  .readout-values b { font-size: 28px; }
}
</style>
