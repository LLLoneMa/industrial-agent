<script setup lang="ts">
import { uiText } from '../i18n/index';

import { computed, shallowRef } from 'vue';
import { useWorkbench } from '../stores/workbench';
import type { CorrectionState } from '../domain/process';

const props = defineProps<{ unitId: string; pendingOnly?: boolean; hidePending?: boolean }>();
const store = useWorkbench();
const message = shallowRef('');
// Unfinished commands belong to their original targets, even after recipe or selection changes.
const unfinished = computed(() =>
  store.processState.corrections.filter((item) => ['pending', 'unknown'].includes(item.status))
);
const finished = computed(() =>
  store.processState.corrections
    .filter((item) => item.unitId === props.unitId && !['pending', 'unknown'].includes(item.status))
    .slice()
    .reverse()
);
const latest = computed(() => finished.value[0]);
const older = computed(() => finished.value.slice(1));
const disabledReason = computed(() => {
  if (!store.canEngineer) return '核对版修沿用机长／工艺权限';
  if (store.preview) return '配置预览不核对设备请求';
  if (store.pending || store.unresolved) return '配置发布进行中或结果待核对，暂不能核对版修';
  if (store.snapshot.quality !== 'valid') return '数据尚未恢复，版修结果待核对';
  return '';
});
const names: Record<string, string> = {
  pending: '执行中',
  unknown: '结果待核对',
  completed: '已完成',
  rejected: '已拒绝',
  cancelled: '已取消，未确认完成',
};
const directions: Record<string, string> = {
  'vertical-plus': '纵向＋',
  'vertical-minus': '纵向－',
  'horizontal-plus': '横向＋',
  'horizontal-minus': '横向－',
};
function description(item: CorrectionState) {
  return `${item.unitId} · ${directions[item.direction]} · ${names[item.status] ?? item.status}${item.applied === undefined ? '' : ` · 执行读回 ${item.applied.toFixed(3)} mm（Mock）`}`;
}
function reconcile(id: string) {
  try {
    if (disabledReason.value) throw new Error(disabledReason.value);
    store.reconcileProcessCorrection(id);
    message.value = '已请求核对；以命令状态和完成证据为准，未自动重发。';
  } catch (error) {
    message.value = (error as Error).message;
  }
}
</script>
<template>
  <section
    v-if="(!hidePending && unfinished.length) || (!pendingOnly && latest)"
    class="correction-readback"
    :aria-label='uiText("版修执行读回")'
  >
    <div v-if="!hidePending && unfinished.length" class="unfinished-requests">
      <h4>{{ uiText("未完成版修（") }}{{ uiText(unfinished.length) }}）</h4>
      <p v-if="disabledReason" role="status">{{ uiText(disabledReason) }}</p>
      <div class="unfinished-list">
        <article
          v-for="item in unfinished"
          :key="item.id"
          class="request"
          :data-command-id="item.id"
        >
          <div class="request-copy">
            <details v-if="item.reason" class="request-reason">
              <summary>{{ uiText(description(item)) }}{{ uiText(" · 原因与说明") }}</summary>
              <p>{{ uiText(item.reason) }}</p>
            </details>
            <span v-else>{{ uiText(description(item)) }}</span>
          </div>
          <button
            v-if="item.status === 'unknown'"
            :disabled="!!disabledReason"
            :aria-label="uiText(`核对 ${item.unitId} 版修 ${item.id}`)"
            @click="reconcile(item.id)"
          >{{ uiText(" 核对版修 ") }}</button>
        </article>
      </div>
    </div>
    <p v-if="message" role="status">{{ uiText(message) }}</p>
    <template v-if="!pendingOnly && latest">
      <p class="latest-result"><strong>{{ uiText("最近版修读回") }}</strong> {{ uiText(description(latest)) }}</p>
      <details v-if="latest.reason" class="request-reason">
        <summary>{{ uiText("原因与说明") }}</summary>
        <p>{{ uiText(latest.reason) }}</p>
      </details>
      <details v-if="older.length" class="completed-history">
        <summary>{{ uiText("此前版修记录（") }}{{ uiText(older.length) }}）</summary>
        <p v-for="item in older" :key="item.id">{{ uiText(description(item)) }} {{ uiText(item.reason) }}</p>
      </details>
    </template>
  </section>
</template>
<style scoped>
.correction-readback {
  margin-top: 8px;
  color: var(--ui-text);
  font-size: 13px;
  line-height: 1.5;
}
.correction-readback h4,
.correction-readback p {
  margin: 5px 0;
}
.unfinished-list {
  max-height: 160px;
  overflow-y: auto;
}
.request {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 0;
  border-bottom: 1px solid var(--ui-border);
}
.request-copy {
  min-width: 0;
}
.request-reason summary {
  min-height: 48px;
  align-content: center;
  cursor: pointer;
}
.request-reason p {
  overflow-wrap: anywhere;
}
.request span {
  overflow-wrap: anywhere;
}
.request button {
  min-height: 48px;
  flex-shrink: 0;
  padding: 8px 10px;
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  background: var(--ui-soft);
  color: var(--ui-text);
  font: inherit;
  cursor: pointer;
}
.request button:disabled {
  opacity: 0.5;
  cursor: default;
}
.request button:focus-visible,
.completed-history summary:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
.completed-history summary {
  min-height: 48px;
  align-content: center;
  cursor: pointer;
}
</style>
