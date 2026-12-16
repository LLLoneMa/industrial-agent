<script setup lang="ts">
import { uiText } from '../../i18n/index';

import { useId } from 'vue';
import { NotebookText, ListChecks, Gauge, ScanLine, AlignHorizontalDistributeCenter, PaintRoller, Waves, CirclePlay, PanelLeftClose, PanelLeftOpen } from 'lucide-vue-next';
import type { Recipe } from '../../domain/process';
defineProps<{ tabs: Record<string, string>; descriptions: Record<string, string>; selected: string; engineering?: boolean; recipe?: Recipe }>();
const collapsed = defineModel<boolean>('collapsed', { default: false });
const emit = defineEmits<{ select: [key: string] }>();
const listId = useId();
const icons = { recipe: NotebookText, quality: ListChecks, registration: ScanLine, phase: AlignHorizontalDistributeCenter, coating: PaintRoller, reels: Waves, production: CirclePlay };
</script>
<template>
  <nav class="process-nav" :class="{ collapsed }" :aria-label='uiText("调机功能分区")'>
    <div class="workspace-nav-heading">
      <span v-if="!collapsed">{{ uiText("调机工作区") }}</span>
      <button class="nav-toggle" :aria-label="uiText(collapsed ? '展开调机工作区' : '折叠调机工作区')" :title="uiText(collapsed ? '展开调机工作区' : '折叠调机工作区')" :aria-expanded="!collapsed" :aria-controls="listId" @click="collapsed = !collapsed">
        <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" :size="22" aria-hidden="true" />
      </button>
    </div>
    <div :id="listId" class="workspace-nav-items">
      <button v-for="(name, key) in tabs" :key="key" class="nav-link" :class="{ selected: selected === key }" :aria-label="uiText(name)" :data-label="uiText(name)" :aria-current="selected === key ? 'page' : undefined" @click="emit('select', String(key))">
        <component :is="key === 'quality' && engineering ? Gauge : icons[key as keyof typeof icons]" :size="22" aria-hidden="true" />
        <span v-if="!collapsed"><strong>{{ uiText(name) }}</strong><small>{{ uiText(descriptions[key]) }}</small></span>
      </button>
    </div>
    <div v-if="!collapsed" class="process-active-recipe">
      <span>{{ uiText("当前生效配方") }}</span><strong>{{ recipe?.name ?? uiText('尚未应用') }}</strong>
      <small>{{ uiText("版本 v") }}{{ uiText(recipe?.version ?? '—') }} · {{ uiText(recipe?.units.length ?? 0) }}{{ uiText(" 个参与色组") }}</small>
    </div>
  </nav>
</template>
<style scoped>
.process-nav { display: flex; flex-direction: column; gap: 12px; min-height: 0; padding: 12px; background: var(--ui-panel); border-right: 1px solid var(--ui-border); }
.workspace-nav-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--ui-muted); font-size: 16px; padding-left: 12px; }
.process-nav button { display: flex; align-items: center; gap: 12px; min-height: 48px; border: 1px solid transparent; border-radius: 9px; color: var(--ui-muted); background: transparent; cursor: pointer; }
.process-nav button:focus-visible { outline: 3px solid var(--ui-accent); outline-offset: -2px; }
.process-nav button:hover { background: var(--ui-hover); }
.nav-toggle { justify-content: center; width: 48px; flex: 0 0 48px; }
.workspace-nav-items { display: flex; flex-direction: column; gap: 6px; }
.nav-link { position: relative; width: 100%; padding: 14px 12px; text-align: left; }
.nav-link svg { flex-shrink: 0; }
.nav-link span { min-width: 0; }
.nav-link strong { display: block; font-size: 18px; color: var(--ui-text); }
.nav-link small { display: block; font-size: 16px; margin-top: 6px; line-height: 1.4; }
.process-nav .nav-link.selected { color: var(--ui-accent); background: var(--ui-selected); border-color: var(--ui-border); }
.nav-link.selected strong { color: var(--ui-accent); }
.process-active-recipe { display: flex; flex-direction: column; gap: 8px; margin: auto 10px 0; padding-top: 20px; font-size: 16px; color: var(--ui-muted); overflow-wrap: anywhere; }
.process-active-recipe strong { color: var(--ui-text); }
.process-nav.collapsed { padding: 12px 10px; overflow: visible; }
.collapsed .workspace-nav-heading { padding: 0; justify-content: center; }
.collapsed .nav-link { justify-content: center; height: 64px; padding: 12px; }
.collapsed .nav-link.selected { box-shadow: inset 3px 0 var(--ui-accent); }
.collapsed .nav-link:is(:hover, :focus-visible)::after { content: attr(data-label); position: absolute; z-index: 30; left: calc(100% + 14px); top: 50%; transform: translateY(-50%); white-space: nowrap; padding: 10px 14px; border: 1px solid var(--ui-border); border-radius: 6px; color: var(--ui-text); background: var(--ui-surface); box-shadow: var(--ui-shadow); font-size: 16px; pointer-events: none; }
</style>
