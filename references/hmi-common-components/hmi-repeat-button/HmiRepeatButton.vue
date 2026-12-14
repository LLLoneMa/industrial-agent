<template>
  <button
    type="button"
    class="hmi-repeat-button"
    :class="{ 'is-held': holding, 'is-pressed': pressed }"
    :disabled="disabled"
    data-no-swipe
    data-no-gesture
    @pointerdown="pointerDown"
    @pointerup="pointerUp"
    @pointerleave="pointerLeave"
    @pointermove="pointerMove"
    @pointercancel="cancel"
    @lostpointercapture="cancel"
    @keydown="keyDown"
    @keyup="keyUp"
    @blur="cancel"
    @contextmenu.prevent
    @click="click"
  >
    <component :is="'style'">{{ styles }}</component>
    <slot :holding="holding" :pressed="pressed" />
    <span class="hmi-repeat-feedback" aria-hidden="true" />
  </button>
</template>
<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import styles from './repeat-button.css?raw';
defineOptions({ name: 'HmiRepeatButton' });
const props = defineProps({
  disabled: { type: Boolean, default: false },
  holdDelay: { type: Number, default: 420 },
  repeatInterval: { type: Number, default: 180 },
});
const emit = defineEmits(['trigger']);
const holding = ref(false);
const pressed = ref(false);
let delayTimer,
  repeatTimer,
  source = null,
  suppressClick = false;
let pointerTarget, pointerId;
function stop() {
  clearTimeout(delayTimer);
  clearInterval(repeatTimer);
  holding.value = false;
  pressed.value = false;
  source = null;
  const target = pointerTarget,
    id = pointerId;
  pointerTarget = undefined;
  pointerId = undefined;
  if (target?.hasPointerCapture?.(id)) target.releasePointerCapture(id);
}
function cancel() {
  if (source) suppressClick = true;
  stop();
}
function start(input) {
  if (props.disabled || source) return;
  suppressClick = false;
  source = input;
  pressed.value = true;
  delayTimer = setTimeout(
    () => {
      holding.value = true;
      suppressClick = true;
      repeatTimer = setInterval(
        () => {
          if (!props.disabled) emit('trigger');
        },
        Math.max(16, props.repeatInterval)
      );
      emit('trigger');
    },
    Math.max(0, props.holdDelay)
  );
}
function pointerDown(event) {
  if (event.button !== 0 || event.isPrimary === false || source) return;
  start('pointer');
  if (!pressed.value) return;
  pointerTarget = event.currentTarget;
  pointerId = event.pointerId;
  if (typeof pointerId === 'number') pointerTarget.setPointerCapture?.(pointerId);
}
function pointerUp(event) {
  if (source === 'pointer' && (pointerId === undefined || pointerId === event.pointerId)) stop();
}
function pointerLeave() {
  if (source === 'pointer' && pointerTarget?.hasPointerCapture?.(pointerId)) return;
  cancel();
}
function pointerMove(event) {
  if (source !== 'pointer' || event.pointerId !== pointerId) return;
  const box = pointerTarget.getBoundingClientRect();
  if (
    box.width &&
    box.height &&
    (event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom)
  )
    cancel();
}
function keyDown(event) {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.repeat) start(event.key);
}
function keyUp(event) {
  if (source !== event.key) return;
  const tap = !suppressClick;
  stop();
  if (tap && !props.disabled) emit('trigger');
}
function click() {
  if (!props.disabled && !suppressClick) emit('trigger');
}
function visibilityChange() {
  if (document.hidden) cancel();
}
watch(
  () => props.disabled,
  (value) => {
    if (value) cancel();
  },
  { flush: 'sync' }
);
onMounted(() => {
  window.addEventListener('blur', cancel);
  window.addEventListener('pointerup', pointerUp);
  document.addEventListener('visibilitychange', visibilityChange);
});
onBeforeUnmount(() => {
  stop();
  window.removeEventListener('blur', cancel);
  window.removeEventListener('pointerup', pointerUp);
  document.removeEventListener('visibilitychange', visibilityChange);
});
</script>
