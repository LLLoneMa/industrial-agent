<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import { TdhKeyboard, registerPinyinEngine, observePositionTarget } from '@tdh-keyboard/vue';
import type { KeyboardInstance } from '@tdh-keyboard/vue';
import { RimePinyinEngine } from '@tdh-keyboard/pinyin';
import '@tdh-keyboard/vue/style.css';
import { authKeyboardPlacement, keyboardPlacement, keyboardRowBounds } from './keyboardPlacement';

let pinyinRegistered = false;
function ensurePinyin() {
  if (pinyinRegistered) return;
  pinyinRegistered = true;
  registerPinyinEngine(new RimePinyinEngine({ wasmDir: new URL(import.meta.env.BASE_URL, document.baseURI).href.replace(/\/$/, ''), simplified: true }));
}

const keyboard = useTemplateRef<KeyboardInstance>('keyboard');
const host = ref<HTMLElement | string>('body');
const mounted = ref(false);
const theme = ref<Record<string, string>>({});
const numberKeys = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['-', '0']];
const geometry = ref({ placement: 'right', left: 0, top: 0, width: 360, height: 260, scale: 1 });
let active: HTMLInputElement | HTMLTextAreaElement | null = null;
let stopObserving: (() => void) | undefined;
const virtualEdits = new WeakSet<HTMLInputElement | HTMLTextAreaElement>();

// The library emits input, but programmatic edits do not produce the browser's
// native change-on-blur event. Preserve the existing commit-on-change contracts.
function inputChanged(event: Event) {
  const target = event.target;
  if (!event.isTrusted && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && eligible(target)) virtualEdits.add(target);
}
function changeCommitted(event: Event) {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) virtualEdits.delete(event.target);
}
function commitVirtualEdit(event: FocusEvent) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) || !virtualEdits.has(target)) return;
  virtualEdits.delete(target);
  if (eligible(target)) target.dispatchEvent(new Event('change', { bubbles: true }));
}

function eligible(input: HTMLInputElement | HTMLTextAreaElement) {
  return input.matches('[data-hmi-keyboard]') && !input.matches(':disabled') && !input.readOnly;
}
function nearbyFieldRects(input: HTMLInputElement | HTMLTextAreaElement) {
  // Stop at the nearest group containing multiple visible fields. This prevents
  // a sidebar search or another panel from being mistaken for the active row.
  for (let group = input.parentElement; group && group !== document.body; group = group.parentElement) {
    const fields = Array.from(group.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'))
      .filter(other => ['text', 'number', 'password', 'search', 'email', 'tel', 'url', 'textarea'].includes(other.type) && other.checkVisibility());
    if (fields.length > 1) return fields.filter(other => other !== input)
      .map(other => (other.closest('.el-input, .el-textarea') ?? other).getBoundingClientRect());
    if (group.matches('dialog, form, section, [role="region"]')) break;
  }
  return [];
}
function updatePosition() {
  if (!active) return;
  if (!active.isConnected || !eligible(active) || !active.checkVisibility()) { close(); return; }
  const field = active.closest('.el-input, .el-textarea') ?? active;
  const rect = field.getBoundingClientRect();
  const visual = window.visualViewport;
  const viewport = {
    left: visual?.offsetLeft ?? 0, top: visual?.offsetTop ?? 0,
    right: (visual?.offsetLeft ?? 0) + (visual?.width ?? window.innerWidth),
    bottom: (visual?.offsetTop ?? 0) + (visual?.height ?? window.innerHeight),
  };
  // A scrolled-away or closed-dialog field must not leave an orphan keyboard.
  if (rect.bottom <= viewport.top || rect.top >= viewport.bottom || rect.right <= viewport.left || rect.left >= viewport.right) { close(); return; }
  const card = active.closest('.auth-card');
  if (card) {
    const placement = authKeyboardPlacement(card.getBoundingClientRect(), viewport);
    if (!placement) { close(); return; }
    geometry.value = placement;
    return;
  }
  const inlineActions = active.closest('.touch-number-field')?.querySelector('.number-inline-actions')?.getBoundingClientRect();
  const neighbours = nearbyFieldRects(active);
  const row = keyboardRowBounds(rect, neighbours);
  const anchor = { left: rect.left, right: rect.right, top: row.top, bottom: Math.max(row.bottom, inlineActions?.bottom ?? 0) };
  const next = keyboardPlacement(anchor, viewport, active.dataset.inputmode?.startsWith('num') ?? false, row.hasPeers, neighbours);
  // Keep nearby decision and search controls reachable while preserving the
  // requested side whenever there is room to shift within it.
  const actions = [
    active.closest('dialog')?.querySelector('.hmi-dialog-footer, footer'),
    active.closest('form')?.querySelector('[data-keyboard-actions]'),
  ];
  for (const action of actions) {
    const area = action?.getBoundingClientRect();
    if (!area || next.left >= area.right || next.left + next.width <= area.left || next.top >= area.bottom || next.top + next.height <= area.top) continue;
    const above = area.top - next.height - 12;
    const below = area.bottom + 12;
    if (next.placement === 'right') {
      if (above >= viewport.top + 12) next.top = above;
      else if (below + next.height <= viewport.bottom - 12) next.top = below;
    } else if (next.placement === 'bottom') {
      if (below + next.height <= viewport.bottom - 12) next.top = below;
      else if (anchor.top - next.height - 12 >= viewport.top + 12) {
        next.placement = 'top';
        next.top = anchor.top - next.height - 12;
      }
    }
  }
  geometry.value = { ...next, scale: 1 };
}

async function open(input: HTMLInputElement | HTMLTextAreaElement) {
  if (input.dataset.inputmode === 'zh') ensurePinyin();
  active = input;
  stopObserving?.();
  updatePosition();
  if (active !== input) return;
  const stopPosition = observePositionTarget(input, updatePosition);
  const resize = new ResizeObserver(updatePosition);
  resize.observe(input.closest('.touch-number-field') ?? input.closest('.el-input, .el-textarea') ?? input);
  const state = new MutationObserver(updatePosition);
  state.observe(input, { attributes: true, attributeFilter: ['disabled', 'readonly'] });
  for (const ancestor of [input.closest('fieldset'), input.closest('dialog')]) {
    if (ancestor) state.observe(ancestor, { attributes: true, attributeFilter: ['disabled', 'open'] });
  }
  const visibility = new IntersectionObserver(entries => {
    if (active === input && entries.some(entry => !entry.isIntersecting)) close();
  });
  visibility.observe(input);
  stopObserving = () => { stopPosition(); resize.disconnect(); state.disconnect(); visibility.disconnect(); };
  host.value = input.closest('dialog') ?? document.body;
  const style = getComputedStyle(input);
  theme.value = Object.fromEntries(
    ['surface', 'soft', 'hover', 'text', 'border', 'accent'].map((name) => [
      `--ui-${name}`,
      style.getPropertyValue(`--ui-${name}`),
    ])
  );
  theme.value['--keyboard-icon-filter'] = style.colorScheme.includes('dark')
    ? 'brightness(0) invert(1)'
    : 'none';
  await nextTick();
  if (active === input && input.isConnected && !input.disabled) keyboard.value?.open(input);
}
function close() {
  stopObserving?.();
  stopObserving = undefined;
  active = null;
  keyboard.value?.close();
}
function focusIn(event: FocusEvent) {
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if (eligible(target)) {
      void open(target);
      return;
    }
  }
  if (target instanceof Element && target.closest('.hmi-floating-keyboard')) return;
  close();
}
function pointerDown(event: PointerEvent) {
  const target = event.target;
  if (target instanceof Element && target.closest('.hmi-floating-keyboard')) return;
  if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && eligible(target)) {
    // A second tap must reopen a collapsed keyboard even when focus never changed.
    if (document.activeElement === target) void open(target);
    return;
  }
  close();
}
function focusOut() {
  queueMicrotask(() => {
    const focused = document.activeElement;
    if (focused !== active && !focused?.closest('.hmi-floating-keyboard')) close();
  });
}
function keyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') close();
}
onMounted(() => {
  host.value = document.body;
  mounted.value = true;
  document.addEventListener('focusin', focusIn, true);
  document.addEventListener('input', inputChanged, true);
  document.addEventListener('change', changeCommitted, true);
  document.addEventListener('blur', commitVirtualEdit, true);
  document.addEventListener('focusout', focusOut, true);
  document.addEventListener('pointerdown', pointerDown, true);
  document.addEventListener('keydown', keyDown, true);
  window.visualViewport?.addEventListener('resize', updatePosition);
  window.visualViewport?.addEventListener('scroll', updatePosition);
});
onBeforeUnmount(() => {
  document.removeEventListener('focusin', focusIn, true);
  document.removeEventListener('input', inputChanged, true);
  document.removeEventListener('change', changeCommitted, true);
  document.removeEventListener('blur', commitVirtualEdit, true);
  document.removeEventListener('focusout', focusOut, true);
  document.removeEventListener('pointerdown', pointerDown, true);
  document.removeEventListener('keydown', keyDown, true);
  window.visualViewport?.removeEventListener('resize', updatePosition);
  window.visualViewport?.removeEventListener('scroll', updatePosition);
  close();
});
</script>

<template>
  <Teleport v-if="mounted" :to="host">
    <TdhKeyboard
      ref="keyboard"
      class="hmi-floating-keyboard"
      :style="{ ...theme, position: 'fixed', left: geometry.left + 'px', top: geometry.top + 'px', transform: `scale(${geometry.scale})`, transformOrigin: 'top left' }"
      :data-placement="geometry.placement"
      manual
      position="static"
      :num-keys="numberKeys"
      :width="geometry.width / geometry.scale"
      :height="geometry.height / geometry.scale"
    />
  </Teleport>
</template>

<style>
.hmi-floating-keyboard {
  z-index: 10000;
  background: var(--ui-surface);
  --background-color: var(--ui-surface);
  --key-background-color: var(--ui-soft);
  --key-text-color: var(--ui-text);
  --border-color: var(--ui-border);
  --function-key-color: var(--ui-hover);
  --primary-color: var(--ui-accent);
  --key-border-radius: 8px;
  border: 1px solid var(--ui-border);
}
.hmi-floating-keyboard .num-keyboard__key--function { color: var(--ui-text); }
.hmi-floating-keyboard .num-keyboard__key-icon,
.hmi-floating-keyboard .tdhk-toolbar__icon { filter: var(--keyboard-icon-filter, none); }
.hmi-floating-keyboard .tdhk-toolbar__button[aria-label='换行'],
.hmi-floating-keyboard .num-keyboard__right .num-keyboard__key:nth-child(n + 3) { display: none; }
</style>
