<script setup lang="ts">
import { uiText } from '../../i18n/index';

import type { jointSignal } from '../../domain/jointSignal';
defineProps<{ result: ReturnType<typeof jointSignal> }>();
</script>
<template>
  <section class="joint-status" :aria-label='uiText("双光眼联合状态")' aria-live="polite">
    <div>
      <span>{{ uiText("上光眼 T1") }}</span><strong>{{ uiText(result.upperReason || '信号有效') }}</strong>
    </div>
    <div>
      <span>{{ uiText("下光眼 T2") }}</span><strong>{{ uiText(result.lowerReason || '信号有效') }}</strong>
    </div>
    <p>{{ uiText(result.valid ? '双路配对有效' : result.reason) }}</p>
  </section>
</template>
<style scoped>
.joint-status {
  padding: 10px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: var(--ui-soft);
}
.joint-status div {
  display: flex;
  gap: 12px;
  justify-content: space-between;
  font-size: 16px;
}
.joint-status p {
  margin: 8px 0 0;
  font-size: 16px;
  color: var(--ui-muted);
}
</style>
