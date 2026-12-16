<script setup lang="ts">
import { uiText } from '../i18n/index';

import HelpPopover from "./HelpPopover.vue";
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { useWorkbench } from '../stores/workbench';
import { recipeProcess, type EngineeringCommand } from '../domain/processEngineering';
import type { CorrectionDirection } from '../domain/process';
import RegistrationCorrectionReadback from './RegistrationCorrectionReadback.vue';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, } from 'lucide-vue-next';

const icons = { up: ChevronUp, down: ChevronDown, left: ChevronLeft, right: ChevronRight } as const;
const props = defineProps<{ unitId: string; hidePendingReadback?: boolean }>();
const store = useWorkbench();
const coarse = shallowRef(false);
// Direction keys perform one step by default; hold-to-jog must be chosen explicitly.
const jogMode = shallowRef(false);
const message = shallowRef('');
const submittedMessage = '请求已提交，请查看执行状态与读回';
const process = computed(() => {
  const recipe = store.processState.appliedRecipe;
  return recipe ? recipeProcess(recipe) : undefined;
});
const fineStep = computed(() => process.value?.units[props.unitId]?.fineStep ?? 0.01);
const coarseStep = computed(() => process.value?.units[props.unitId]?.coarseStep ?? fineStep.value);
const step = computed(() => (coarse.value ? coarseStep.value : fineStep.value));
const automatic = computed(() => store.processState.automatic[props.unitId]);
const automaticOn = computed(() => !!automatic.value && automatic.value.status !== 'off');
const actionEligible = computed(
  () =>
    !!store.processState.appliedRecipe?.units.includes(props.unitId) &&
    props.unitId !== process.value?.reference
);
const ineligibleReason = computed(() =>
  props.unitId === process.value?.reference
    ? '基准组不执行跟随版修，可查看检测信号。'
    : '此色组未参与当前配方，不提供新修正操作。'
);
const cumulativeCorrection = computed(
  () => store.processState.correctionValues[props.unitId] ?? { vertical: 0, horizontal: 0 }
);
const activeJog = computed(() => {
  const jog = store.processState.engineering.jog;
  return jog?.targets.includes(props.unitId) ? jog : undefined;
});
const jogReadback = shallowRef('未点动');
let observedJog: { unitId: string; vertical: number; horizontal: number } | undefined;
watch(
  activeJog,
  (jog) => {
    if (jog && observedJog?.unitId !== props.unitId) {
      observedJog = { unitId: props.unitId, ...cumulativeCorrection.value };
    } else if (!jog && observedJog) {
      if (observedJog.unitId === props.unitId) {
        const changed =
          observedJog.vertical !== cumulativeCorrection.value.vertical ||
          observedJog.horizontal !== cumulativeCorrection.value.horizontal;
        jogReadback.value = changed ? '已停止，累计修正已更新' : '已停止，未观察到累计修正变化';
      }
      observedJog = undefined;
    }
  },
  { flush: 'sync', immediate: true }
);
const jogStatus = computed(() =>
  store.snapshot.quality !== 'valid' ? '状态待核对' : activeJog.value ? '点动中' : jogReadback.value
);
const blockedReason = computed(() => {
  if (store.preview) return '配置预览不执行设备操作';
  if (store.settingsState.effective['source.adjust'] === 'physical') return '当前由实体键控制，HMI版修不可操作';
  if (store.processOperationBlockReason === '设置操作待核对 / Settings operation pending') {
    return store.settingsState.requests.some((request) => request.status === 'unknown')
      ? '有设置结果待核对，请到「设置与维护」点击「核对设置原请求」'
      : '设置正在执行，请等待完成后再微调';
  }
  if (store.processOperationBlockReason) return store.processOperationBlockReason;
  if (!store.canEngineer) return store.permissionBlockReason('engineering');
  if (store.pending || store.unresolved) return '配置发布进行中或结果待核对，暂不能执行设备操作';
  if (store.snapshot.quality !== 'valid') return '通信数据无效或过期，暂不能执行微调';
  if (!store.processState.appliedRecipe?.units.includes(props.unitId))
    return '此色组未参与当前配方';
  if (props.unitId === process.value?.reference) return '基准组不执行跟随版修，请选择参与色组';
  return '';
});
// Pad placement follows the plot: vertical plus is up, horizontal plus is right.
const directions: readonly [CorrectionDirection, string, keyof typeof icons][] = [
  ['vertical-plus', '纵向＋', 'up'],
  ['horizontal-minus', '横向－', 'left'],
  ['horizontal-plus', '横向＋', 'right'],
  ['vertical-minus', '纵向－', 'down'],
];
const failedDirection = shallowRef<CorrectionDirection>();
const correctionIssue = computed(() => failedDirection.value
  ? store.processCorrectionBlockReason(props.unitId, failedDirection.value, step.value, jogMode.value)
  : '');
watch(correctionIssue, (reason, previous) => {
  if (!reason && previous) failedDirection.value = undefined;
});
function run(action: () => unknown, direction?: CorrectionDirection) {
  try {
    if (blockedReason.value) throw new Error(blockedReason.value);
    if (direction) {
      const reason = store.processCorrectionBlockReason(props.unitId, direction, step.value, jogMode.value);
      failedDirection.value = reason ? direction : undefined;
      if (reason) {
        message.value = '';
        return;
      }
    }
    action();
    message.value = submittedMessage;
  } catch (error) {
    failedDirection.value = direction;
    message.value = correctionIssue.value ? '' : (error as Error).message;
  }
}

// A mounted monitor must never stop a jog owned by another mounted control panel.
let timer: ReturnType<typeof setInterval> | undefined;
let lease: { expiresAt: number; signature: string } | undefined;
const signature = (value: { targets: string[]; direction: string; step: number }) =>
  JSON.stringify([value.targets, value.direction, value.step]);
function ownsJog() {
  const jog = store.processState.engineering.jog;
  return !!(
    lease &&
    jog &&
    lease.expiresAt === jog.expiresAt &&
    lease.signature === signature(jog)
  );
}
function stop() {
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
  const owned = ownsJog();
  lease = undefined;
  if (owned) store.processAction({ type: 'jog-stop' });
}
function start(direction: CorrectionDirection) {
  stop();
  run(() => {
    if (store.processState.engineering.jog) throw new Error('其他入口正在点动，请先停止该操作');
    const command: Extract<EngineeringCommand, { type: 'jog' }> = {
      type: 'jog',
      targets: [props.unitId],
      direction,
      step: step.value,
    };
    const renew = () => {
      store.processAction(command);
      const jog = store.processState.engineering.jog;
      lease = jog ? { expiresAt: jog.expiresAt, signature: signature(jog) } : undefined;
    };
    renew();
    if (!lease) return;
    timer = setInterval(() => {
      if (!ownsJog()) {
        stop();
        return;
      }
      try {
        if (blockedReason.value) throw new Error(blockedReason.value);
        renew();
      } catch (error) {
        failedDirection.value = direction;
        message.value = correctionIssue.value ? '' : (error as Error).message;
        stop();
      }
    }, 400);
  }, direction);
}
function single(direction: CorrectionDirection) {
  stop();
  run(() => {
    store.startProcessCorrection(props.unitId, direction, step.value, store.demoOutcomes.correction);
  }, direction);
}
function keyStart(event: KeyboardEvent, direction: CorrectionDirection) {
  if (![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) start(direction);
}
function press(direction: CorrectionDirection) {
  if (jogMode.value) start(direction);
}
function tap(direction: CorrectionDirection) {
  if (!jogMode.value) single(direction);
}
function keyPress(event: KeyboardEvent, direction: CorrectionDirection) {
  if (jogMode.value) keyStart(event, direction);
}
watch(
  () => props.unitId,
  () => {
    stop();
    // A new target starts from the safest settings instead of inheriting coarse or jog mode.
    coarse.value = false;
    jogMode.value = false;
    message.value = '';
    failedDirection.value = undefined;
    jogReadback.value = '未点动';
  },
  { flush: 'sync' }
);
watch([blockedReason, coarse, jogMode], () => {
  stop();
  message.value = '';
}, { flush: 'sync' });
// Native details can expand below the fixed-height card. Reveal the opened content
// inside this column without scrolling the whole monitor or moving the direction pad.
function revealReadback(event: Event) {
  const details = event.target;
  const column = event.currentTarget;
  if (!(details instanceof HTMLDetailsElement) || !details.open || !(column instanceof HTMLElement)) return;
  const bounds = details.getBoundingClientRect();
  const viewport = column.getBoundingClientRect();
  const offset = Math.min(bounds.bottom - viewport.bottom, bounds.top - viewport.top);
  // HMI scales a fixed design canvas on smaller screens; scrollTop uses unscaled CSS pixels.
  const scale = viewport.height / column.offsetHeight || 1;
  if (offset > 0) column.scrollTop += offset / scale;
}
const hidden = () => {
  if (document.hidden) stop();
};
onMounted(() => {
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', hidden);
});
onBeforeUnmount(() => {
  stop();
  window.removeEventListener('pointerup', stop);
  window.removeEventListener('pointercancel', stop);
  window.removeEventListener('blur', stop);
  document.removeEventListener('visibilitychange', hidden);
});
</script>

<template>
  <section class="correction-panel" :class="{ 'is-ineligible': !actionEligible }" :aria-label='uiText("套色基础微调")'>
    <div class="correction-readout">
      <slot name="summary" />
      <p v-if="!actionEligible" class="correction-note">{{ uiText(ineligibleReason) }}</p>
      <p v-else-if="blockedReason" class="correction-alert" role="status">{{ uiText(blockedReason) }}</p>
      <p v-if="!blockedReason && correctionIssue" class="correction-alert" role="status">{{ uiText(correctionIssue) }}</p>
      <p v-if="!correctionIssue && message && message !== blockedReason" :class="message === submittedMessage ? 'correction-note' : 'correction-alert'" role="status">{{ uiText(message) }}</p>
      <p v-if="automatic?.reason" class="correction-note">{{ uiText(automatic.reason) }}</p>
    </div>
    <div class="correction-control">
      <h4 class="correction-caption">{{ uiText(actionEligible ? '方向微调' : '偏差参考') }}</h4>
    <div class="correction-pad" :class="{ 'is-jog': jogMode }">
      <svg class="pad-ring" viewBox="0 0 320 320" aria-hidden="true">
        <circle class="pad-disc" cx="160" cy="160" r="157" />
        <circle class="pad-track" cx="160" cy="160" r="153" />
        <path class="pad-guides" d="M160 1v5 M160 314v5 M1 160h5 M314 160h5" />
      </svg>
      <div class="pad-center"><slot name="center" /></div>
      <template v-if="actionEligible">
        <button
          v-for="[direction, label, area] in directions"
          :key="direction"
          class="pad-key jog-button"
          :class="`pad-${area}`"
          :disabled="!!blockedReason"
          :aria-label="uiText(`${label} ${jogMode ? '按住点动' : '单步'}`)"
          @click="tap(direction)"
          @pointerdown.prevent="press(direction)"
          @pointerleave="stop"
          @keydown="keyPress($event, direction)"
          @keyup="stop"
          @blur="stop"
        >
          <svg class="pad-sector" viewBox="0 0 320 160" aria-hidden="true">
            <defs>
              <linearGradient :id="`pad-face-${unitId}-${area}`" x1="0" y1="0" x2="0" y2="1">
                <stop class="sector-light" offset="0" />
                <stop class="sector-mid" offset="0.35" />
                <stop class="sector-shade" offset="1" />
              </linearGradient>
            </defs>
            <path class="sector-face" :style="{ fill: `url(#pad-face-${unitId}-${area})` }" d="M73 55 Q64 46 76 39 A147 147 0 0 1 244 39 Q256 46 247 55 L216 91 Q211 101 203 97 A76 76 0 0 0 117 97 Q109 101 104 91 Z" />
            <path class="sector-edge" d="M89 42 A138 138 0 0 1 231 42" />
            <path class="sector-inlay" d="M142 77 A85 85 0 0 1 178 77" />
          </svg>
          <span class="pad-key-label">
            <component :is="icons[area]" :size="18" aria-hidden="true" />
            <span>{{ uiText(label) }}</span>
          </span>
        </button>
      </template>
    </div>
      <div v-if="actionEligible" class="pad-mode">
        <span>{{ uiText(jogMode ? '按住点动' : '单步微调') }}</span>
        <strong>{{ uiText(step) }} <small>mm</small></strong>
      </div>
    </div>
    <div v-if="actionEligible" class="correction-settings" @toggle.capture="revealReadback">
      <h4 class="correction-caption">{{ uiText("修正设置") }}</h4>
      <RegistrationCorrectionReadback v-if="!hidePendingReadback" :unit-id="unitId" pending-only />
      <div class="setting">
        <span class="setting-label">{{ uiText("方向键") }}</span>
        <div class="segment-with-help">
          <div class="segment" role="group" :aria-label='uiText("方向键动作")'>
            <button :aria-pressed="!jogMode" :disabled="!!blockedReason" @click="jogMode = false">{{ uiText("单步") }}</button>
            <button :aria-pressed="jogMode" :disabled="!!blockedReason" :aria-label='uiText("按住点动")' @click="jogMode = true">{{ uiText("按住点动") }}</button>
          </div>
          <HelpPopover :title='uiText("点动")' help-label="说明" :aria-label='uiText("点动说明")' :context-key="unitId">
            <p>{{ uiText("松开、移出按键、失焦、离页或1.5秒未续期即停止点动；未知版修先核对，不自动重发。累计修正为模拟执行值，与实测偏差分开显示。") }}</p>
          </HelpPopover>
        </div>
      </div>
      <div class="setting">
        <span class="setting-label">{{ uiText("步长") }}</span>
        <div class="segment" role="group" :aria-label='uiText("修正步长")'>
          <button :aria-pressed="!coarse" :disabled="!!blockedReason" :aria-label="uiText(`细调 ${fineStep} mm`)" @click="coarse = false">{{ uiText("细调 ") }}<small>{{ uiText(fineStep) }}</small></button>
          <button :aria-pressed="coarse" :disabled="!!blockedReason" :aria-label="uiText(`粗调 ${coarseStep} mm`)" @click="coarse = true">{{ uiText("粗调 ") }}<small>{{ uiText(coarseStep) }}</small></button>
        </div>
      </div>
      <div class="setting">
        <span class="setting-label">{{ uiText("本组套色") }}</span>
        <div class="segment" role="group" :aria-label='uiText("套色控制方式")'>
          <button
            :aria-pressed="!automaticOn"
            :disabled="!!blockedReason"
            @click="
              stop();
              run(() => store.setProcessAutomatic(unitId, false));
            "
          >{{ uiText(" 手动 ") }}</button>
          <button
            :aria-pressed="automaticOn"
            :disabled="!!blockedReason"
            @click="
              stop();
              run(() => store.setProcessAutomatic(unitId, true));
            "
          >{{ uiText(" 自动 ") }}</button>
        </div>
      </div>
      <div class="jog-readback" role="status">
        <span>{{ uiText("点动读回（Mock）") }}<b>{{ uiText(jogStatus) }}</b></span>
        <span
          >{{ uiText("累计修正 纵 ") }}{{ uiText(cumulativeCorrection.vertical.toFixed(3)) }}{{ uiText(" / 横 ") }}{{ uiText(cumulativeCorrection.horizontal.toFixed(3)) }} mm</span
        >
      </div>
      <RegistrationCorrectionReadback :unit-id="unitId" hide-pending />
    </div>
    <div v-else class="correction-settings" @toggle.capture="revealReadback">
      <RegistrationCorrectionReadback v-if="!hidePendingReadback" :unit-id="unitId" pending-only />
      <RegistrationCorrectionReadback :unit-id="unitId" hide-pending />
    </div>
  </section>
</template>

<style scoped>
/* Three columns read left to right: measured state, the act of correcting, then settings. */
.correction-panel {
  position: relative;
  color: var(--ui-text);
  display: grid;
  grid-template-columns: minmax(200px, 1fr) minmax(220px, 1fr) minmax(340px, 1.35fr);
  gap: 16px;
  height: 100%;
  min-height: 0;
  align-items: stretch;
}
.correction-panel.is-ineligible {
  grid-template-columns: minmax(200px, 1fr) minmax(220px, 1fr) minmax(340px, 1.35fr);
}
.correction-readout,
.correction-settings {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.correction-settings {
  overflow-y: auto;
  scrollbar-gutter: stable;
  gap: 8px;
  padding-left: 16px;
  border-left: 1px solid var(--ui-border);
}
.correction-settings > * { flex-shrink: 0; }
.correction-readout { justify-content: flex-start; }
.correction-caption { margin: 0; color: var(--ui-muted); font-size: 16px; font-weight: 600; line-height: 24px; }
.correction-control { min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
/* The four native buttons are clipped to their visible SVG sectors. */
.correction-control .correction-pad { margin-block: auto; }
.correction-pad {
  position: relative;
  align-self: center;
  flex: 0 0 auto;
  width: min(100%, calc(100cqh - 104px));
  aspect-ratio: 1;
  isolation: isolate;
  border-radius: 50%;
  box-shadow: 0 8px 18px var(--ui-shadow);
}
.pad-ring { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.pad-disc { fill: var(--ui-surface); stroke: var(--ui-border); stroke-width: 1; }
.pad-track { fill: none; stroke: var(--ui-border); stroke-width: 1; }
.pad-guides { fill: none; stroke: var(--ui-accent); stroke-width: 3; }
.pad-center {
  position: absolute;
  inset: 27%;
  z-index: 2;
  display: grid;
  place-items: center;
  border: 1px solid var(--ui-border);
  border-radius: 50%;
  background: var(--ui-surface);
  box-shadow: inset 0 2px 8px var(--ui-shadow), 0 0 0 4px var(--ui-soft);
  overflow: hidden;
  pointer-events: none;
}
.pad-center :deep(svg) { width: 100%; height: 100%; }
/* Magnify only the centre's measured marks together, preserving their relative positions.
   The overview plots and all values/limits remain unchanged. */
.pad-center :deep(.tolerance-ring),
.pad-center :deep(.deviation-point),
.pad-center :deep(.point-guide) { transform-origin: 90px 90px; transform: scale(var(--deviation-zoom, 1)); }
.pad-center :deep(.tolerance-ring) { stroke-width: 1; stroke-dasharray: 2 2.5; }
.pad-center :deep(.deviation-point) { stroke-width: 2; }
.correction-panel .pad-key {
  --turn: 0deg;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 50%;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--ui-accent);
  transform-origin: 50% 100%;
  transform: rotate(var(--turn));
  clip-path: polygon(22.812% 34.375%, 22.212% 32.988%, 21.816% 31.641%, 21.626% 30.332%, 21.641% 29.062%, 21.860% 27.832%, 22.285% 26.641%, 22.915% 25.488%, 23.750% 24.375%, 23.750% 24.375%, 25.694% 21.812%, 27.700% 19.449%, 29.763% 17.293%, 31.879% 15.348%, 34.041% 13.620%, 36.244% 12.114%, 38.482% 10.832%, 40.750% 9.779%, 43.042% 8.958%, 45.351% 8.369%, 47.673% 8.015%, 50.000% 7.897%, 52.327% 8.015%, 54.649% 8.369%, 56.958% 8.958%, 59.250% 9.779%, 61.518% 10.832%, 63.756% 12.114%, 65.959% 13.620%, 68.121% 15.348%, 70.237% 17.293%, 72.300% 19.449%, 74.306% 21.812%, 76.250% 24.375%, 76.250% 24.375%, 77.085% 25.488%, 77.715% 26.641%, 78.140% 27.832%, 78.359% 29.062%, 78.374% 30.332%, 78.184% 31.641%, 77.788% 32.988%, 77.188% 34.375%, 67.500% 56.875%, 67.500% 56.875%, 67.095% 58.301%, 66.660% 59.453%, 66.196% 60.332%, 65.703% 60.938%, 65.181% 61.270%, 64.629% 61.328%, 64.048% 61.113%, 63.438% 60.625%, 63.438% 60.625%, 62.236% 59.081%, 60.991% 57.683%, 59.705% 56.438%, 58.385% 55.350%, 57.034% 54.422%, 55.658% 53.659%, 54.262% 53.062%, 52.850% 52.634%, 51.427% 52.377%, 50.000% 52.291%, 48.573% 52.377%, 47.150% 52.634%, 45.738% 53.062%, 44.342% 53.659%, 42.966% 54.422%, 41.615% 55.350%, 40.295% 56.438%, 39.009% 57.683%, 37.764% 59.081%, 36.562% 60.625%, 36.562% 60.625%, 35.952% 61.113%, 35.371% 61.328%, 34.819% 61.270%, 34.297% 60.938%, 33.804% 60.332%, 33.340% 59.453%, 32.905% 58.301%, 32.500% 56.875%, 22.812% 34.375%);
  font-size: 16px;
  font-weight: 700;
}
.correction-panel .pad-left { --turn: -90deg; }
.correction-panel .pad-right { --turn: 90deg; }
.correction-panel .pad-down { --turn: 180deg; }
.pad-sector { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.sector-light { stop-color: var(--ui-surface); }
.sector-mid { stop-color: color-mix(in srgb, var(--ui-surface) 55%, var(--ui-selected)); }
.sector-shade { stop-color: var(--ui-selected); }
.sector-inlay { fill: none; stroke: var(--ui-accent); stroke-width: 2; opacity: .55; stroke-linecap: round; }
.sector-face { fill: var(--ui-selected); stroke: var(--ui-border); stroke-width: 1; transition: fill .12s ease; }
.sector-edge { fill: none; stroke: var(--ui-surface); stroke-width: 2; opacity: .85; }
.pad-key-label {
  position: absolute;
  left: 50%;
  top: 32%;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 2px;
  transform: translate(-50%, -50%) rotate(calc(-1 * var(--turn)));
  line-height: 1.1;
  pointer-events: none;
}
.correction-panel .pad-key:not(:disabled):hover .sector-face { fill: var(--ui-soft) !important; stroke: var(--ui-accent); stroke-width: 2; }
.correction-panel .pad-key:not(:disabled):active { color: var(--ui-on-primary); }
.correction-panel .pad-key:not(:disabled):active .sector-face { fill: var(--ui-primary) !important; stroke: var(--ui-primary); }
/* An inset sector outline remains visible instead of being cut off by clip-path. */
.correction-panel .pad-key:focus-visible { outline: none; }
.correction-panel .pad-key:focus-visible .sector-face { stroke: var(--ui-accent); stroke-width: 5; }
.pad-mode { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; border-top: 1px solid var(--ui-border); padding-top: 10px; color: var(--ui-muted); font-size: 16px; }
.pad-mode strong { color: var(--ui-accent); font-size: 20px; font-variant-numeric: tabular-nums; }
.pad-mode small { font-size: 14px; font-weight: 400; color: var(--ui-muted); }
@media (prefers-reduced-motion: reduce) { .sector-face { transition: none; } }
.correction-note {
  margin: 0;
  color: var(--ui-muted);
  font-size: 16px;
  line-height: 1.5;
}
.correction-alert {
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--ui-warning-border);
  border-radius: 8px;
  background: var(--ui-warning-bg);
  color: var(--ui-warning);
  font-size: 16px;
  line-height: 1.45;
}
.setting {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  align-items: center;
  gap: 6px;
}
.setting-label {
  color: var(--ui-muted);
  font-size: 16px;
}
.segment {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  gap: 3px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: var(--ui-soft);
}
.correction-panel .segment button {
  min-height: 44px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ui-muted);
}
.correction-panel .segment button[aria-pressed='true'] {
  background: var(--ui-selected);
  color: var(--ui-accent);
  font-weight: 700;
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}
.segment small {
  font-size: 14px;
  font-weight: 400;
  color: var(--ui-muted);
}
.correction-panel button {
  min-height: 48px;
  padding: 8px 6px;
  white-space: nowrap;
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  background: var(--ui-soft);
  color: var(--ui-text);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
}
.correction-panel button:disabled {
  opacity: 0.45;
  cursor: default;
}
.segment-with-help {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
}

.correction-panel button:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
.jog-button {
  touch-action: none;
  user-select: none;
}
.correction-target {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ui-text);
}
.jog-readback {
  display: grid;
  gap: 4px;
  margin-top: 4px;
  padding: 12px 0 0;
  border-top: 1px solid var(--ui-border);
  font-size: 16px;
  line-height: 1.4;
}
.jog-readback span {
  color: var(--ui-muted);
}
.jog-readback b {
  margin-left: 6px;
  color: var(--ui-text);
}
/* Preview banners reduce height; retain every setting and its readback. */
@container (max-height: 380px) {
  .correction-settings { gap: 5px; }
  .correction-settings > .correction-caption { display: none; }
  .jog-readback { margin-top: 0; padding-top: 4px; gap: 0; }
}
</style>
