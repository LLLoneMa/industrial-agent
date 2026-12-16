<script setup lang="ts">
import { computed } from 'vue';
import { uiText } from '../../i18n/index';

import type { motionFeedback } from '../../domain/processDisplay';
import HmiNumberInput from '../ui/HmiNumberInput.vue';
const props = defineProps<{ controlReason: string; startReasons: Record<'low-speed' | 'linking' | 'running', string>; stopReason: string; pressReason: string; speedReason: string; pressEngaged: boolean; movement: ReturnType<typeof motionFeedback> }>();
const commonReason = computed(() => {
  const reason = props.startReasons['low-speed'];
  return reason && Object.values(props.startReasons).every(value => value === reason) && props.pressReason === reason ? reason : '';
});
const target = defineModel<number>('target', { required: true });
const emit = defineEmits<{ start: [stage: 'low-speed' | 'linking' | 'running']; press: []; speed: []; stop: [emergency: boolean] }>();
</script>
<template>
  <section class="production-controls hmi-element" tabindex="-1" :aria-label='uiText("运行控制")'>
    <header><h3>{{ uiText("运行控制") }}</h3><span>{{ uiText("按顺序操作") }}</span></header>
    <div class="production-control-body">
      <p v-if="commonReason" id="production-common-reason" class="control-block" role="status">{{ uiText(commonReason) }}</p>
      <ol class="production-action-steps" :aria-label='uiText("运行顺序")'>
        <li><span class="action-step-number">1</span><strong>{{ uiText("低速空转") }}</strong><button class="button primary" :disabled="!!startReasons['low-speed']" :aria-describedby="commonReason ? 'production-common-reason' : 'production-low-speed-reason'" @click="emit('start', 'low-speed')">{{ uiText("确认预警，低速空转") }}</button><p v-if="!commonReason && startReasons['low-speed']" id="production-low-speed-reason">{{ uiText(startReasons['low-speed']) }}</p></li>
        <li><span class="action-step-number">2</span><strong>{{ uiText("联动走料") }}</strong><button class="button" :disabled="!!startReasons['linking']" :aria-describedby="commonReason ? 'production-common-reason' : 'production-linking-reason'" @click="emit('start', 'linking')">{{ uiText("联动走料") }}</button><p v-if="!commonReason && startReasons['linking']" id="production-linking-reason">{{ uiText(startReasons['linking']) }}</p></li>
        <li><span class="action-step-number">3</span><strong>{{ uiText("压辊与锁标") }}</strong><button class="button" :disabled="!!pressReason" :aria-describedby="commonReason ? 'production-common-reason' : 'production-press-reason'" @click="emit('press')">{{ uiText(pressEngaged ? '撤出压辊' : '投入压辊') }}</button><p v-if="pressReason && !commonReason" id="production-press-reason">{{ uiText(pressReason) }}</p><p v-else-if="!pressReason">{{ uiText("投入后完成参与组锁标，再升速；待办入口见左侧检查项。") }}</p></li>
        <li><span class="action-step-number">4</span><strong>{{ uiText("升速") }}</strong><button class="button" :disabled="!!startReasons['running']" :aria-describedby="commonReason ? 'production-common-reason' : 'production-running-reason'" @click="emit('start', 'running')">{{ uiText("升速至稳态") }}</button><p v-if="!commonReason && startReasons['running']" id="production-running-reason">{{ uiText(startReasons['running']) }}</p></li>
      </ol>
      <p v-if="controlReason && !commonReason" class="control-block" role="status">{{ uiText(controlReason) }}</p>
      <details class="production-speed" :open="!speedReason"><summary>{{ uiText("运行调速 ") }}<span v-if="speedReason">{{ uiText("联动走料后可用") }}</span></summary>
        <label for="production-speed-target">{{ uiText("调速目标 ") }}<span>m/min</span></label>
        <div class="speed-controls"><HmiNumberInput id="production-speed-target" v-model="target" :label="uiText('调速目标')" :disabled="!!speedReason" aria-describedby="production-speed-help" /><button class="button" :disabled="!!speedReason" @click="emit('speed')">{{ uiText("调整运行速度") }}</button></div>
        <p id="production-speed-help">{{ uiText(speedReason || '按配方加减速时间调整，升速条件会重新检查。') }}</p>
      </details>
      <p v-if="movement.remaining !== undefined" class="motion-remaining">{{ uiText("运动斜坡剩余 ") }}{{ uiText(movement.remaining) }} s</p>
    </div>
    <footer class="stop-controls" :aria-label='uiText("停止控制")'>
      <button class="button" :disabled="!!stopReason" :title="uiText(stopReason)" @click="emit('stop', false)">{{ uiText("按停止时间减速") }}</button>
      <button class="button emergency-stop" :disabled="!!stopReason" :title="uiText(stopReason)" @click="emit('stop', true)">{{ uiText("模拟急停减速") }}</button>
    </footer>
  </section>
</template>
<style scoped>
.production-controls { display: flex; flex-direction: column; min-height: 0; overflow: hidden; color: var(--ui-text); padding: 18px; border: 1px solid var(--ui-border); border-radius: 12px; background: var(--ui-panel); }
.production-controls header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; }
.production-controls h3 { margin: 0; font-size: 22px; }
.production-controls header span { font-size: 16px; color: var(--ui-muted); }
.production-control-body { flex: 1; min-height: 0; overflow: auto; padding-right: 4px; }
.production-action-steps { display: grid; gap: 2px; padding: 0; margin: 0; list-style: none; }
.production-action-steps li { display: grid; grid-template-columns: 28px minmax(100px, 1fr) minmax(210px, 1.5fr); align-items: center; gap: 8px 12px; padding: 2px 0; }
.action-step-number { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--ui-selected); color: var(--ui-accent); font-size: 16px; font-weight: 600; }
.production-action-steps strong { font-size: 18px; font-weight: 500; }
.production-action-steps p { grid-column: 2 / -1; }
.production-controls p { margin: 0; font-size: 16px; color: var(--ui-muted); line-height: 1.5; }
.production-controls .button { min-height: 48px; padding: 8px 12px; white-space: normal; }
.production-controls .control-block { padding: 8px 12px; margin-top: 8px; color: var(--ui-warning); background: var(--ui-warning-bg); }
.production-speed { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--ui-border); }
.production-speed summary { cursor: pointer; min-height: 48px; padding: 12px 0; font-size: 18px; }
.production-speed summary span { margin-left: 12px; color: var(--ui-muted); font-size: 16px; }
.production-speed label { display: block; font-size: 18px; margin-bottom: 8px; }
.production-speed label span { color: var(--ui-muted); font-size: 16px; }
.speed-controls { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.speed-controls input { min-width: 0; width: 100%; margin: 0; }
.production-speed p { margin-top: 8px; }
.stop-controls { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; flex: 0 0 auto; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--ui-border); }
.stop-controls .emergency-stop { color: var(--ui-warning); border-color: var(--ui-warning-border); background: var(--ui-warning-bg); }
.motion-remaining { margin-top: 8px !important; }
</style>
