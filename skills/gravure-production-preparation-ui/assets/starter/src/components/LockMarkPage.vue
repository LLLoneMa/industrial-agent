<script setup lang="ts">
import { uiText, dateLocale } from '../i18n/index';

import PageReturnButton from './PageReturnButton.vue';
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWorkbench } from '../stores/workbench';
import { usePersonalDraft } from '../composables/usePersonalDraft';
import { jointSignal } from '../domain/jointSignal';
import JointSignalStatus from './lock/JointSignalStatus.vue';
import { recipeProcess, selectedSignalFrame } from '../domain/processEngineering';
import type { DetectionWindow } from '../domain/process';
import { pageClosePath } from '../navigation';
import LockSignalCanvas from './LockSignalCanvas.vue';
import { ElInput, ElRadio, ElTable, ElTableColumn } from 'element-plus';
const props = defineProps<{ embedded?: boolean; target?: string; readOnly?: boolean }>();
const store = useWorkbench(),
  route = useRoute(),
  router = useRouter();
const units = computed(() => store.snapshot.units);
const id = computed(() =>
  props.target ?? (units.value.some((u) => u.id === route.query.object)
    ? String(route.query.object)
    : (store.processState.appliedRecipe?.units[0] ?? 'PU1'))
);
const recipe = computed(() => store.processState.appliedRecipe!);
const first = computed(() => recipeProcess(recipe.value).reference);
const ordered = computed(() =>
  [...recipe.value.units].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))
);
const previous = computed(() => ordered.value[ordered.value.indexOf(id.value) - 1]);
const participating = computed(() => ordered.value.includes(id.value));
const channels = computed(() => store.processState.engineering.channels[id.value]);
const joint = computed(() => jointSignal(channels.value?.upper, channels.value?.lower, effective.value, recipeProcess(recipe.value).units[id.value]));
const frame = computed(() => selectedSignalFrame(store.processState, id.value));
const effective = computed(() => store.processState.windows.find((w) => w.unitId === id.value));
const lock = computed(() => store.processState.locks.find((l) => l.unitId === id.value));
const draft = ref<DetectionWindow>();
type WindowField = 'x' | 'width' | 'y' | 'height';
// Keep uncommitted text independent of the live signal render cycle.
const numericByUnit = usePersonalDraft<Record<string, Partial<Record<WindowField, string>>>>(
  'window-raw',
  () => ({})
);
const numericInputs = computed({
  get: () => numericByUnit.value[id.value] ?? (numericByUnit.value[id.value] = {}),
  set: (value) => {
    numericByUnit.value[id.value] = value;
  },
});
const numericError = ref('');
function windowValue(key: WindowField) {
  const w = draft.value;
  return w ? Number((key === 'y' ? 100 - w.y * 200 : w[key] * (key === 'height' ? 200 : 1199)).toFixed(2)) : '';
}
const dirty = ref(false),
  message = ref(''),
  offset = ref(0),
  span = ref(1),
  stable = ref(false),
  held = ref<number[]>([]),
  heldLower = ref<number[]>([]),
  displayAt = ref(0);
const frozen = computed(() => !!store.processState.engineering.views[id.value]?.frozen);
const paused = ref<Record<string, boolean>>(
  Object.fromEntries(units.value.map((u) => [u.id, store.process.isSignalPaused(u.id)]))
);
const canEdit = computed(() => !props.readOnly && store.identity.active && !store.preview && !store.pending && !store.unresolved && participating.value);
const samples = computed(() =>
  stable.value
    ? held.value
    : frozen.value
      ? (store.processState.engineering.views[id.value]?.frozenSamples ?? [])
      : (channels.value?.upper?.samples ?? [])
);
const lowerSamples = computed(() => stable.value ? heldLower.value : frozen.value
  ? (store.processState.engineering.views[id.value]?.frozenLowerSamples ?? []) : (channels.value?.lower?.samples ?? []));
const signalValid = computed(
  () =>
    store.snapshot.quality === 'valid' &&
    frame.value?.quality === 'valid' &&
    !frame.value?.recovering &&
    !frame.value?.fault &&
    !!frame.value?.samples.length
);
const applyBlockedReason = computed(() => {
  if (numericError.value) return numericError.value;
  if (!participating.value) return '当前色组未参与印刷，不能应用检测窗。';
  if (!canEdit.value) return '当前身份或配置状态不允许应用检测窗。';
  if (lock.value?.status === 'searching') return '正在搜索，请等待结果后再应用草稿。';
  if (lock.value?.status === 'unknown') return '搜索结果未知，请先核对结果后再应用草稿。';
  if (store.snapshot.quality !== 'valid') return '连接或数据无效，恢复后再应用。';
  if (!signalValid.value) return `${joint.value.reason || '检测信号无效'}；恢复实时有效信号后再应用。`;
  if (frozen.value) return '曲线已冻结，点击“恢复实时”后再应用。';
  if (stable.value) return '正在调整检测窗，结束拖动或微调后再应用。';
  return '';
});
const draftStatus = computed(() => dirty.value
  ? effective.value ? '草稿未应用，当前识别仍使用原有效窗。' : '草稿未应用，尚无有效检测窗。'
  : effective.value ? '联合检测窗无待应用修改。' : '尚无有效检测窗，请先新建检测窗。');
const referenceValid = computed(() => {
  const f = selectedSignalFrame(store.processState, first.value);
  return (
    f?.quality === 'valid' && f.jointValid !== false && !f.recovering && !f.fault && !!f.samples.length);
});
const quality = computed(() =>
  store.snapshot.quality !== 'valid'
    ? '连接中断'
    : frame.value?.fault || !frame.value?.samples.length
      ? '信号无效'
      : frame.value?.recovering
        ? '恢复中（等待连续第 2 帧）'
        : {
            valid: '实时',
            stale: '信号中断／过期',
            weak: '弱信号',
            incomplete: '不完整',
            invalid: '无效',
          }[frame.value?.quality ?? 'invalid']
);
const searchReason = computed(() => !canEdit.value ? '当前身份或配置状态不允许搜索'
  : !effective.value ? '先新建检测窗，框选要识别的色标并应用草稿。'
  : !signalValid.value ? '检测信号无效，请检查光眼与采样。'
  : !store.snapshot.running ? '当前已停止：可设置检测窗，联动走料后再搜索。'
  : lock.value?.status === 'searching' ? '正在搜索，请等待候选结果。'
  : lock.value?.status === 'candidate' ? '已有候选，请核对色标后确认锁定。'
  : lock.value?.status === 'locked' ? '本组已锁定。'
  : lock.value?.status === 'unknown' ? '上次搜索结果未知，请先核对结果。' : '');
function attempt(fn: () => unknown) {
  try {
    fn();
    message.value = '';
    return true;
  } catch (e) {
    message.value = (e as Error).message;
    return false;
  }
}
function edit(w: DetectionWindow) {
  if (!canEdit.value) return;
  if (attempt(() => store.editProcessWindow(w))) {
    numericInputs.value = {};
    numericError.value = '';
    draft.value = { ...w, applied: false };
    dirty.value = true;
  }
}
function create() {
  edit({
    ...store.process.draftWindow(id.value),
    x: offset.value + span.value * 0.2,
    y: 0.08,
    width: span.value * 0.6,
    height: 0.84,
  });
}
function apply() {
  if (!commitNumeric()) return false;
  if (applyBlockedReason.value) {
    message.value = applyBlockedReason.value;
    return false;
  }
  const ok = attempt(() => store.applyProcessWindow(id.value));
  if (ok) {
    dirty.value = false;
    draft.value = effective.value ? { ...effective.value } : undefined;
  }
  return ok;
}
function cancel() {
  if (attempt(() => store.cancelProcessWindow(id.value))) {
    numericInputs.value = {};
    numericError.value = '';
    dirty.value = false;
    draft.value = effective.value ? { ...effective.value } : undefined;
  }
}
function steady(active: boolean) {
  if (active && !stable.value) {
    held.value = [...samples.value];
    heldLower.value = [...lowerSamples.value];
    displayAt.value = frozen.value ? (store.processState.engineering.views[id.value]?.frozenAt ?? 0) : (frame.value?.startedAt ?? 0);
  }
  stable.value = active;
}
function freeze() {
  if (!frozen.value) {
    held.value = [...samples.value];
    heldLower.value = [...lowerSamples.value];
    displayAt.value = frame.value?.startedAt ?? 0;
  }
  attempt(() => store.freezeProcessWindow(id.value, !frozen.value));
}
function zoom(factor: number) {
  span.value = Math.max(0.05, Math.min(1, span.value * factor));
  offset.value = Math.min(offset.value, 1 - span.value);
}
function center() {
  const a = samples.value;
  const peak = a.reduce(
    (best, value, index) => (Math.abs(value) > Math.abs(a[best]) ? index : best),
    0
  );
  offset.value = Math.max(
    0,
    Math.min(1 - span.value, peak / Math.max(1, a.length - 1) - span.value / 2)
  );
}
function pan(delta: number) {
  offset.value = Math.max(0, Math.min(1 - span.value, offset.value + delta * span.value));
}
let timer: ReturnType<typeof setInterval> | undefined;
function nudge(direction: number) {
  if (!draft.value) return;
  const w = draft.value;
  edit({ ...w, x: Math.max(0, Math.min(1 - w.width, w.x + direction / 1199)) });
}
function startNudge(e: PointerEvent, direction: number) {
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  stop();
  steady(true);
  nudge(direction);
  timer = setInterval(() => nudge(direction), 100);
}
function stop() {
  if (timer) clearInterval(timer);
  timer = undefined;
  steady(false);
}
function inputNumeric(key: WindowField, text: string) {
  numericInputs.value[key] = text;
  numericError.value = '';
  dirty.value = true;
}
function commitNumeric() {
  if (!Object.keys(numericInputs.value).length) return !numericError.value;
  if (!draft.value || !canEdit.value) return false;
  const window = { ...draft.value };
  for (const [key, text] of Object.entries(numericInputs.value) as [WindowField, string][]) {
    const value = Number(text);
    if (!text.trim() || !Number.isFinite(value)) {
      numericError.value = '检测窗数值不能为空，且必须为有效数字；请修正或取消草稿。';
      return false;
    }
    window[key] = key === 'y' ? (100 - value) / 200 : key === 'height' ? value / 200 : value / 1199;
  }
  if (!attempt(() => store.editProcessWindow(window))) {
    numericError.value = `${message.value}；请修正或取消草稿。`;
    return false;
  }
  draft.value = { ...window, applied: false };
  numericInputs.value = {};
  numericError.value = '';
  dirty.value = true;
  return true;
}
const confirmation = ref<HTMLDialogElement>();
const leaving = ref(false),
  deleting = ref(false);
watch([leaving, deleting], async ([a, b]) => {
  await nextTick();
  if (a || b) confirmation.value?.showModal();
  else confirmation.value?.close();
});
let resolveLeave: ((value: boolean) => void) | undefined;
function requestLeave(): Promise<boolean> {
  if (!store.identity.active || props.readOnly || !dirty.value) return Promise.resolve(true);
  if (resolveLeave) return Promise.resolve(false);
  stop();
  leaving.value = true;
  return new Promise<boolean>((resolve) => {
    resolveLeave = resolve;
  });
}
defineExpose({ requestLeave });
const removeGuard = router.beforeEach((to, from) => {
  if (to.fullPath !== from.fullPath) return requestLeave();
});
function decide(choice: 'apply' | 'discard' | 'stay') {
  if (choice === 'apply' && !apply()) return;
  if (choice === 'discard') cancel();
  if (choice === 'discard' && dirty.value) return;
  leaving.value = false;
  resolveLeave?.(choice !== 'stay');
  resolveLeave = undefined;
}
function beforeUnload(e: BeforeUnloadEvent) {
  // Persist valid pending text as a draft, never as an effective window.
  if (Object.keys(numericInputs.value).length) commitNumeric();
  if (dirty.value) {
    e.preventDefault();
    e.returnValue = '';
  }
}
function visibility() {
  if (document.hidden) stop();
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', visibility);
});
watch(
  id,
  () => {
    stop();
    numericError.value = '';
    const savedDraft = store.processState.windowDrafts.find(
      (w) => w.unitId === id.value && !w.applied
    );
    dirty.value = !!savedDraft|| Object.keys(numericInputs.value).length > 0;
    draft.value = savedDraft
      ? { ...savedDraft }
      : effective.value
        ? { ...effective.value }
        : undefined;
    offset.value = 0;
    span.value = 1;
    message.value = '';
  },
  { immediate: true }
);
watch(
  () => store.identity.active,
  (active) => {
    if (!active) stop();
  }
);
onBeforeUnmount(() => {
  stop();
  removeGuard();
  resolveLeave?.(false);
  window.removeEventListener('beforeunload', beforeUnload);
  window.removeEventListener('blur', stop);
  document.removeEventListener('visibilitychange', visibility);
});
const markers = computed(() => {
  const chosen = store.processState.engineering.candidates[id.value]?.find((c ) => c.id === store.processState.engineering.selectedCandidates[id.value]);
  if (!chosen) return [];
  return [
    { name: '上路参考标记', position: chosen.position, color: '#eb8855' },
    { name: '下路参考标记', position: chosen.lowerPosition!, color: '#54cce5' },
  ];
});
const status = (unitId: string) => {
  if (!ordered.value.includes(unitId)) return '未参与';
  const signal = selectedSignalFrame(store.processState, unitId);
  if (signal && signal.jointValid === false) return unitId === first.value ? '首色·信号异常' : '信号异常';
  if (unitId === first.value) return '首色';
  return store.processState.locks.find((l) => l.unitId === unitId)?.status === 'locked'
    ? '已锁定'
    : store.processState.windows.some((w) => w.unitId === unitId)
      ? '已设窗'
      : '未设窗';
};
const lockLabel = computed(
  () =>
    ({
      idle: '未搜索',
      searching: '搜索中',
      candidate: '请选择并确认候选',
      locked: '已锁定',
      unknown: '结果待核对',
      'no-result': '未识别',
      cancelled: '已取消',
    })[lock.value?.status ?? 'no-result']
);
function deviation(target: string | undefined, horizontal = false) {
  if (
    !target ||
    !effective.value ||
    !signalValid.value ||
    !joint.value.valid ||
    id.value === target
  )
    return '—';
  const value = store.processDeviation(id.value, target, horizontal);
  return value === null ? '—' : `${value.toFixed(3)} mm`;
}
function removeWindow() {
  if (attempt(() => store.deleteProcessWindow(id.value))) {
    numericInputs.value = {};
    numericError.value = '';
    draft.value = undefined;
    dirty.value = false;
    deleting.value = false;
  }
}
const returnPath = computed(() => pageClosePath(route));
const returnLabel = computed(() =>
  route.query.alarmId ? '返回来源页面' :
  /^\/engineering(?:\?|$)/.test(returnPath.value)
    ? '返回工艺调试'
    : /^\/preparation(?:\?|$)/.test(returnPath.value)
      ? '返回生产准备'
      : /^\/registration(?:\?|$)/.test(returnPath.value)
        ? '返回套准监测'
        : '返回整机'
);
function back() {
  router.push(returnPath.value);
}
</script>
<template>
  <section class="lock-page">
    <header v-if="!props.embedded" class="lock-heading">
      <div>
        <small>LOCK MARK / SIGNAL WORKBENCH</small>
        <h2>{{ uiText(id === first || !participating ? '检测信号' : '锁定标记') }} · {{ uiText(id) }}</h2>
      </div>
      <PageReturnButton :label="returnLabel" @click="back" />
    </header>
    <p v-if="target">{{ uiText('锁标目标：') }}{{ uiText(target) }}</p>
    <nav v-else class="lock-units" :aria-label="uiText('印刷色组')">
      <button
        v-for="u in units"
        :key="u.id"
        class="button"
        :class="{ active: u.id === id }"
        :aria-pressed="u.id === id"
        @click="
          router.push({
            path: props.embedded ? route.path : '/lock',
            query: { ...route.query, object: u.id },
          })
        "
      >
        <i :style="{ background: u.color }" />{{ uiText(u.id) }} <small>{{ uiText(status(u.id)) }}</small><small v-if="store.processState.windowDrafts.some((w) => w.unitId === u.id && !w.applied)"
          class="draft-badge">{{ uiText('草稿') }}</small>
      </button>
    </nav>
    <p v-if="message" role="alert" class="lock-message">{{ uiText(message) }}</p>
    <div class="lock-grid">
      <section class="card lock-wave">
        <header>
          <h3>{{ uiText(id) }}{{ uiText(' · 双光眼联合曲线') }}</h3>
          <span>{{ uiText(frame?.samples.length ?? 0) }}{{ uiText(' 点 · ') }}{{ uiText(quality) }} · 500 ms</span>
        </header>
        <LockSignalCanvas
          :key="id"
          :unit-id="id"
          :dirty="dirty"
          :samples="samples"
          :lower-samples="lowerSamples"
          :window="draft"
          :effective="effective"
          :offset="offset"
          :span="span"
          :editable="canEdit"
          :markers="markers"
          @pan="offset = $event"
          @edit="edit"
          @stable="steady"
        />
        <p class="muted">
          {{ uiText(stable ? '编辑稳帧' : frozen ? '手动冻结' : '实时画面') }}{{ uiText(' · 最新帧 ') }}{{ uiText(frame?.sequence ?? 0) }}{{ uiText(' · 最新采样 ') }}{{ uiText(frame ? new Date(frame.startedAt).toLocaleTimeString(dateLocale(), { hour12: false }) : '—') }}{{ uiText(' · 显示 ') }}{{
            uiText((
              stable
                ? displayAt
                : frozen
                  ? store.processState.engineering.views[id]?.frozenAt
                  : frame?.startedAt
            )
              ? new Date(
                  (stable
                    ? displayAt
                    : frozen
                      ? store.processState.engineering.views[id]?.frozenAt
                      : frame?.startedAt)!
                ).toLocaleTimeString(dateLocale(), { hour12: false })
              : '—')
          }}
        </p>
        <p v-if="!referenceValid" role="status">{{ uiText(' 首色 ') }}{{ uiText(first) }}{{ uiText(' 信号失效，参考身份保持不变；依赖首色的偏差暂不可用。 ') }}</p>
        <section class="window-commands" :aria-label="uiText('联合检测窗操作')">
        <button class="button" :class="{ primary: !effective }" :disabled="!canEdit" @click="create">
          {{ uiText(effective ? '新建替换检测窗' : '新建检测窗') }}
        </button>
        <div class="lock-actions">
          <button class="button" :disabled="!canEdit" @click="freeze">{{ uiText(frozen ? '恢复实时' : '冻结曲线') }}</button
          ><button class="button" :disabled="!effective || !canEdit" @click="deleting = true">{{ uiText(' 删除检测窗 ') }}</button>
        </div>
        <div class="lock-actions">
          <button
            class="button primary"
            :disabled="!dirty || !!applyBlockedReason"
            @click="apply"
          >{{ uiText(' 应用草稿') }}</button
          ><button class="button" :disabled="!dirty" @click="cancel">{{ uiText('取消草稿') }}</button>
        </div>
        <p role="status" :aria-label="uiText('检测窗草稿状态')">
          {{ uiText(draftStatus) }}<span v-if="dirty && applyBlockedReason"> {{ uiText(applyBlockedReason) }}</span>
        </p>
        </section>
        <section class="lock-tools">
          <div>
            <h3>{{ uiText('检测窗微调') }}</h3>
            <div class="lock-actions">
              <button
                v-for="[d, name] in [
                  [-1, '左移 1 点'],
                  [1, '右移 1 点'],
                ] as const"
                :key="d"
                class="button"
                :disabled="!draft || !canEdit"
                @pointerdown.prevent="startNudge($event, d)"
                @pointerup="stop"
                @pointercancel="stop"
                @pointerleave="stop"
                @lostpointercapture="stop"
                @click="$event.detail === 0 && nudge(d)"
              >
                {{ uiText(name) }}
              </button>
            </div>
          </div>
          <div>
            <h3>{{ uiText('曲线视图') }}</h3>
            <div class="lock-actions">
              <button class="button" @click="zoom(0.5)">{{ uiText('放大') }}</button
              ><button class="button" @click="zoom(2)">{{ uiText('缩小') }}</button
              ><button class="button" @click="pan(-0.2)">{{ uiText('左移') }}</button
              ><button class="button" @click="pan(0.2)">{{ uiText('右移') }}</button
              ><button class="button" @click="center">{{ uiText('自动居中（仅视口）') }}</button
              ><button
                class="button"
                @click="
                  offset = 0;
                  span = 1;
                "
              >{{ uiText(' 重置视图 ') }}</button>
            </div>
          </div>
          <div v-if="draft" class="window-fields hmi-element">
            <label
              v-for="[key, name] in [
                ['x', '起点 / 点'],
                ['width', '宽度 / 点'],
                ['y', '上边界 / 幅值'],
                ['height', '跨度 / 幅值'],
              ] as const"
              :key="key"
              >{{ uiText(name)
              }}<ElInput
                :disabled="!canEdit"
                :model-value="String(numericInputs[key] ?? windowValue(key))"
                inputmode="none"
                data-inputmode="num"
                data-hmi-keyboard
                :aria-invalid="!!numericError && key in numericInputs"
                @update:model-value="inputNumeric(key, $event)"
                @change="commitNumeric"
            /></label>
          </div>
        </section>
      </section>
      <aside class="card lock-controls">
        <div class="lock-controls-body hmi-element">
        <h3>{{ uiText(id === first ? '首色／基准色' : `${id} 标记识别`) }}</h3>
        <p>
          {{ uiText(participating ? `首色 ${first} · 前色 ${previous ?? '无'}` : '当前单元未参与印刷') }}
        </p>
        <JointSignalStatus :result="joint" />
        <p>{{ uiText(effective ? lockLabel : '尚无有效检测窗') }} · {{ uiText(lock?.reason) }}</p>
        <ElTable role="table" :data="[
              { name: uiText('首色 ' + first), unit: first },
              { name: uiText('前色 ' + (previous ?? '—')), unit: previous },
            ]"
            :aria-label="uiText('套色偏差')">
          <ElTableColumn :label="uiText('参考')"><template #default="{ row }"><span role="rowheader">{{ row.name }}</span></template></ElTableColumn>
          <ElTableColumn :label="uiText('纵向偏差')"><template #default="{ row }">{{ uiText(deviation(row.unit)) }}</template></ElTableColumn>
          <ElTableColumn :label="uiText('横向偏差')"><template #default="{ row }">{{ uiText(deviation(row.unit, true)) }}</template></ElTableColumn>
        </ElTable>
        <p class="muted">
          {{
            uiText(id === first
              ? '首色不计算相对自身的套色偏差。'
              : '联合识别与工艺偏差分别判断；上下峰间距不代表套准偏差。')
          }}
        </p>
        <template v-if="id !== first && participating">
          <p v-if="lock?.status !== 'locked'" role="status" class="muted">{{ uiText(searchReason || '检测窗与信号已就绪，下一步搜索色标，再核对并确认锁定。') }}</p>
          <ElRadio v-for="c in lock?.status === 'candidate'
                ? (store.processState.engineering.candidates[id] ?? [])
                : []"
              :key="c.id"
              :disabled="!canEdit"
              :name="'lock-candidate-' + id"
              :model-value="store.processState.engineering.selectedCandidates[id]"
              :value="c.id"
              @change="
                attempt(() => store.processAction({ type: 'candidate', unitId: id, id: c.id }))
              "
            >{{ uiText('联合候选：上 ') }}{{ uiText(Math.round(c.position * 1199)) }}{{ uiText(' / 下 ') }}{{ uiText(Math.round((c.lowerPosition ?? 0) * 1199)) }}{{ uiText(' 点') }}</ElRadio
          >
        </template>
        </div>
        <footer v-if="id !== first && participating" class="lock-controls-footer" :aria-label="uiText('标记识别操作')"
        >
          <button v-if="!store.snapshot.running && !props.embedded" class="button" @click="router.push('/preparation?section=production')">{{ uiText('返回启动与运行') }}</button>
          <div v-if="lock?.status !== 'locked'" class="lock-actions">
          <button
            class="button"
            :disabled="!!searchReason"
            @click="attempt(() => store.startProcessLockSearch(id))"
          >{{ uiText(' 搜索色标 ') }}</button>
          <button
            class="button"
            :disabled="!canEdit || !store.snapshot.running || lock?.status !== 'candidate'"
            @click="attempt(() => store.confirmProcessLock(id))"
          >{{ uiText(' 确认锁定') }}</button></div>
          <button
            class="button"
            v-if="lock?.status === 'unknown'"
            @click="attempt(() => store.reconcileProcessLock(id))"
          >{{ uiText(' 核对搜索结果') }}</button
          ><button
            class="button"
            v-if="lock && ['candidate', 'locked'].includes(lock.status)"
            :disabled="!canEdit"
            @click="attempt(() => store.processAction({ type: 'unlock', unitId: id }))"
          >{{ uiText(' 解除锁定／放弃候选 ') }}</button>
        </footer>
      </aside>
    </div>
    <details>
      <summary>{{ uiText('演示信号场景') }}</summary>
      <p>{{ uiText('Mock 配对：同一采集周期、零安装相位补偿、位置容差 2 采样点；真实设备参数待核实。') }}</p>
      <button
        class="button"
        @click="
          paused[id] = !paused[id];
          store.process.setSignalPaused(id, paused[id]);
        "
      >
        {{ uiText(paused[id] ? '恢复采样' : '暂停采样（2 秒判中断）') }}</button
      ><span>{{ uiText('恢复后需连续 2 帧有效采样；演示参数不代表设备标准。') }}</span>
    </details>
    <dialog
      ref="confirmation"
      class="card lock-confirm hmi-dialog"
      @cancel.prevent="leaving ? decide('stay') : (deleting = false)"
      :aria-label="uiText(leaving ? '未应用检测窗草稿' : '删除检测窗')"
    >
      <header class="hmi-dialog-header"><h3>{{ uiText(leaving ? '检测窗草稿尚未应用' : `删除 ${id} 的有效检测窗？`) }}</h3><PageReturnButton label="关闭检测窗确认" @click="leaving ? decide('stay') : (deleting = false)" /></header>
      <div class="hmi-dialog-body">
        <p>{{ uiText(leaving ? '切换色组或离页前，请选择如何处理。' : '识别与锁定结果将失效，物理偏差不会归零。') }}</p>
        <p v-if="leaving && applyBlockedReason" role="status">{{ uiText(applyBlockedReason) }}</p>
        <p v-if="message" role="alert">{{ uiText(message) }}</p>
      </div>
      <footer class="hmi-dialog-footer">
        <template v-if="leaving">
          <button class="button" autofocus @click="decide('stay')">{{ uiText('继续编辑') }}</button>
          <button class="button" @click="decide('discard')">{{ uiText('放弃并离开') }}</button>
          <button class="button primary" :disabled="!!applyBlockedReason" @click="decide('apply')">{{ uiText('应用后离开') }}</button>
        </template>
        <template v-else>
          <button class="button" @click="deleting = false">{{ uiText('取消') }}</button>
          <button class="button primary" @click="removeWindow">{{ uiText('确认删除') }}</button>
        </template>
      </footer>
    </dialog>
  </section>
</template>
<style scoped>
.draft-badge { padding: 2px 5px; border: 1px solid currentColor; border-radius: 4px; color: var(--ui-accent); white-space: nowrap; }
.lock-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  container-type: inline-size;
  width: 100%;
  min-width: 0;
  padding-bottom: 24px;
}
.lock-heading,
.lock-wave header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.lock-heading h2 {
  margin: 8px 0;
}
.lock-heading small {
  letter-spacing: 2px;
  color: var(--ui-muted);
}
.lock-units {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  padding: 14px;
  background: var(--ui-soft);
  border: 1px solid var(--ui-border);
  border-radius: 12px;
}
.lock-units button {
  display: flex;
  gap: 8px;
  align-items: center;
}
.lock-units i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.lock-units .active {
  border-color: var(--ui-accent);
  box-shadow: inset 0 -3px var(--ui-accent);
}
.lock-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 370px;
  gap: 20px;
}
.lock-wave,
.lock-controls,
.lock-tools {
  padding: 20px;
  min-width: 0;
}
.lock-wave header {
  margin-bottom: 18px;
}
.lock-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lock-controls-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.lock-controls-body > * { flex-shrink: 0; }
.lock-controls-footer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
  padding-top: 10px;
  border-top: 1px solid var(--ui-border);
}
.lock-controls label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.lock-controls input[type='radio'] {
  width: 18px;
  height: 18px;
  min-height: 18px;
  margin: 0;
}
.lock-controls .button {
  min-height: 34px;
  padding: 8px 12px;
}
.lock-controls p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}
.lock-controls table {
  width: 100%;
  font-size: 13px;
  border-collapse: collapse;
}
.lock-controls th,
.lock-controls td {
  padding: 9px 5px;
  border-bottom: 1px solid var(--ui-border);
}
.window-commands { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.window-commands > .lock-actions { display: contents; }
.window-commands > .button, .window-commands .lock-actions > .button { flex: 1; }
.window-commands > p { width: 100%; margin: 0; font-size: 16px; }
.lock-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.lock-actions button {
  flex: 1;
  white-space: nowrap;
}
.lock-tools {
  padding: 16px 0 0;
  border-top: 1px solid var(--ui-border);
  display: flex;
  gap: 28px;
  flex-wrap: wrap;
  align-items: start;
}
.lock-tools h3 {
  margin-bottom: 12px;
}
.window-fields {
  display: flex;
  gap: 10px;
}
.window-fields label {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
}
.window-fields input {
  width: 95px;
}
.lock-message {
  color: var(--ui-warning);
}
@media (min-width: 1100px) {
  .lock-page { gap: 8px; padding-bottom: 8px; }
  .lock-wave, .lock-controls { padding: 14px; }
  .lock-wave header { margin-bottom: 10px; }
  .lock-page h3 { margin: 0 0 8px; }
  .lock-wave :deep(.signal-surface svg) { height: 180px; }
  .lock-controls { gap: 6px; }
  .lock-controls table { margin: 4px 0; }
  .lock-controls th, .lock-controls td { padding: 6px 5px; }
  .lock-tools { padding-top: 10px; gap: 16px; }
}
/* The standalone HMI scales its canvas; use the panel's available height,
   rather than the browser height, when colour-group rows consume more space. */
@container lock-wave (max-height: 540px) {
  .lock-wave :deep(.signal-surface svg) { height: 120px; }
  .lock-tools { padding-top: 6px; }
}
.lock-confirm-backdrop {
  position: fixed;
  inset: 0;
  background: #0006;
  z-index: 6000;
  display: grid;
  place-items: center;
}
.lock-confirm {
  padding: 30px;
  max-width: 600px;
  margin: auto;
  color: var(--ui-text);
  background: var(--ui-surface);
}
.lock-confirm::backdrop {
  background: #0006;
}
.lock-confirm button {
  margin: 12px 8px 0 0;
}
@container (max-width:1000px) {
  .lock-grid {
    grid-template-columns: 1fr;
  }
}
</style>
