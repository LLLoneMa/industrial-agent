<script setup lang="ts">
import { uiText } from '../i18n/index';

import { ref } from 'vue';
import { vTouchGuard } from '../touchGuard';
import TouchScrollArea from './tension/TouchScrollArea.vue';
import TensionZones from './tension/TensionZones.vue';
import TensionCurve from './tension/TensionCurve.vue';
import ReelControls from './tension/ReelControls.vue';
const section = ref('zones');
const sections = [
  { id: 'zones', label: '区段张力' },
  { id: 'curve', label: '收卷张力曲线' },
  { id: 'reels', label: '收放卷管理' },
];
</script>
<template>
  <section v-touch-guard class="engineering-panel tension-workspace">
    <nav :aria-label='uiText("卷材与张力分区")'>
      <button
        v-for="item in sections"
        :key="item.id"
        :aria-pressed="section === item.id"
        @click="section = item.id"
      >
        {{ uiText(item.label) }}
      </button>
    </nav>
    <div class="tension-section" v-show="section === 'zones'">
      <TouchScrollArea><TensionZones /></TouchScrollArea>
    </div>
    <div class="tension-section" v-show="section === 'curve'">
      <TouchScrollArea><TensionCurve /></TouchScrollArea>
    </div>
    <div class="tension-section" v-show="section === 'reels'">
      <TouchScrollArea><ReelControls /></TouchScrollArea>
    </div>
  </section>
</template>
<style scoped src="../processPanels.css"></style>
<style scoped>
.tension-workspace {
  height: 100%;
  min-height: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 0;
  border: 0;
}
.tension-workspace nav {
  display: flex;
  gap: 12px;
  flex-shrink: 0;
  padding-bottom: 12px;
}
.tension-workspace nav button {
  min-width: 180px;
  min-height: 56px;
}
.tension-workspace nav button[aria-pressed='true'] {
  background: var(--ui-selected);
  border-color: var(--ui-accent);
  color: var(--ui-accent);
}
.tension-section {
  flex: 1;
  min-height: 0;
}
</style>
