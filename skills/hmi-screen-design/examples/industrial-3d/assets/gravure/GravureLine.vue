<script setup lang="ts">
import { shallowRef } from "vue";
import MachineMetallic from "./MachineMetallic.vue";
import MachineSvg from "./MachineSvg.vue";
import type { Structure, Snapshot } from "./types";

defineProps<{ structure: Structure; snapshot: Snapshot; selected: string; markerStyle?: "arrow" | "pointer" }>();
defineEmits<{ select: [id: string] }>();
const fallbackReason = shallowRef("");
</script>

<template>
  <section class="gravure-line" aria-label="凹版印刷整线">
    <MachineMetallic v-if="!fallbackReason" :structure="structure" :snapshot="snapshot"
      :selected="selected" :marker-style="markerStyle" @select="$emit('select', $event)"
      @failure="fallbackReason = $event" />
    <template v-else>
      <MachineSvg :structure="structure" :snapshot="snapshot" :selected="selected" @select="$emit('select', $event)" />
      <small class="fallback-note" role="status">{{ fallbackReason }}</small>
    </template>
  </section>
</template>

<style scoped>
.gravure-line {
  --ui-muted: #506d80;
  --ui-border: #bed0db;
  --ui-surface: #f7fbfd;
  --ui-warning: #8a470b;
  --ui-warning-border: #d38a23;
  --ui-warning-bg: #fff2d7;
  position: relative;
  width: 100%;
  height: var(--line-height, clamp(215px, 20vw, 360px));
  overflow: hidden;
  background: radial-gradient(ellipse at 35% 45%, #fff, #edf4f8 66%, #dae7ef);
}
.gravure-line :deep(.three-host), .gravure-line :deep(.machine-svg) {
  position: relative;
  width: 100%;
  height: 100%;
}
.gravure-line :deep(canvas) { display: block; }
.gravure-line :deep(button) { font-family: inherit; }
.fallback-note { position: absolute; bottom: 0; left: 0.5rem; color: var(--ui-muted); }
</style>
