<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PageReturnButton from './PageReturnButton.vue';
import { conditionText, needsAction, type AlarmRecord } from '../domain/alarms';
import { dateLocale, uiText as t } from '../i18n';
import { alarmDestination, pageClosePath } from '../navigation';
import { useWorkbench } from '../stores/workbench';

const store = useWorkbench();
const route = useRoute();
const router = useRouter();
const history = computed(() => route.query.tab === 'history');
const fresh = computed(() => store.snapshot.quality === 'valid' && !store.serviceError);
const records = computed(() => store.alarmRecords
  .filter(a => (!a.deviceId || a.deviceId === store.device.id) && needsAction(a) !== history.value)
  .sort((a, b) => b.occurredAt - a.occurredAt));
const tabs = [{ id: 'pending', label: '待处理' }, { id: 'history', label: '历史记录' }];

function sourceLocation(record: AlarmRecord) {
  if (record.diagnosticAxis) return;
  try {
    const location = alarmDestination(record, store.activeConfig);
    if (location.path !== '/overview') return;
    const tension = record.scope === 'tension';
    if (tension && !store.activeConfig.modules.includes('tension')) return;
    return {
      path: tension ? '/tension' : location.path,
      query: {
        ...location.query,
        ...(store.preview ? { preview: '1', from: route.query.from } : {}),
        alarmId: record.id, alarmReturn: route.fullPath,
      },
    };
  } catch {
    // Historical objects can be absent from the current machine configuration.
    return;
  }
}
const rows = computed(() => records.value.map(alarm => ({ alarm, source: sourceLocation(alarm) })));
</script>

<template>
  <section class="card press-alarms" :aria-label="t('报警中心')">
    <header>
      <h2>{{ t('报警中心') }}</h2>
      <nav :aria-label="t('报警记录')">
        <button v-for="tab in tabs" :key="tab.id" class="button"
          :aria-pressed="history === (tab.id === 'history')"
          @click="router.replace({ path: route.path, query: { ...route.query, tab: tab.id } })">{{ t(tab.label) }}</button>
      </nav>
      <PageReturnButton label="返回来源页面" :to="pageClosePath(route)" />
    </header>
    <p v-if="store.serviceError" role="alert">{{ t(store.serviceError) }}</p>
    <p v-else-if="!fresh" role="status">{{ t('数据无效或过期') }} · {{ t('当前故障条件未知') }}</p>
    <div class="records">
      <table>
        <thead><tr><th>{{ t('发生时间') }}</th><th>{{ t('报警') }}</th><th>{{ t('来源') }}</th><th>{{ t('故障条件') }}</th><th>{{ t('确认状态') }}</th></tr></thead>
        <tbody><tr v-for="{ alarm, source } in rows" :key="alarm.id">
          <td>{{ new Date(alarm.occurredAt).toLocaleString(dateLocale(), { hour12: false }) }}</td>
          <td><strong>{{ t(alarm.title) }}</strong> <small>{{ alarm.faultCode }}</small><p>{{ t(alarm.message) }}</p></td>
          <td><RouterLink v-if="source" :to="source" :aria-label="t('查看来源') + ' ' + alarm.sourceId">{{ alarm.sourceId }}</RouterLink><span v-else>{{ alarm.sourceId }}</span></td>
          <td :class="{ warning: alarm.active || !fresh }">{{ t(conditionText(alarm, fresh)) }}</td>
          <td>{{ t(alarm.acknowledged ? '已确认' : '待确认') }}<span v-if="alarm.resetRequired"> · {{ t('待复位') }}</span></td>
        </tr></tbody>
      </table>
      <p v-if="!rows.length && !store.serviceError" class="empty">{{ t(history ? '暂无历史记录' : '暂无待处理报警') }}</p>
    </div>
  </section>
</template>

<style scoped>
.press-alarms { display: flex; flex-direction: column; height: 100%; padding: 20px 24px; box-sizing: border-box; gap: 16px; }
header, nav { display: flex; align-items: center; gap: 12px; }
h2 { margin-right: auto; }
nav button { min-width: 110px; font-size: 16px; }
nav [aria-pressed="true"] { background: var(--ui-selected); border-color: var(--ui-accent); color: var(--ui-accent); }
.records { min-height: 0; overflow: auto; }
table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 17px; text-align: left; }
th, td { padding: 14px 18px; border-bottom: 1px solid var(--ui-border); }
th { position: sticky; top: 0; background: var(--ui-soft); }
td:first-child, td:nth-last-child(-n+2) { white-space: nowrap; }
td p, td small, .empty { color: var(--ui-muted); }
td a { display: inline-flex; align-items: center; min-height: 44px; color: var(--ui-accent); }
.empty { padding: 48px 0; text-align: center; }
.warning, [role="alert"] { color: var(--ui-warning); }
</style>
