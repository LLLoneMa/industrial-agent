<script setup lang="ts">
import { uiText } from '../../i18n/index';

import type { Recipe } from '../../domain/process';
import { ElCheckbox, ElInput } from 'element-plus';
defineProps<{
  results: { items: Recipe[]; page: number; pages: number; total: number };
  selectedId: string;
  appliedId?: string;
  appliedVersion?: number;
  count: number;
  capacity: number;
  writable: boolean;
  admin: boolean;
}>();
const emit = defineEmits<{ select: [recipe: Recipe]; create: []; capacity: [value: number] }>();
const query = defineModel<string>('query', { required: true });
const group = defineModel<string>('group', { required: true });
const page = defineModel<number>('page', { required: true });
const exact = defineModel<boolean>('exact', { required: true });
const caseSensitive = defineModel<boolean>('caseSensitive', { required: true });
</script>
<template>
  <section class="recipe-library hmi-element">
    <div class="recipe-library-controls">
    <h3>{{ uiText("配方库") }}</h3>
    <button class="button" :disabled="!writable" @click="emit('create')">{{ uiText("新建配方") }}</button>
    <label>{{ uiText("搜索配方") }}<ElInput v-model="query" :placeholder='uiText("名称、编号、材料、备注")' inputmode="none" data-inputmode="zh" data-hmi-keyboard /></label>
    <details>
      <summary>{{ uiText("筛选与容量 · ") }}{{ uiText(count) }} / {{ uiText(capacity) }}</summary>
      <label>{{ uiText("工作组筛选") }}<ElInput v-model="group" :placeholder='uiText("全部工作组")' inputmode="none" data-inputmode="zh" data-hmi-keyboard /></label>
      <ElCheckbox v-model="exact">{{ uiText("整体匹配") }}</ElCheckbox>
      <ElCheckbox v-model="caseSensitive">{{ uiText("区分大小写") }}</ElCheckbox>
      <label
        >{{ uiText("配方容量") }}<ElInput
          :disabled="!admin"
          :model-value="String(capacity)"
          inputmode="none" data-inputmode="num" data-hmi-keyboard
          @change="emit('capacity', Number($event))"
      /></label>
    </details>
    </div>
    <div class="recipe-library-results" :aria-label="uiText('配方列表')" tabindex="0">
    <p v-if="!results.total">{{ uiText("没有匹配的配方，请调整搜索条件。") }}</p>
    <button
      v-for="r in results.items"
      :key="r.id"
      class="recipe-result button"
      :class="{ selected: selectedId === r.id }"
      :aria-pressed="selectedId === r.id"
      @click="emit('select', r)"
    >
      <strong>{{ r.name }}</strong
      ><small>{{ r.material }} · v{{ uiText(r.version) }}</small>
      <span v-if="r.id === appliedId" class="recipe-result-state">{{ uiText(r.version === appliedVersion ? '当前已应用' : '有新版本待应用') }}</span>
    </button>
    </div>
    <footer class="recipe-library-pagination">
      <p>{{ uiText(results.page) }}/{{ uiText(results.pages) }} · {{ uiText(results.total) }}{{ uiText("项") }}</p>
      <div class="recipe-page-buttons">
      <button class="button" :disabled="results.page <= 1" @click="page = results.page - 1">{{ uiText(" 上一页") }}</button
      ><button
        class="button"
        :disabled="results.page >= results.pages"
        @click="page = results.page + 1"
      >{{ uiText(" 下一页 ") }}</button>
      </div>
    </footer>
  </section>
</template>
<style scoped src="../../processWorkbench.css"></style>
<style scoped>
.recipe-library { display: flex; flex-direction: column; overflow: hidden; min-height: 0; gap: 12px; }
.recipe-library-controls { flex: 0 1 auto; overflow-y: auto; min-height: 0; }
.recipe-library-controls > .button { width: 100%; }
.recipe-library-controls h3 { margin: 0 0 12px; }
.recipe-library-controls details { margin-bottom: 0; }
.recipe-library-controls summary { min-height: 48px; }
.recipe-library-results { flex: 1 0 80px; min-height: 80px; overflow-y: auto; scrollbar-gutter: stable; overscroll-behavior: contain; }
.recipe-library-results:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: -2px; }
.recipe-library .recipe-result { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin: 0; padding: 10px 12px; min-height: 64px; width: 100%; border-radius: 0; border-color: transparent; border-bottom-color: var(--ui-border); white-space: normal; overflow-wrap: anywhere; }
.recipe-library .recipe-result strong { font-size: 16px; line-height: 1.5; }
.recipe-library .recipe-result small { font-size: 14px; line-height: 1.5; }
.recipe-library .recipe-result-state { font-size: 14px; line-height: 1.5; color: var(--ui-accent); }
.recipe-library-pagination { flex: 0 0 auto; padding-top: 8px; border-top: 1px solid var(--ui-border); }
.recipe-library-pagination p { margin: 0 0 8px; text-align: center; font-size: 14px; color: var(--ui-muted); }
.recipe-page-buttons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.recipe-page-buttons .button { min-width: 0; min-height: 48px; padding: 8px 4px; font-size: 16px; white-space: normal; }
@media(max-width: 950px) { .recipe-library { height: 460px; max-height: 460px; } }
</style>
