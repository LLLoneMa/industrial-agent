<script setup lang="ts">
import ElSelect from './ui/HmiSelect.vue';
import { uiText } from '../i18n/index';

import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { ElOption, ElSlider } from 'element-plus';
import { clamp, gestureWindow, type Point } from './lock/windowGesture';
import { signalY } from '../domain/jointSignal';
import { sampleDistance } from '../domain/processEngineering';
import type { DetectionWindow } from '../domain/process';
const props = defineProps<{
  unitId: string;
  dirty: boolean;
  samples: number[];
  lowerSamples?: number[];
  window?: DetectionWindow;
  effective?: DetectionWindow;
  offset: number;
  span: number;
  editable: boolean;
  markers: Array<{ name: string; position: number; color: string }>;
}>();
const emit = defineEmits<{ edit: [window: DetectionWindow]; stable: [active: boolean]; pan: [offset: number] }>();
const clipId = useId();
const svg = ref<SVGSVGElement>();
const measuring = ref(false);
const activeCursor = ref<'a' | 'b'>('a');
const cursors = ref({ a: 0.25, b: 0.75 });
const distance = computed(() =>
  sampleDistance(cursors.value.a, cursors.value.b, props.samples.length)
);
function curve(samples: number[], channel: 'upper' | 'lower') {
  return samples.map((v, i) => ({ x: i / Math.max(1, samples.length - 1), y: signalY(v, channel) }))
    .filter(p => p.x >= displayOffset.value && p.x <= displayOffset.value + props.span)
    .map((p, i) => `${i ? 'L' : 'M'}${((p.x - displayOffset.value) / props.span) * 1000},${p.y * 360}`).join(' ');
}
const path = computed(() => curve(props.samples, 'upper'));
const lowerPath = computed(() => curve(props.lowerSamples ?? [], 'lower'));
const x = (v: number) => ((v - displayOffset.value) / props.span) * 1000;
const box = (w: DetectionWindow) => ({
  x: x(w.x),
  y: w.y * 360,
  width: (w.width / props.span) * 1000,
  height: w.height * 360,
});
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
type Gesture = {
  id: number; mode: string; start: Point; clientX: number; clientY: number;
  offset: number; span: number; origin?: DetectionWindow;
  preview?: DetectionWindow; previewOffset: number; moved: boolean;
};
const drag = ref<Gesture>();
const hover = ref<Point>();
const displayOffset = computed(() => drag.value?.previewOffset ?? props.offset);
const visibleWindow = computed(() => drag.value?.preview ?? props.window);
const sampleCount = computed(() => Math.max(props.samples.length, props.lowerSamples?.length ?? 0));
function point(e: PointerEvent, offset = props.offset, span = props.span) {
  const r = svg.value!.getBoundingClientRect();
  return { x: offset + ((e.clientX - r.left) / r.width) * span, y: (e.clientY - r.top) / r.height };
}
function hit(e: PointerEvent) {
  const w = props.window;
  if (!w) return '';
  const r = svg.value!.getBoundingClientRect();
  const px = (v: number) => ((v - props.offset) / props.span) * r.width + r.left;
  const radius = e.pointerType === 'touch' ? 18 : 8;
  const handle = handles.find(h => {
    const cx = px(w.x + (h.includes('w') ? 0 : h.includes('e') ? w.width : w.width / 2));
    const cy = r.top + (w.y + (h.includes('n') ? 0 : h.includes('s') ? w.height : w.height / 2)) * r.height;
    return Math.abs(e.clientX - cx) <= radius && Math.abs(e.clientY - cy) <= radius;
  });
  if (handle) return handle;
  const p = point(e);
  return p.x >= w.x && p.x <= w.x + w.width && p.y >= w.y && p.y <= w.y + w.height ? 'move' : '';
}
function down(e: PointerEvent) {
  if (drag.value || e.button !== 0 || e.isPrimary === false) return;
  const p = point(e);
  if (measuring.value) {
    cursors.value[activeCursor.value] = clamp(p.x, 0, 1);
    activeCursor.value = activeCursor.value === 'a' ? 'b' : 'a';
    return;
  }
  if (!props.editable) return;
  const mode = hit(e) || (props.effective && !props.dirty ? 'pan' : 'create');
  e.preventDefault();
  hover.value = undefined;
  drag.value = {
    id: e.pointerId, mode, start: p, clientX: e.clientX, clientY: e.clientY,
    offset: props.offset, span: props.span, previewOffset: props.offset,
    origin: props.window && { ...props.window }, moved: false,
  };
  svg.value?.setPointerCapture(e.pointerId);
  emit('stable', true);
}
function move(e: PointerEvent) {
  const state = drag.value;
  if (!state) {
    const p = point(e);
    hover.value = e.pointerType !== 'touch' && p.x >= props.offset && p.x <= props.offset + props.span && p.y >= 0 && p.y <= 1 ? p : undefined;
    return;
  }
  if (e.pointerId !== state.id) return;
  const p = point(e, state.offset, state.span);
  const dx = Math.abs(e.clientX - state.clientX), dy = Math.abs(e.clientY - state.clientY);
  // A rectangle must have a deliberate extent on both axes. Other gestures need
  // a small movement threshold so a tap never dirties a previously applied window.
  state.moved = state.mode === 'create' ? dx >= 4 && dy >= 4 : Math.hypot(dx, dy) >= 4;
  if (!state.moved) { state.preview = undefined; state.previewOffset = state.offset; return; }
  if (state.mode === 'pan') state.previewOffset = clamp(state.offset - (p.x - state.start.x), 0, 1 - state.span);
  else state.preview = gestureWindow(props.unitId, state.mode, state.start, p, state.origin);
}
function clearGesture() {
  const state = drag.value;
  drag.value = undefined;
  hover.value = undefined;
  if (!state) return;
  if (svg.value?.hasPointerCapture(state.id)) svg.value.releasePointerCapture(state.id);
  emit('stable', false);
}
function finish(e: PointerEvent) {
  if (!drag.value || drag.value.id !== e.pointerId) return;
  move(e);
  const state = drag.value;
  clearGesture();
  if (!props.editable || !state.moved) return;
  if (state.mode === 'pan') emit('pan', state.previewOffset);
  else if (state.preview && state.preview.width > 0 && state.preview.height > 0) emit('edit', { ...state.preview });
}
function cancelPointer(e: PointerEvent) {
  if (drag.value?.id === e.pointerId) clearGesture();
}
function visibility() { if (document.hidden) clearGesture(); }
watch(() => [props.editable, props.offset, props.span, props.unitId, measuring.value], clearGesture);
onMounted(() => {
  window.addEventListener('blur', clearGesture);
  document.addEventListener('visibilitychange', visibility);
});
onBeforeUnmount(() => {
  clearGesture();
  window.removeEventListener('blur', clearGesture);
  document.removeEventListener('visibilitychange', visibility);
});
</script>
<template>
  <div class="signal-surface">
    <div class="cursor-tools hmi-element">
      <button
        type="button"
        class="button"
        :aria-pressed="measuring"
        @click="measuring = !measuring"
      >
        {{ uiText(measuring ? '退出游标测量' : '双游标测量') }}
      </button>
    <div class="signal-legend"><span class="upper-legend">{{ uiText("上光眼 T1") }}</span><span class="lower-legend">{{ uiText("下光眼 T2") }}</span><span>{{ uiText("同一参考色标 · 固定幅值显示") }}</span></div>
      <template v-if="measuring">
        <div class="cursor-field"><span>{{ uiText("放置游标") }}</span><ElSelect v-model="activeCursor" :aria-label="uiText('放置游标')" :teleported="false">
          <ElOption value="a" label="A"  data-hmi-option-value="a" /><ElOption value="b" label="B"  data-hmi-option-value="b" />
        </ElSelect></div>
        <div v-for="name in ['a', 'b'] as const" :key="name" class="cursor-field">
          <span>{{ uiText("游标 ") }}{{ uiText(name.toUpperCase()) }}</span>
          <ElSlider v-model="cursors[name]" :aria-label="uiText('游标 ' + name.toUpperCase())" :min="0" :max="1" :step="1 / Math.max(1, samples.length - 1)" />
        </div>
        <strong role="status">{{ uiText("间距 ") }}{{ uiText(samples.length > 1 ? distance + ' 采样点' : '—') }}</strong>
      </template>
    </div>
    <div class="signal-plot"><div class="signal-axis" :aria-label='uiText("信号显示范围")'><span>+100</span><span>0</span><span>−100</span></div>
    <svg
      ref="svg"
      viewBox="0 0 1000 360"
      preserveAspectRatio="none"
      :aria-label='uiText("检测信号曲线，可直接拖画、移动或缩放检测窗，生效窗外可平移视口")'
      @pointerdown="down"
      @pointermove="move"
      @pointerup="finish"
      @pointercancel="cancelPointer"
      @lostpointercapture="cancelPointer"
      @pointerleave="hover = undefined"
    >
      <defs>
        <clipPath :id="clipId"><rect width="1000" height="360" /></clipPath>
      </defs>
      <g stroke="var(--ui-border)" stroke-width="1">
        <path v-for="n in 5" :key="'h' + n" :d="`M0 ${(n - 1) * 90}H1000`" />
        <path v-for="n in 7" :key="n" :d="`M${((n - 1) * 1000) / 6} 0V360`" />
      </g>
      <g :clip-path="`url(#${clipId})`">
        <path
          data-testid="upper-curve"
          :d="path"
          fill="none"
          stroke="#eb8855"
          stroke-width="2"
          vector-effect="non-scaling-stroke"
        />
        <path data-testid="lower-curve" :d="lowerPath" fill="none" stroke="#54cce5" stroke-width="2" vector-effect="non-scaling-stroke" />
        <line x1="0" x2="1000" y1="180" y2="180" stroke="var(--ui-muted)" stroke-dasharray="4 4" />
        <g v-for="(m, index) in markers" :key="m.name">
          <line
            :x1="x(m.position)"
            :x2="x(m.position)"
            y1="0"
            y2="360"
            :stroke="m.color"
            stroke-dasharray="6 5"
          />
          <text :x="x(m.position) + 5" :y="20 + index * 20" :fill="m.color">
            {{ uiText(m.name) }}
          </text>
        </g>
        <rect
          v-if="effective" data-testid="effective-window"
          v-bind="box(effective)"
          fill="none"
          stroke="var(--ui-success, #2baa89)"
          stroke-dasharray="7 4"
          stroke-width="2"
        />
        <g v-if="measuring">
          <g v-for="name in ['a', 'b'] as const" :key="name">
            <line
              :x1="x(cursors[name])"
              :x2="x(cursors[name])"
              y1="0"
              y2="360"
              stroke="var(--ui-text)"
              stroke-dasharray="4 4"
            />
            <text :x="x(cursors[name]) + 6" y="350" fill="var(--ui-text)">
              {{ uiText(name.toUpperCase()) }}
            </text>
          </g>
        </g>
        <template v-if="visibleWindow">
          <rect
            data-testid="draft-window" v-bind="box(visibleWindow)"
            fill="#38cbe920"
            stroke="var(--ui-accent)"
            stroke-width="2"
            :style="{ cursor: editable ? 'move' : 'default' }"
          />
          <rect
            v-for="h in editable && !measuring ? handles : []"
            :key="h"
            :x="
              x(
                visibleWindow.x + (h.includes('w') ? 0 : h.includes('e') ? visibleWindow.width : visibleWindow.width / 2)
              ) - 6
            "
            :y="
              (visibleWindow.y +
                (h.includes('n') ? 0 : h.includes('s') ? visibleWindow.height : visibleWindow.height / 2)) *
                360 -
              6
            "
            width="12"
            height="12"
            fill="var(--ui-accent)"
            :style="{ cursor: h + '-resize' }"
          />
        </template>
        <g v-if="hover && !drag" data-testid="hover-crosshair" pointer-events="none" stroke="var(--ui-muted)" stroke-dasharray="4 4">
          <line :x1="x(hover.x)" :x2="x(hover.x)" y1="0" y2="360" />
          <line x1="0" x2="1000" :y1="hover.y * 360" :y2="hover.y * 360" />
        </g>
      </g>
    </svg>
    <div v-if="hover && !drag" class="hover-readout" data-testid="hover-readout">{{ uiText(" 指针位置 · ") }}{{ uiText(Math.round(hover.x * Math.max(0, sampleCount - 1))) }}{{ uiText(" 采样点 · 显示幅值 ") }}{{ uiText((100 - hover.y * 200).toFixed(1)) }}
    </div></div>
    <p>
      {{
        uiText(measuring
          ? '点击曲线交替放置 A / B；也可用滑块调整。测量时不编辑检测窗。'
          : '绿色虚线：生效窗 · 蓝色：编辑窗。框外拖动：无窗时新建，有草稿时重画，仅生效窗时平移。')
      }}
    </p>
  </div>
</template>
<style scoped>
.signal-legend { display: flex; gap: 18px; font-size: 16px; margin-bottom: 0; }
.upper-legend { color: #eb8855; }
.lower-legend { color: #54cce5; }
.signal-plot { display: flex; gap: 8px; position: relative; }
.hover-readout { position: absolute; top: 6px; right: 8px; padding: 5px 8px; background: var(--ui-surface); color: var(--ui-text); border: 1px solid var(--ui-border); border-radius: 4px; font-size: 13px; pointer-events: none; }
.signal-axis { display: flex; flex-direction: column; justify-content: space-between; width: 48px; flex-shrink: 0; font-size: 16px; color: var(--ui-muted); }
.signal-plot svg { min-width: 0; }

.signal-surface {
  position: relative;
  padding: 12px;
  background: var(--ui-soft);
  border: 1px solid var(--ui-border);
  border-radius: 12px;
}
.signal-surface svg {
  width: 100%;
  height: 280px;
  display: block;
  touch-action: none;
  overflow: hidden;
}
.cursor-tools {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 8px;
}
.cursor-tools .cursor-field {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 12px;
}
.cursor-field :deep(.el-select) { min-width: 100px; }
.cursor-field :deep(.el-slider) { min-width: 140px; }
.signal-surface p {
  font-size: 12px;
  color: var(--ui-muted);
  margin: 6px 0;
}
text {
  font-size: 13px;
}
</style>
