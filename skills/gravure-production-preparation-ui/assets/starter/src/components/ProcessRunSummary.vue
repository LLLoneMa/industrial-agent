<script setup lang="ts">
import { uiText } from '../i18n/index';

import { computed } from 'vue';
import { useWorkbench } from '../stores/workbench';
import { motionFeedback, processDisplay } from '../domain/processDisplay';
defineProps<{ compact?: boolean }>();
const s = useWorkbench();
const display = computed(() => processDisplay(s.snapshot, s.processState.production.status));
const requests = computed(() => {
  const p = s.processState;
  return [
    ...p.locks.map((r) => ({ name: `${r.unitId} 锁标`, status: r.status, at: r.updatedAt })),
    ...p.corrections.map((r) => ({ name: `${r.unitId} 版修`, status: r.status, at: r.updatedAt })),
    ...(p.preRegister
      ? [{ name: '预对版', status: p.preRegister.status, at: p.preRegister.updatedAt }]
      : []),
    ...(p.phaseRestore
      ? [
          {
            name: `${p.phaseRestore.unitId} 相位恢复`,
            status: p.phaseRestore.status,
            at: p.phaseRestore.updatedAt,
          },
        ]
      : []),
    ...s.operations.map((r) => ({
      name: `${r.target} 控制请求`,
      status: r.status,
      at: r.updatedAt,
    })),
  ]
    .filter((r) => !['idle', 'unlocked'].includes(r.status))
    .sort((a, b) => b.at - a.at);
});
const active = computed(() =>
  requests.value.filter((r) =>
    [
      'unknown',
      'pending',
      'requested',
      'accepted',
      'readback',
      'searching',
      'running',
      'candidate',
      'failed',
      'rejected',
      'partial',
      'interrupted',
    ].includes(r.status)
  )
);
const shown = computed(() => (active.value.length ? active.value : requests.value.slice(0, 1)));
const names: Record<string, string> = {
  unknown: '结果待核对',
  pending: '执行中',
  requested: '请求已提交',
  accepted: '已受理',
  readback: '已读回，待完成',
  searching: '搜索中',
  running: '执行中',
  candidate: '候选待确认',
  completed: '已完成',
  locked: '已锁标',
  failed: '失败',
  rejected: '已拒绝',
  reject: '已拒绝',
  partial: '部分失败',
  interrupted: '已中断',
  cancelled: '已结束',
  'no-result': '无结果',
};
const movement = computed(() => motionFeedback(s.snapshot, s.processState.production));
const speed = (value: number) =>
  s.snapshot.quality === 'valid' && Number.isFinite(value) ? value.toFixed(1) : '—';
</script>
<template>
  <aside class="run-summary" :class="{ compact }" :aria-label='uiText("持续运行摘要")'>
    <div>
      <strong>{{ uiText(display.stage) }}</strong
      ><span
        >{{ uiText("实际 ") }}{{ uiText(speed(s.snapshot.speed)) }}{{ uiText(" / 目标 ") }}{{ uiText(speed(s.snapshot.targetSpeed)) }} m/min</span
      ><span>{{ uiText("运动读回：") }}{{ uiText(movement.motion) }}</span
      ><span>{{ uiText("运动请求：") }}{{ uiText(movement.request) }}</span>
    </div>
    <span v-if="compact" class="quality-summary"
      >{{ uiText("数据") }}{{ uiText(s.snapshot.quality === 'valid' ? '有效' : '待核对') }}{{ uiText(" · 张力") }}{{
        uiText(s.snapshot.fieldQuality?.tension === 'valid' ? '有效' : '待核对')
      }}</span
    >
    <p v-if="s.snapshot.quality !== 'valid'" role="alert">{{ uiText(" 数据无效或通信中断，当前工况与操作结果待核对 ") }}</p>
    <details v-if="compact && !active.length && requests.length" class="history-summary">
      <summary>{{ uiText("最近工艺结果（历史记录）") }}</summary>
      <p v-for="r in requests.slice(0, 5)" :key="r.name + r.at">
        {{ uiText(r.name) }}：{{ uiText(names[r.status] ?? r.status) }}
      </p>
    </details>
    <div v-if="!compact || active.length" class="request-summary">
      <span v-if="shown.length">{{
        uiText(active.length ? '待处理请求' : '最近工艺结果（历史记录）')
      }}</span>
      <span v-if="!shown.length">{{ uiText("暂无工艺请求记录") }}</span
      ><span v-for="r in shown" :key="r.name">{{ uiText(r.name) }}：{{ uiText(names[r.status] ?? r.status) }}</span>
    </div>
  </aside>
</template>
<style scoped>
.run-summary {
  flex: 0 0 auto;
  padding: 10px 24px;
  border-bottom: 1px solid var(--ui-border);
  background: var(--ui-soft);
  font-size: 16px;
}
.run-summary > div {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
}
p {
  margin: 6px 0;
}
.request-summary {
  max-height: 64px;
  overflow: auto;
  margin-top: 6px;
  color: var(--ui-muted);
}
.compact {
  display: flex;
  gap: 8px 24px;
  align-items: center;
  flex-wrap: wrap;
}
.compact > div {
  flex: 1;
}
.compact .request-summary,
.compact > p {
  flex-basis: 100%;
}
.history-summary {
  font-size: 16px;
  color: var(--ui-muted);
}
.history-summary summary {
  cursor: pointer;
  padding: 8px 0;
}
</style>
