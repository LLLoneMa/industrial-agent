<script setup lang="ts">
import { uiText } from '../i18n/index';

import { useHelp, helpAvailabilityKey } from './help/context';
const openDetailedHelp = useHelp();
import PageReturnButton from './PageReturnButton.vue';
import { inject, onBeforeUnmount, shallowRef, useId, useTemplateRef, watch } from 'vue';
const helpAvailable = inject(helpAvailabilityKey, undefined);
import { ChevronDown, CircleHelp, } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    title: string;
    helpLabel?: string;
    ariaLabel?: string;
    contentClass?: string;
    wide?: boolean;
    contextKey?: string;
  }>(),
  {
    helpLabel: '说明',
  }
);
const expanded = shallowRef(false);
const helpId = useId();
const trigger = useTemplateRef<HTMLAnchorElement>('trigger');
const panel = useTemplateRef<HTMLDivElement>('panel');

function closeHelp(restoreFocus = false) {
  panel.value?.hidePopover();
  if (restoreFocus) trigger.value?.focus();
}
function toggleHelp() {
  if (expanded.value) closeHelp();
  else panel.value?.showPopover();
}
function positionHelp(event: Event) {
  if ((event as ToggleEvent).newState !== 'open' || !panel.value || !trigger.value) return;
  const anchor = trigger.value.getBoundingClientRect();
  const shell = trigger.value.closest<HTMLElement>('.unified-console');
  const shellBounds = shell?.getBoundingClientRect();
  // Top-layer popovers escape clipping and ancestor transforms; match the HMI scale explicitly.
  const scale = shell && shellBounds ? shellBounds.width / shell.offsetWidth : 1;
  const leftEdge = Math.max(0, shellBounds?.left ?? 0) + 12;
  const rightEdge = Math.min(window.innerWidth, shellBounds?.right ?? window.innerWidth) - 12;
  const topEdge = Math.max(0, shellBounds?.top ?? 0) + 12;
  const bottomEdge = Math.min(window.innerHeight, shellBounds?.bottom ?? window.innerHeight) - 12;
  const width = Math.min(props.wide ? 660 : 460, (rightEdge - leftEdge) / scale);
  const gap = 8 * scale;
  const below = bottomEdge - anchor.bottom - gap;
  const above = anchor.top - topEdge - gap;
  const openAbove = below < 320 * scale && above > below;
  const maxHeight = Math.max(0, openAbove ? above : below) / scale;
  Object.assign(panel.value.style, {
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
    left: `${Math.max(leftEdge, Math.min(anchor.right - width * scale, rightEdge - width * scale))}px`,
    top: `${openAbove ? anchor.top - gap : anchor.bottom + gap}px`,
    transform: openAbove ? `scale(${scale}) translateY(-100%)` : `scale(${scale})`,
  });
}
function dismissOnScroll(event: Event) {
  if (event.target instanceof Node && panel.value?.contains(event.target)) return;
  closeHelp();
}
function dismissOnResize() {
  closeHelp();
}
function removeListeners() {
  document.removeEventListener('scroll', dismissOnScroll, true);
  window.removeEventListener('resize', dismissOnResize);
}
function onToggle(event: Event) {
  expanded.value = (event as ToggleEvent).newState === 'open';
  removeListeners();
  if (expanded.value) {
    document.addEventListener('scroll', dismissOnScroll, true);
    window.addEventListener('resize', dismissOnResize);
  }
}
watch(
  () => [props.title, props.contextKey],
  () => closeHelp()
);
onBeforeUnmount(removeListeners);
</script>

<template>
  <div class="help-popover">
    <!-- Read-only help remains available inside disabled parameter fieldsets. -->
    <a
      ref="trigger"
      href="#"
      role="button"
      class="editor-help-toggle"
      :aria-label="uiText(ariaLabel || `${title} · ${helpLabel}`)"
      :aria-expanded="expanded"
      :aria-controls="helpId"
      @click.prevent="toggleHelp"
      @keydown.space.prevent="toggleHelp"
    >
      <CircleHelp :size="18" /><span>{{ uiText(helpLabel) }}</span
      ><ChevronDown :size="16" :class="{ expanded }" />
    </a>
    <div
      ref="panel"
      :id="helpId"
      popover="auto"
      role="region"
      :aria-label="uiText(`${title}说明内容`)"
      class="editor-help-content"
      :class="contentClass"
      @beforetoggle="positionHelp"
      @toggle="onToggle"
    >
      <div class="editor-help-heading">
        <strong>{{ uiText(title) }}</strong>
        <PageReturnButton as="a" class="editor-help-close" :label="`关闭${title}说明`" @click="closeHelp(true)" />
      </div>
      <slot />
      <a v-if="openDetailedHelp && (helpAvailable ?? true)" href="#" role="button" class="button" @click.prevent="closeHelp(); openDetailedHelp()">{{ uiText("查看完整帮助") }}</a>
    </div>
  </div>
</template>

<style scoped>
.help-popover .editor-help-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 48px;
  padding: 8px;
  border: 0;
  border-radius: 6px;
  color: var(--ui-muted);
  background: transparent;
  font-size: 16px;
  text-decoration: none;
  cursor: pointer;
}
.help-popover .editor-help-toggle:hover,
.help-popover .editor-help-toggle[aria-expanded='true'] {
  color: var(--ui-accent);
  background: var(--ui-selected);
}
.help-popover .editor-help-toggle:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
.expanded {
  transform: rotate(180deg);
}
.help-popover .editor-help-content {
  position: fixed;
  inset: auto;
  margin: 0;
  box-sizing: border-box;
  padding: 16px 20px 20px;
  border: 1px solid var(--ui-border);
  border-radius: 12px;
  background: var(--ui-surface);
  color: var(--ui-muted);
  box-shadow: 0 12px 32px #102b4226;
  font-size: 16px;
  line-height: 1.6;
  overflow: auto;
  transform-origin: top left;
}
.editor-help-content::backdrop {
  background: transparent;
  pointer-events: none;
}
.editor-help-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
  color: var(--ui-text);
}
.editor-help-heading strong {
  font-size: 18px;
}
.editor-help-content :deep(p) {
  margin: 0;
  font-size: 16px;
  line-height: 1.6;
}
.editor-help-content :deep(p + p) {
  margin-top: 8px;
}

.help-popover {
  display: inline-flex;
  vertical-align: middle;
  max-width: 100%;
  flex-shrink: 0;
}
.help-popover .editor-help-content :deep(section) {
  display: block;
  padding: 12px 0;
  border-top: 1px solid var(--ui-border);
}
.help-popover .editor-help-content :deep(h4),
.help-popover .editor-help-content :deep(h3) {
  margin: 0 0 6px;
  font-size: 18px;
  line-height: 1.5;
  color: var(--ui-text);
}
.help-popover .editor-help-content :deep(p),
.help-popover .editor-help-content :deep(footer) {
  font-size: 16px;
  font-weight: 400;
  line-height: 1.6;
  color: var(--ui-muted);
}
.help-popover .editor-help-content :deep(footer) {
  border-top: 1px solid var(--ui-border);
  padding-top: 12px;
}
</style>
