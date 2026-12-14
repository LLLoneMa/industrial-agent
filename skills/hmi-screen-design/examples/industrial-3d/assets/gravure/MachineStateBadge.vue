<script setup lang="ts">
import type { MachineObjectStatus } from './unitPresentation';
defineProps<{ status: MachineObjectStatus }>();
</script>

<template>
  <span
    v-if="status.label"
    class="machine-state-badge"
    :class="status.kind"
    :title="status.description"
  >
    <b v-if="status.kind === 'alarm'" aria-hidden="true">⚠</b>{{ status.label }}
  </span>
</template>

<style scoped>
.machine-state-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 4px 6px;
  border: 1px solid var(--ui-border);
  border-radius: 5px;
  background: var(--ui-surface);
  color: var(--ui-muted);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
}
.alarm {
  color: var(--ui-warning);
  background: var(--ui-warning-bg);
  border-color: var(--ui-warning-border);
}
.unknown {
  border-style: dashed;
}
</style>
