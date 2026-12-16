<script setup lang="ts">
import { uiText, dateLocale } from '../../i18n/index';

import { computed, shallowRef, watch } from 'vue';
import { ElTable, ElTableColumn } from 'element-plus';
import type { StatisticsEvent, StatisticsOptions } from '../../domain/deviationStatistics';
const props = defineProps<{ events: StatisticsEvent[] }>();
const page = shallowRef(1);
const pages = computed(() => Math.max(1, Math.ceil(props.events.length / 10)));
const visible = computed(() => props.events.slice((page.value - 1) * 10, page.value * 10));
watch(
  () => props.events.map((e) => e.id).join(','),
  () => {
    page.value = Math.min(page.value, pages.value);
  }
);
const name = (key: string) => key.replace(':vertical', ' 纵向').replace(':horizontal', ' 横向');
const time = (at: number) => new Date(at).toLocaleString(dateLocale(), { hour12: false });
const action = (value: string) =>
  ({ settings: '修改设置', reset: '手动复位', automatic: '自动复位' })[value] ?? value;
function option(value: StatisticsOptions) {
  return `门槛 ${value.minimumSpeed === null ? '关闭' : value.minimumSpeed + ' m/min'}；换卷 ${{ off: '关闭', unwinder: '放卷', rewinder: '收卷', both: '收放卷' }[value.onReel]}；换版 ${value.onPlate ? '开启' : '关闭'}`;
}
</script>
<template>
  <section class="statistics-records" :aria-label="uiText('统计操作记录')">
    <div class="records-heading">
      <h4>
        {{ uiText(' 操作记录 ') }}<small>{{ uiText(events.length) }}{{ uiText(' 条') }}</small>
      </h4>
      <nav v-if="pages > 1" :aria-label="uiText('统计记录分页')">
        <button :disabled="page === 1" @click="page--">{{ uiText('上一页') }}</button
        ><span>{{ uiText(page) }} / {{ uiText(pages) }}</span
        ><button :disabled="page === pages" @click="page++">{{ uiText('下一页') }}</button>
      </nav>
    </div>
    <p v-if="!events.length" class="empty">{{ uiText('暂无统计操作记录') }}</p>
    <article v-for="event in visible" :key="event.id" class="record-row">
      <header>
        <strong>{{ uiText(action(event.action)) }}</strong
        ><span>{{ event.source === 'person' ? event.actor?.name : uiText('系统事件') }}</span
        ><time>{{ uiText(time(event.at)) }}</time>
      </header>
      <p v-if="event.trigger">{{ uiText(event.trigger) }}</p>
      <div class="targets">{{ uiText(event.targets.map(name).join('、')) }}</div>
      <details>
        <summary>{{ uiText('查看影响与变更') }}</summary>
        <ElTable
          role="table"
          :data="event.before"
          row-key="key"
          :aria-label="uiText('操作前有效样本')"
        >
          <ElTableColumn :label="uiText('对象')" min-width="150">
            <template #default="{ row }">{{ uiText(name(row.key)) }}</template>
          </ElTableColumn>
          <ElTableColumn prop="valid" :label="uiText('操作前有效样本')" min-width="170" />
          <ElTableColumn prop="within" :label="uiText('公差内')" min-width="110" />
          <ElTableColumn :label="uiText('排除（无效／低速）')" min-width="190">
            <template #default="{ row }"
              >{{ uiText(row.invalid) }} / {{ uiText(row.belowSpeed) }}</template
            >
          </ElTableColumn>
        </ElTable>
        <template v-if="event.afterOptions"
          ><p v-for="(before, key) in event.beforeOptions" :key="key">
            {{ uiText(name(String(key))) }}{{ uiText(' 原设置：') }}{{ uiText(option(before)) }}
          </p>
          <p>{{ uiText('变更后：') }}{{ uiText(option(event.afterOptions)) }}</p></template
        >
        <p v-else>{{ uiText('所列统计重新开始；复位前分布已保存在历史统计中。') }}</p>
      </details>
    </article>
  </section>
</template>
<style scoped>
.records-heading,
.records-heading nav,
.record-row header {
  display: flex;
  align-items: center;
  gap: 16px;
}
.records-heading {
  justify-content: space-between;
  margin-bottom: 16px;
}
.records-heading h4 {
  margin: 0;
  font-size: 22px;
}
.records-heading small {
  font-size: 16px;
  color: var(--ui-muted);
  font-weight: 400;
}
.records-heading button {
  min-height: 48px;
  padding: 8px 16px;
  background: var(--ui-soft);
  color: var(--ui-text);
  border: 1px solid var(--ui-border);
  border-radius: 8px;
}
.record-row {
  padding: 18px 22px;
  border-bottom: 1px solid var(--ui-border);
}
.record-row:first-of-type {
  border-top: 1px solid var(--ui-border);
}
.record-row header {
  font-size: 18px;
}
.record-row time {
  margin-left: auto;
  color: var(--ui-muted);
  font-size: 16px;
}
.record-row .targets {
  margin: 12px 0;
}
.record-row summary {
  cursor: pointer;
  color: var(--ui-accent);
  min-height: 40px;
}
.record-row table {
  width: 100%;
  text-align: left;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
.record-row th,
.record-row td {
  padding: 12px 8px;
  border-bottom: 1px solid var(--ui-border);
}
.record-row p,
.empty {
  color: var(--ui-muted);
}
.record-row details {
  font-size: 16px;
}
</style>
