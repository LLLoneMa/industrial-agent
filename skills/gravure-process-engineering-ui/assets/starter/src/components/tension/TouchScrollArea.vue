<script setup lang="ts">
import { uiText } from '../../i18n/index';
import { vTouchGuard } from '../../touchGuard';
</script>
<template>
  <div v-touch-guard class="touch-scroll-area">
    <div class="touch-scroll-content" tabindex="0" :aria-label="uiText('卷材参数内容')">
      <div><slot /></div>
    </div>
  </div>
</template>
<style scoped>
.touch-scroll-area { min-height: 0; height: 100%; }
.touch-scroll-content {
  height: 100%;
  overflow: auto;
  scrollbar-gutter: stable;
  min-height: 0;
  overscroll-behavior: contain;
  touch-action: pan-y;
}
.touch-scroll-content > div { padding: 2px 4px 12px; }
</style>
