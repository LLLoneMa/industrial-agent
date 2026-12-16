<script setup lang="ts">
import { uiText, dateLocale } from '../../i18n/index';
import { ElTable, ElTableColumn } from 'element-plus';

import {
  statisticsKey,
  statisticsOptions,
  type StatisticsRule,
  type DeviationSegment,
  type DeviationStatisticsState,
} from '../../domain/deviationStatistics';
defineProps<{
  unitId: string;
  cards: { rule: StatisticsRule; segment?: DeviationSegment }[];
  statistics: DeviationStatisticsState;
}>();
const time = (value?: number) =>
  value === undefined ? '—' : new Date(value).toLocaleString(dateLocale(), { hour12: false });
const reelNames = { off: '关闭', unwinder: '放卷', rewinder: '收卷', both: '收放卷' };
const rows = [
  { key: 'startedAt', label: '开始时间' },
  { key: 'lastSampleAt', label: '末次有效' },
  { key: 'minimumSpeed', label: '速度门槛' },
  { key: 'automatic', label: '自动复位' },
  { key: 'invalid', label: '无效排除' },
  { key: 'belowSpeed', label: '低速排除' },
  { key: 'outside', label: '量程外样本' },
] as { key: string; label: string }[];
function value(card: { rule: StatisticsRule; segment?: DeviationSegment }, key: string, statistics: DeviationStatisticsState) {
  switch (key) {
    case 'startedAt': return time(card.segment?.startedAt);
    case 'lastSampleAt': return time(card.segment?.lastSampleAt);
    case 'minimumSpeed': return card.rule.minimumSpeed === null ? '关闭' : `${card.rule.minimumSpeed} m/min`;
    case 'automatic': {
      const options = statisticsOptions(statistics, statisticsKey(card.rule));
      return `换卷 ${reelNames[options.onReel]} · 换版 ${options.onPlate ? '开启' : '关闭'}`;
    }
    case 'invalid': return card.segment?.invalid ?? 0;
    case 'belowSpeed': return card.segment?.belowSpeed ?? 0;
    case 'outside': return (card.segment?.bins[0] ?? 0) + (card.segment?.bins[41] ?? 0);
  }
}
</script>
<template>
  <details class="sampling-details">
    <summary :aria-label="uiText(`${unitId} 采样明细`)">{{ uiText(" 采样明细 ") }}<span>{{ uiText("时间、排除计数与复位规则") }}</span>
    </summary>
    <div class="sampling-table-wrap">
      <ElTable role="table" :data="rows" row-key="key" :aria-label="uiText(`${unitId} 纵横向采样明细`)">
        <ElTableColumn :label='uiText("采样项目")' min-width="150"><template #default="{ row }">{{ uiText(row.label) }}</template></ElTableColumn>
        <ElTableColumn v-for="card in cards" :key="card.rule.direction" :label="uiText(card.rule.direction === 'vertical' ? '纵向' : '横向')" min-width="180">
          <template #default="{ row }">{{ uiText(value(card, row.key, statistics)) }}</template>
        </ElTableColumn>
      </ElTable>
    </div>
  </details>
</template>
<style scoped>
.sampling-details {
  border-top: 1px solid var(--ui-border);
  font-size: 16px;
}
summary {
  cursor: pointer;
  padding: 12px 20px;
  color: var(--ui-accent);
}
summary span {
  margin-left: 16px;
  color: var(--ui-muted);
  font-size: 15px;
}
summary:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: -3px;
}
.sampling-table-wrap {
  padding: 0 20px 16px;
  overflow-x: auto;
}
table {
  margin-top: 0;
  font-size: 16px;
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  color: var(--ui-text);
  font-variant-numeric: tabular-nums;
}
th,
td {
  font-size: inherit;
  color: inherit;
  background: transparent;
  text-align: left;
  padding: 9px 16px;
  border-bottom: 1px solid var(--ui-border);
  overflow-wrap: anywhere;
}
th:first-child {
  width: 22%;
}
thead {
  background: var(--ui-soft);
}
tbody th {
  color: var(--ui-muted);
  font-weight: 400;
}
</style>
