<script setup lang="ts">
import { uiText } from '../i18n/index';

import { ref } from 'vue';
import { X } from 'lucide-vue-next';
import { RouterLink } from 'vue-router';
// Presentation only: callers retain navigation and unsaved-change guards.
defineProps<{ label: string; to?: string; disabled?: boolean; as?: 'button' | 'a' }>();
const emit = defineEmits<{ click: [event: MouseEvent] }>();
const button = ref<HTMLButtonElement>();
defineExpose({ focus: () => button.value?.focus() });
</script>
<template>
  <RouterLink v-if="to" :to="to" class="page-return-button" :aria-label="uiText(label)" :title="uiText(label)" @click="emit('click', $event)"
    ><X :size="20" aria-hidden="true"
  /></RouterLink>
  <!-- Help stays dismissible inside a disabled fieldset, matching its accessible trigger. -->
  <a v-else-if="as === 'a'" href="#" role="button" class="page-return-button" :aria-label="uiText(label)" :title="uiText(label)" @click.prevent="emit('click', $event)" @keydown.space.prevent="($event.currentTarget as HTMLElement).click()"><X :size="20" aria-hidden="true" /></a>
  <button
    v-else
    ref="button"
    type="button"
    class="page-return-button"
    :aria-label="uiText(label)"
    :title="uiText(label)"
    :disabled="disabled"
    @click="emit('click', $event)"
  >
    <X :size="20" aria-hidden="true" />
  </button>
</template>
<style scoped>
.page-return-button.page-return-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 48px;
  width: 48px;
  height: 48px;
  min-width: 48px;
  min-height: 48px;
  padding: 0;
  gap: 0;
  border: 1px solid var(--ui-border, #9bb1c5);
  border-radius: 8px;
  background: var(--ui-soft, #edf4f9);
  color: var(--ui-text, #294356);
  text-decoration: none;
  cursor: pointer;
}
.page-return-button.page-return-button:hover:not(:disabled) {
  background: var(--ui-surface, #fff);
  border-color: var(--ui-primary, #147f99);
}
.page-return-button:focus-visible {
  outline: 2px solid var(--ui-primary, #147f99);
  outline-offset: 3px;
}
.page-return-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.page-return-button svg {
  width: 20px;
  height: 20px;
  flex: none;
}
</style>
