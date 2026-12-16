<script setup lang="ts">
import { computed, shallowRef } from "vue";
import GravureLine from "./GravureLine.vue";
import type { Snapshot, Structure } from "./types";
import { publishedMachineStructure } from "./machineStructure";

const structure = shallowRef<Structure>(publishedMachineStructure ?? { units: 8, unwind: 2, rewind: 2 });
const selected = shallowRef("");
const mode = shallowRef<"stopped" | "running" | "offline">("stopped");
// This demo follows the supplied reference. Ink colors in an installation come from its recipe.
const colors = ["#18a9c7", "#18a9c7", "#18a9c7", "#424e5b", "#ed785e", "#53ae8f", "#607cda", "#b278ce", "#c79869", "#7e9baa"];
const snapshot = computed<Snapshot>(() => ({
  quality: mode.value === "offline" ? "stale" : "valid",
  running: mode.value === "running",
  speed: mode.value === "running" ? 120 : 0,
  units: Array.from({ length: structure.value.units }, (_, index) => ({
    id: `PU${index + 1}`, color: colors[index % colors.length], reference: index === 0,
    participating: index < 3, deviation: null, horizontalDeviation: null, alarm: false
  }))
}));
function resizeLine() {
  if (publishedMachineStructure) return;
  structure.value = { ...structure.value, units: structure.value.units === 8 ? 10 : 8 };
  if (!snapshot.value.units.some(unit => unit.id === selected.value) && selected.value.startsWith("PU"))
    selected.value = "";
}
</script>

<template>
  <main>
    <GravureLine :structure="structure" :snapshot="snapshot" :selected="selected" @select="selected = $event" />
    <p>
      <button v-if="!publishedMachineStructure" @click="resizeLine">切换色组数</button>
      <button @click="mode = 'running'">运行</button>
      <button @click="mode = 'stopped'">停止</button>
      <button @click="mode = 'offline'">模拟断线</button>
      <output>本地模拟 · {{ structure.units }} 色 · {{ { stopped: '停止', running: '运行', offline: '断线' }[mode] }} · {{ selected || '未选择' }}</output>
    </p>
  </main>
</template>

<style scoped>
main { font: 16px system-ui, sans-serif; color: #244457; }
p { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
button { font: inherit; }
</style>
