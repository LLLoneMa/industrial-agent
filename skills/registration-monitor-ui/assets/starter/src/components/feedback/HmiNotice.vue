<script setup lang="ts">
import { uiText } from '../../i18n/index';

export type NoticeSeverity = 'neutral' | 'warning' | 'error';
withDefaults(defineProps<{
  kind: 'navigation' | 'context' | 'exception' | 'result';
  severity?: NoticeSeverity;
  scope?: 'global' | 'page' | 'object';
  subject?: string;
  lifecycle?: 'business' | 'context' | 'acknowledge';
  label: string;
}>(), { severity: 'neutral', scope: 'page', lifecycle: 'business' });
</script>
<template>
  <section class="hmi-notice" :class="`notice-${severity}`" :data-kind="kind" :data-scope="scope" :data-subject="subject" :data-lifecycle="lifecycle" :aria-label="uiText(label)">
    <div class="notice-row">
      <div class="notice-copy" :role="severity === 'error' ? 'alert' : 'status'"><slot /></div>
      <div v-if="$slots.actions" class="notice-actions"><slot name="actions" /></div>
    </div>
    <slot name="details" />
  </section>
</template>
<style scoped>
.hmi-notice { margin: 0 0 10px; padding: 8px 14px; border: 1px solid var(--ui-border); border-radius: 8px; background: var(--ui-soft); color: var(--ui-text); font-size: 16px; line-height: 1.5; min-width: 0; }
.notice-warning, .notice-error { border-color: var(--ui-warning-border); background: var(--ui-warning-bg); color: var(--ui-warning); }
.notice-error { border-left-width: 4px; }
.notice-row { display: flex; align-items: center; gap: 16px; }
.notice-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.notice-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; flex-shrink: 0; }
.notice-actions :deep(button) { min-height: 48px; font-size: 16px; }
</style>
