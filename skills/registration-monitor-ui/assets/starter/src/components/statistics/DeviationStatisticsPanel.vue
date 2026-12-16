<script setup lang="ts">
import ElSelect from '../ui/HmiSelect.vue';
import { ElOption } from 'element-plus';
import { uiText, dateLocale } from '../../i18n/index';

import { computed, shallowRef, watch } from 'vue';
import { ChartColumn, History, ClipboardList, PanelLeftClose, PanelLeftOpen } from 'lucide-vue-next';
import { useRoute, useRouter } from 'vue-router';
import { useWorkbench } from '../../stores/workbench';
import {
  statisticsRules,
  statisticsKey,
  statisticsRuleKey,
  configuredStatisticsRules,
} from '../../domain/deviationStatistics';
import DeviationHistogram from './DeviationHistogram.vue';
import StatisticsActions from './StatisticsActions.vue';
import StatisticsRecords from './StatisticsRecords.vue';
import HmiNotice from '../feedback/HmiNotice.vue';
import HelpPopover from '../HelpPopover.vue';
import StatisticsSamplingDetails from './StatisticsSamplingDetails.vue';
const s = useWorkbench(),
  route = useRoute(),
  router = useRouter();
const scroll = shallowRef<HTMLElement>();
watch(
  () => [route.query.direction, route.query.statisticsUnit, route.query.statisticsView],
  () => {
    if (scroll.value) scroll.value.scrollTop = 0;
  },
  { flush: 'post' }
);
const unit = computed(() =>
  typeof route.query.statisticsUnit === 'string' ? route.query.statisticsUnit : 'all'
);
const collapsed = computed(() => route.query.statisticsNav === 'collapsed');
const views = [{ key: 'current', label: '当前统计', icon: ChartColumn }, { key: 'history', label: '历史统计', icon: History }, { key: 'events', label: '操作记录', icon: ClipboardList }];
const records = computed(() => route.query.statisticsView === 'events');
const history = computed(() => route.query.statisticsView === 'history');
const rules = computed(() =>
  configuredStatisticsRules(
    statisticsRules(s.processState, s.runtimeConfig.structure.units),
    s.deviationStatistics
  )
);
const cards = computed(() =>
  rules.value
    .filter((r) => unit.value === 'all' || r.unitId === unit.value)
    .map((rule) => {
      const saved = s.deviationStatistics.current[statisticsKey(rule)];
      const segment =
        saved && statisticsRuleKey(saved.rule) === statisticsRuleKey(rule) ? saved : undefined;
      return { rule, segment };
    })
    .sort((a, b) => Number(b.rule.applicable) - Number(a.rule.applicable))
);
const units = computed(() => [...new Set(rules.value.map((r) => r.unitId))]);
const groups = computed(() =>
  [...new Set(cards.value.map((c) => c.rule.unitId))].map((unitId) => ({
    unitId,
    axes: cards.value.filter((c) => c.rule.unitId === unitId),
  }))
);
const archived = computed(() =>
  [...s.deviationStatistics.archived]
    .reverse()
    .filter((a) => unit.value === 'all' || a.rule.unitId === unit.value)
);
const maximumCount = computed(() =>
  Math.max(
    1,
    ...(history.value
      ? archived.value
      : cards.value.flatMap((c) => (c.segment ? [c.segment] : []))
    ).flatMap((s) => s.bins)
  )
);
const status = computed(() =>
  s.statisticsError
    ? '统计已暂停'
    : s.snapshot.quality !== 'valid'
      ? '数据失效 · 暂停采样'
      : !s.snapshot.running
        ? '停机 · 暂停采样'
        : '运行采样中'
);
const events = computed(() =>
  [...(s.deviationStatistics.events ?? [])]
    .reverse()
    .filter(
      (e) => unit.value === 'all' || e.targets.some((key) => key.startsWith(unit.value + ':'))
    )
);
const time = (n?: number) =>
  n === undefined ? '—' : new Date(n).toLocaleString(dateLocale(), { hour12: false });
function query(change: Record<string, string>) {
  router.replace({ path: route.path, query: { ...route.query, ...change } });
}
const fraction = (valid: number, within: number) =>
  valid ? `${((within / valid) * 100).toFixed(1)}%` : '—';
</script>
<template>
  <section class="statistics-panel" :class="{ 'nav-collapsed': collapsed }" :aria-label='uiText("偏差统计")'>
    <aside class="statistics-sidebar">
      <div class="statistics-workspace-title">
        <h3 v-if="!collapsed">{{ uiText("偏差统计") }}</h3>
        <button class="nav-collapse" :aria-label="uiText(collapsed ? '展开统计导航' : '收起统计导航')" :title="uiText(collapsed ? '展开统计导航' : '收起统计导航')" :aria-expanded="!collapsed" @click="query({ statisticsNav: collapsed ? 'expanded' : 'collapsed' })">
          <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" :size="20" aria-hidden="true" />
        </button>
      </div>
      <div class="statistics-record-switch" role="group" :aria-label='uiText("统计记录")'>
        <button v-for="view in views" :key="view.key" :aria-label="uiText(view.label)" :title="uiText(collapsed ? view.label : undefined)" :aria-pressed="view.key === (records ? 'events' : history ? 'history' : 'current')" @click="query({ statisticsView: view.key })">
          <component :is="view.icon" :size="20" aria-hidden="true" /><span v-if="!collapsed">{{ uiText(view.label) }}</span>
        </button>
      </div>
    </aside>
    <div class="statistics-filter-row">
      <div
         class="element-field">{{ uiText("色组 ") }}<ElSelect
          :aria-label='uiText("统计色组")'
          :model-value="unit"
          @change="query({ statisticsUnit: $event })"
         :teleported="false">
          <ElOption value="all" :label='uiText("全部色组")'  data-hmi-option-value="all" />
          <ElOption v-for="unitId in units" :key="unitId" :value="unitId" :label="uiText(unitId)"  :data-hmi-option-value="String(unitId)" />
        </ElSelect></div
      >
      <span class="statistics-status">{{ uiText(status) }}</span>
      <div class="statistics-operation-bar" role="region" :aria-label='uiText("当前统计操作")'>
        <span class="statistics-action-label">{{ uiText("当前累计") }}</span>
        <StatisticsActions :rules="cards.map((card) => card.rule)" />
      </div>
      <HelpPopover
        :title='uiText("偏差统计采样说明")'
        help-label="采样说明"
        :context-key="String(route.fullPath)"
      >
        <p>{{ uiText(" 所有色组共用：Mock 每 500 ms 采样，仅累计运行中的有效新帧；停机或数据失效时暂停，不补采遗漏帧。 ") }}</p>
        <p>{{ uiText("每档 0.01 mm。超出图表量程（±0.20 mm）的样本仍计入两端分档。") }}</p>
        <p>{{ uiText("浅色区域为当前方向的公差范围。公差内样本占比按有效样本计算，不代表产品良废品判定。") }}</p>
        <p>{{ uiText("速度门槛、自动复位规则与采样记录可按色组、方向不同，请展开各色组的采样明细核对。") }}</p>
      </HelpPopover>
      <span class="statistics-scope-note">{{ uiText("设置与复位作用于当前累计，已有历史记录保持不变。") }}</span>
    </div>
    <div ref="scroll" class="statistics-scroll">
    <HmiNotice
      v-if="s.statisticsError"
      kind="exception"
      severity="warning"
      scope="page"
      label="偏差统计存储状态"
    >{{ uiText(" 统计记录暂不可用，当前显示最后读取的结果；暂停期间不补采样。 ") }}<template #actions><button @click="s.reloadStatistics">{{ uiText("重新读取统计") }}</button></template>
      <template #details
        ><details>
          <summary>{{ uiText("诊断信息") }}</summary>
          {{ uiText(s.statisticsError) }}
        </details></template
      >
    </HmiNotice>

      <div v-if="!history && !records" class="statistics-groups">
        <section
          v-for="group in groups"
          :key="group.unitId"
          class="statistics-group"
          :data-statistics-unit="group.unitId"
        >
          <h4 class="statistics-unit-title">{{ uiText(group.unitId) }} <small>{{ uiText("偏差分布") }}</small></h4>
          <div class="statistics-grid">
            <article
              v-for="card in group.axes"
              :key="card.rule.direction"
              class="statistics-card"
              :data-direction="card.rule.direction"
            >
              <header>
                <h4>{{ uiText(card.rule.direction === 'vertical' ? '纵向' : '横向') }}</h4>
                <span v-if="card.rule.applicable">{{ uiText("公差 ±") }}{{ uiText(card.rule.tolerance) }} mm</span>
              </header>
              <template v-if="card.rule.applicable">
                <div class="statistics-metrics">
                  <div>
                    <span>{{ uiText("有效样本") }}</span><b data-stat="valid">{{ uiText(card.segment?.valid ?? 0) }}</b>
                  </div>
                  <div>
                    <span>{{ uiText("公差内样本占比") }}</span
                    ><b data-stat="within">{{
                      uiText(fraction(card.segment?.valid ?? 0, card.segment?.within ?? 0))
                    }}</b>
                  </div>
                  <div>
                    <span>{{ uiText("超限样本") }}</span
                    ><b data-stat="outside">{{
                      uiText((card.segment?.valid ?? 0) - (card.segment?.within ?? 0))
                    }}</b>
                  </div>
                </div>
                <DeviationHistogram
                  :maximum-count="maximumCount"
                  :segment="card.segment"
                  :tolerance="card.rule.tolerance"
                  :label="`${card.rule.unitId} ${card.rule.direction === 'vertical' ? '纵向' : '横向'}分布`"
                />
              </template>
              <p v-else class="statistics-inapplicable">{{ uiText(" 不适用 · ") }}{{
                  uiText(s.snapshot.units.find((u) => u.id === card.rule.unitId)?.reference
                    ? '套准基准不统计自身偏差'
                    : '未参与当前配方')
                }}
              </p>
            </article>
          </div>
          <StatisticsSamplingDetails
            v-if="group.axes.some((card) => card.rule.applicable)"
            :cards="group.axes.filter((card) => card.rule.applicable)"
            :statistics="s.deviationStatistics"
            :unit-id="group.unitId"
          />
        </section>
      </div>
      <p v-if="!history && !records && !cards.length" class="statistics-empty">{{ uiText(" 原选中色组不在当前配置中，请重新选择。 ") }}</p>
      <div v-if="history" class="statistics-grid">
        <article v-for="segment in archived" :key="segment.id" class="statistics-card">
          <header>
            <h4>
              {{ uiText(segment.rule.unitId) }} ·
              {{ uiText(segment.rule.direction === 'vertical' ? '纵向' : '横向') }}
            </h4>
            <span>{{ uiText("公差 ±") }}{{ uiText(segment.rule.tolerance) }} mm</span>
          </header>
          <p>{{ uiText("有效样本 ") }}{{ uiText(segment.valid) }}{{ uiText(" · 公差内 ") }}{{ uiText(fraction(segment.valid, segment.within)) }}</p>
          <DeviationHistogram
            :maximum-count="maximumCount"
            :segment="segment"
            :tolerance="segment.rule.tolerance"
            :label="`${segment.rule.unitId} ${segment.rule.direction === 'vertical' ? '纵向' : '横向'}历史分布`"
          />
          <footer>
            {{ uiText(time(segment.startedAt)) }} — {{ uiText(time(segment.endedAt)) }} · {{ uiText(segment.endReason) }}
          </footer>
        </article>
      </div>
      <StatisticsRecords v-if="records" :events="events" />
      <p v-if="history && !archived.length" class="statistics-empty">{{ uiText("暂无历史统计") }}</p>
    </div>
    <div class="statistics-footnote">{{ uiText("Mock · 偏差统计不代表产品良废品判定") }}</div>
  </section>
</template>
<style scoped>
.statistics-panel { display: grid; grid-template-columns: 172px minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; flex: 1; min-height: 0; border: 1px solid var(--ui-border); border-radius: 10px; background: var(--ui-surface); overflow: hidden; }
.statistics-panel.nav-collapsed { grid-template-columns: 64px minmax(0, 1fr); }
.statistics-sidebar { grid-column: 1; grid-row: 1 / 4; background: var(--ui-soft); border-right: 1px solid var(--ui-border); min-width: 0; }
.statistics-workspace-title { display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 12px 8px 12px 16px; min-height: 64px; box-sizing: border-box; }
.statistics-workspace-title h3 { font-size: 20px; margin: 0; white-space: nowrap; }
.statistics-panel button, .statistics-panel select { min-height: 44px; font-size: 18px; padding: 8px 12px; border: 1px solid var(--ui-border); border-radius: 6px; color: var(--ui-text); background: var(--ui-soft); }
.statistics-panel .nav-collapse { display: grid; place-items: center; min-width: 36px; padding: 6px; border-color: transparent; background: transparent; color: var(--ui-muted); }
.statistics-record-switch { display: flex; flex-direction: column; gap: 8px; padding: 0 8px; }
.statistics-panel .statistics-record-switch button { display: flex; align-items: center; gap: 10px; position: relative; text-align: left; min-height: 52px; padding: 10px; border-color: transparent; background: transparent; color: var(--ui-muted); white-space: nowrap; }
.statistics-panel .statistics-record-switch button[aria-pressed='true'] { background: var(--ui-selected); color: var(--ui-accent); border-color: var(--ui-border); font-weight: 700; }
.statistics-record-switch button[aria-pressed='true']::before { content: ''; position: absolute; width: 3px; top: 12px; bottom: 12px; left: 0; border-radius: 3px; background: var(--ui-accent); }
.nav-collapsed .statistics-workspace-title { padding: 12px 8px; justify-content: center; }
.nav-collapsed .statistics-record-switch button { justify-content: center; }
.statistics-filter-row { grid-column: 2; grid-row: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 20px 10px; border-bottom: 1px solid var(--ui-border); }
.statistics-filter-row :is(label, .element-field) { display: flex; align-items: center; gap: 10px; font-size: 18px; white-space: nowrap; width: auto; }
.statistics-filter-row select { width: auto; min-width: 140px; margin: 0; }
.statistics-status { color: var(--ui-muted); font-size: 16px; padding-left: 16px; border-left: 1px solid var(--ui-border); }
.statistics-operation-bar { display: flex; align-items: center; gap: 12px; margin-left: auto; }
.statistics-action-label { font-size: 14px; color: var(--ui-muted); }
.statistics-filter-row :deep(.help-popover) { flex-shrink: 0; }
.statistics-scope-note { flex-basis: 100%; font-size: 14px; line-height: 1.4; color: var(--ui-muted); }
.statistics-scroll { grid-column: 2; grid-row: 2; padding: 14px 20px; }
.statistics-footnote { grid-column: 2; grid-row: 3; padding: 8px 20px; border-top: 1px solid var(--ui-border); }
.statistics-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.statistics-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}
.statistics-groups {
  display: grid;
  gap: 16px;
}
.statistics-group {
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  overflow: hidden;
}
.statistics-unit-title {
  margin: 0;
  padding: 10px 20px;
  font-size: 22px;
  background: var(--ui-soft);
  border-bottom: 1px solid var(--ui-border);
}
.statistics-unit-title small {
  font-size: 16px;
  font-weight: 400;
  color: var(--ui-muted);
  margin-left: 12px;
}
.statistics-group .statistics-grid {
  gap: 0;
}
.statistics-group .statistics-card {
  border: 0;
  border-radius: 0;
  background: transparent;
}
.statistics-group .statistics-card + .statistics-card {
  border-left: 1px solid var(--ui-border);
}
@media (max-width: 700px) {
  .statistics-grid {
    grid-template-columns: 1fr !important;
  }
  .statistics-group .statistics-card + .statistics-card {
    border-left: 0;
    border-top: 1px solid var(--ui-border);
  }
}
.statistics-card {
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  padding: 16px 22px;
  background: var(--ui-soft);
  min-width: 0;
}
.statistics-card header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.statistics-card h4 {
  font-size: 22px;
  margin: 0;
}
.statistics-card h4 small {
  font-size: 16px;
  font-weight: 400;
}
.statistics-card header span,
.statistics-card footer,
.statistics-card details,
.statistics-footnote {
  font-size: 16px;
  color: var(--ui-muted);
}
.statistics-metrics {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
}
.statistics-metrics span {
  display: block;
  font-size: 16px;
  color: var(--ui-muted);
}
.statistics-metrics b {
  display: block;
  font-size: 26px;
  margin-top: 4px;
  font-variant-numeric: tabular-nums;
}
.statistics-card footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
}
.statistics-card summary {
  cursor: pointer;
  padding-top: 12px;
}
.statistics-inapplicable,
.statistics-empty {
  padding: 24px 0;
  font-size: 18px;
  color: var(--ui-muted);
}
.statistics-footnote {
  flex-shrink: 0;
}

.statistics-metrics { padding-bottom: 6px; }
.statistics-metrics b { font-size: 28px; }
.statistics-card { padding: 14px 20px 8px; }
.statistics-group { border-radius: 8px; }
.statistics-unit-title { padding: 8px 20px; font-size: 20px; }
</style>
