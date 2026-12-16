<script setup lang="ts">
import { childMenus } from '../domain/menuCatalog';
import { visibleMenuItems } from '../domain/menuConfiguration';
import ElSelect from './ui/HmiSelect.vue';
import { bilingual, uiText } from '../i18n/index';

import PageReturnButton from './PageReturnButton.vue';
import { isOpenSelectEvent } from "../selectPicker";
import { recordId } from '../domain/recordId';
import { pageClosePath } from '../navigation';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ElCheckbox, ElInput, ElOption, ElRadioGroup, ElRadioButton } from 'element-plus';
import HmiNumberInput from './ui/HmiNumberInput.vue';
import { useRoute, useRouter } from 'vue-router';
import {
  SlidersHorizontal,

  CheckCircle2,
  CircleDashed,
  Info,
} from 'lucide-vue-next';
import { useWorkbench } from '../stores/workbench';
import ProcessRunSummary from './ProcessRunSummary.vue';
import PreparationPageHelp from './preparation/PreparationPageHelp.vue';
import ProcessWorkspaceNav from './preparation/ProcessWorkspaceNav.vue';
import ProductionRunControls from './preparation/ProductionRunControls.vue';
import { defaultWorkflow, scenarioNames, requirementNames } from '../domain/workflow';
import { motionFeedback, processDisplay, liveSpeed } from '../domain/processDisplay';
import { recipeProcess, recipeChanges } from '../domain/processEngineering';
import type { Recipe, CoatingSettings } from '../domain/process';
import RecipeParameterForm from './preparation/RecipeParameterForm.vue';
import RecipeLibrary from './preparation/RecipeLibrary.vue';
import {
  newPreparationRecipe,
  needsFirstRecipe,
  preferredRecipe,
} from '../domain/recipePreparation';
import { preparationErrors } from '../domain/preparation';
import { preparationTargetGuidance } from '../domain/preparationGuidance';
import { featureEnabled } from '../domain/features';

import TensionProcessPanel from './TensionProcessPanel.vue';
import UnitQualityPanel from './UnitQualityPanel.vue';
import UnitPreparationPanel from './UnitPreparationPanel.vue';
import PhaseProcessPanel from './PhaseProcessPanel.vue';
const props = withDefaults(
  defineProps<{
    background?: string;
    mode?: 'preparation' | 'engineering';
    panel?: 'recipe';
    readOnly?: boolean;
  }>(),
  { background: 'silver' }
);
const router = useRouter();
const route = useRoute();
const closeDestination = computed(() => pageClosePath(route));
const internalReturn = computed(() => typeof route.query.workbenchReturn === 'string' ? route.query.workbenchReturn : undefined);
const closeLabel = computed(() => internalReturn.value?.includes('section=quality') ? '返回色组检查' : internalReturn.value?.includes('section=production') ? '返回启动与运行' : closeDestination.value.startsWith('/registration') ? '返回套准监测' : closeDestination.value.startsWith('/preparation') ? '返回生产准备' : closeDestination.value === '/overview' ? '返回整机' : '返回上一页');
function closeWorkbench() {
  if (!props.mode) closeModal();
  else void router.replace(closeDestination.value);
}
function openPreparationSection(section: string) {
  if (props.mode && !props.panel) return router.push({ query: { ...route.query, section, workbenchReturn: route.fullPath } });
  tab.value = section;
}
const store = useWorkbench();
const preparationAvailable = computed(() => featureEnabled(store.activeConfig, 'preparation'));
const heading = computed(() =>
  props.mode === 'engineering'
    ? '工艺调试'
    : props.mode === 'preparation'
      ? (preparationAvailable.value ? '生产准备' : '生产运行与停机')
      : '生产准备与调机'
);
const workflow = computed(() => store.runtimeConfig.workflow ?? defaultWorkflow());
const workflowRule = computed(
  () => workflow.value.scenarios[store.processState.workflowScenario ?? 'new']
);
const display = computed(() =>
  processDisplay(store.snapshot, store.processState.production.status)
);
const movement = computed(() => motionFeedback(store.snapshot, store.processState.production));
const dialog = ref<HTMLElement>();
const entry = ref<HTMLButtonElement>();
const opened = ref(false);
const recoveryConfirmed = ref(false),
  runningTarget = ref(120);
const tab = ref(props.mode === 'engineering' ? 'phase' : 'recipe');
const message = ref('');
const messageError = ref(false);
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
function setMessage(text: string, error = false) {
  clearTimeout(feedbackTimer);
  message.value = text;
  messageError.value = error;
  if (text && !error) feedbackTimer = setTimeout(() => { message.value = ''; }, 6000);
}
onBeforeUnmount(() => clearTimeout(feedbackTimer));
async function changeTab(next: string) {
  if (next === tab.value) return;
  tab.value = next;
  if (props.mode && !props.panel)
    await router.replace({ query: { ...route.query, section: next, workbenchReturn: undefined } });
}
function closeModal() {
  opened.value = false;
}

watch(tab, () => {
  setMessage('');
});
const navCollapsed = ref(false);
const tabDescriptions = computed<Record<string, string>>(() => ({
  quality: props.mode === 'preparation' ? '参与色组与版辊' : '运行参数与模拟读回',
  recipe: '材料与印刷参数',
  registration: '信号曲线与锁标',
  phase: '相位保存与定位',
  coating: '模式与速度系数',
  reels: '区段张力与卷轴管理',
  production: '条件检查与启停调速',
}));
watch(opened, async (value) => {
  await nextTick();
  if (value) dialog.value?.focus();
  else entry.value?.focus();
});
function containFocus(event: KeyboardEvent) {
  if (event.key !== 'Tab') return;
  const items = [
    ...(dialog.value?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [tabindex="0"]'
    ) ?? []),
  ].filter((el) => el.getClientRects().length);
  const first = items[0],
    last = items.at(-1);
  if (!first) return;
  if (
    event.shiftKey &&
    (document.activeElement === first || document.activeElement === dialog.value)
  ) {
    event.preventDefault();
    last?.focus();
  } else if (
    !event.shiftKey &&
    (document.activeElement === last || document.activeElement === dialog.value)
  ) {
    event.preventDefault();
    first.focus();
  }
}
const tabs = computed(() => Object.fromEntries([
  ...childMenus.preparation, ...childMenus.engineering,
  ...[props.mode === 'preparation' ? childMenus.preparation.find(item => item.id === 'quality')! : childMenus.engineering.find(item => item.id === 'quality')!],
].map(item => [item.id, item.label])));
const allowedTabs = computed(() =>
  Object.fromEntries(
    Object.entries(tabs.value).filter(
      ([key]) =>
        !props.mode ||
        (props.mode === 'preparation'
          ? (preparationAvailable.value ? ['recipe', 'quality', 'reels', 'production'] : ['production'])
          : ['phase', 'quality', 'coating', 'registration']
        ).includes(key)
    )
  )
);
const visibleTabs = computed(() => {
  if (!props.mode) return allowedTabs.value;
  return Object.fromEntries(visibleMenuItems(store.activeConfig, props.mode, childMenus[props.mode], item => item.id)
    .filter(item => Object.hasOwn(allowedTabs.value, item.id)).map(item => [item.id, item.label]));
});
watch(
  [() => route.query.section, () => props.mode, preparationAvailable],
  ([section]) => {
    tab.value =
      props.panel ??
      (typeof section === 'string' && Object.hasOwn(allowedTabs.value, section)
        ? section
        : (props.mode && store.activeConfig.menus?.[props.mode] ? Object.keys(visibleTabs.value)[0] : undefined) ?? (props.mode === 'engineering'
          ? 'phase'
          : preparationAvailable.value ? 'recipe' : 'production'));
    if (props.mode === 'preparation' && !preparationAvailable.value && section !== 'production')
      router.replace({ query: { ...route.query, section: 'production' } });
  },
  { immediate: true }
);
function openLock(unitId: string) {
  const returnTo = router.resolve({
    path: props.mode ? '/' + props.mode : '/engineering',
    query: { ...route.query, section: tab.value },
  }).fullPath;
  router.push({ path: '/lock', query: { object: unitId, returnTo } });
}
const lockTargets = computed(() =>
  (store.processState.appliedRecipe?.units ?? []).filter(
    (id) => id !== recipeProcess(store.processState.appliedRecipe!).reference
  )
);
const targetGuidance = computed(() =>
  preparationTargetGuidance(store.processState, store.snapshot)
);
const controlReason = computed(() =>
  props.readOnly || store.preview
    ? '当前为只读预览'
    : store.processOperationBlockReason
      ? store.processOperationBlockReason
    : !preparationAvailable.value
      ? '本机未启用生产准备，禁止启动和提速；可监测并停机'
    : !store.identity.active
      ? '请先登录有效操作身份'
      : store.pending || store.unresolved
        ? '配置操作尚未完成或待核对'
        : store.snapshot.quality !== 'valid'
          ? '设备数据无效，请等待连接恢复'
          : ''
);
const startReasons = computed(() => ({
  'low-speed': controlReason.value || store.processProductionBlockReason('low-speed'),
  linking: controlReason.value || store.processProductionBlockReason('linking'),
  running: controlReason.value || store.processProductionBlockReason('running'),
}));
const pressReason = computed(() =>
  props.readOnly ? '当前为只读预览' : store.processPressBlockReason(!store.processState.engineering.pressEngaged)
);
const needsProductionRecovery = computed(() => store.processState.production.status === 'unknown');
const speedReason = computed(
  () =>
    (preparationAvailable.value || runningTarget.value > store.snapshot.speed ? controlReason.value : store.processOperationBlockReason) ||
    (!store.snapshot.running ||
    !['linking', 'running'].includes(store.processState.production.status)
      ? '联动走料后可调速；请先完成准备核对、低速空转与联动走料。'
      : '')
);
function lockStatus(id: string) {
  const state = store.processState.locks.find((l) => l.unitId === id)?.status;
  return (
    {
      idle: '未搜索',
      searching: '搜索中',
      candidate: '待确认',
      locked: '已锁定',
      unknown: '结果待核对',
      'no-result': '未识别',
      cancelled: '已取消',
    } as Record<string, string>
  )[state ?? 'idle'];
}
function openTargetHelp(id: string, action: string) {
  if (action === 'recipe') openPreparationRecipe();
  else if (action === 'alarms')
    router.push({ path: '/alarms', query: { returnTo: route.fullPath } });
  else openLock(id);
}
function handlePreparation(step: string) {
  const phase = ['phase', 'preregister', 'mounting', 'secondPass'].includes(step);
  const section = phase ? 'phase' : step === 'tension' ? 'reels' : 'recipe';
  if (!phase) {
    void openPreparationSection(section);
    return;
  }
  const returnTo = router.resolve({
    path: '/preparation',
    query: { ...route.query, section: 'production' },
  }).fullPath;
  router.push({
    path: phase ? '/engineering' : '/preparation',
    query: {
      section,
      focus: step === 'preregister' ? 'preregister' : 'phase',
      returnTo,
    },
  });
}
function run(action: () => unknown, success = '请求已提交，请查看执行状态与读回') {
  messageError.value = false;
  try {
    action();
    setMessage(store.processState.engineering.storageError ?? success, !!store.processState.engineering.storageError);
  } catch (e) {
    setMessage((e as Error).message, true);
  }
}
const group = ref('');
const query = ref(''),
  page = ref(1),
  exact = ref(false),
  caseSensitive = ref(false);
const results = computed(() => {
  void store.processState;
  return store.process.queryRecipes({
    group: group.value || undefined,
    text: query.value,
    page: page.value,
    pageSize: 5,
    exact: exact.value,
    caseSensitive: caseSensitive.value,
  });
});
watch([query, group, exact, caseSensitive], () => (page.value = 1));
const firstRecipe = needsFirstRecipe(store.processState.recipes, store.processState.appliedRecipe);
const initialRecipe =
  store.recipeEditorSession?.draft ??
  (firstRecipe
    ? newPreparationRecipe(
        store.snapshot.units.map((u) => u.id),
        `recipe-${recordId()}`
      )
    : (preferredRecipe(store.processState.recipes, store.processState.appliedRecipe) ??
      newPreparationRecipe(
        store.snapshot.units.map((u) => u.id),
        `recipe-${recordId()}`
      )));
const draft = ref<Recipe>(JSON.parse(JSON.stringify(initialRecipe)));
const guided = ref(store.recipeEditorSession?.guided ?? initialRecipe.version === 0);
const libraryOpen = ref(!guided.value);
const pendingSelection = ref<Recipe | 'new'>();
draft.value.process = recipeProcess(draft.value);
const original = ref(store.recipeEditorSession?.original ?? JSON.stringify(draft.value));
const guideStep = ref(store.recipeEditorSession?.step || (guided.value ? 1 : 0));
const structure = computed(() => JSON.stringify(store.runtimeConfig.structure));
const draftStructure = ref(store.recipeEditorSession?.structure ?? structure.value);
const restoredReview = ref(store.preparationRestored);
const preparationIssues = computed(() => preparationErrors(draft.value, store.snapshot));
const revisionConflict = computed(() => {
  const source = store.processState.recipes.find((r) => r.id === draft.value.id);
  return !!source && source.version !== draft.value.version;
});
const compatibilityReview = computed(
  () => restoredReview.value || draftStructure.value !== structure.value
);
function acceptRecovery() {
  if (preparationIssues.value.length) return;
  restoredReview.value = false;
  store.preparationRestored = false;
  draftStructure.value = structure.value;
}
function discardPreparation() {
  if (!window.confirm(uiText('放弃当前未保存修改并重新载入配方？'))) return;
  const source = store.processState.recipes.find((r) => r.id === draft.value.id);
  draft.value = JSON.parse(JSON.stringify(source ?? JSON.parse(original.value)));
  draft.value.process = recipeProcess(draft.value);
  original.value = JSON.stringify(draft.value);
  draftStructure.value = structure.value;
  restoredReview.value = false;
  store.preparationRestored = false;
  review.value = false;
  copying.value = false;
  pendingSelection.value = undefined;
  setMessage('已放弃未保存修改，设备设定保持不变');
}
watch(
  [draft, original, guideStep, draftStructure, guided],
  () => {
    if (props.readOnly || !store.canEngineer) return;
    store.recipeEditorSession = {
      draft: JSON.parse(JSON.stringify(draft.value)),
      original: original.value,
      step: guideStep.value,
      guided: guided.value,
      structure: draftStructure.value,
    };
  },
  { deep: true, immediate: true }
);
const copyName = ref('');
const copying = ref(false);
const dirty = computed(() => JSON.stringify(draft.value) !== original.value);
const savedSource = computed(() => store.processState.recipes.find((r) => r.id === draft.value.id));
const needsSave = computed(() => dirty.value || !savedSource.value);
const confirmed = computed(
  () => !!store.processState.recipes.find((r) => r.id === draft.value.id)?.confirmed
);
const recipeWritable = computed(
  () =>
    !props.readOnly &&
    !store.preview &&
    !store.pending &&
    !store.unresolved &&
    store.canEngineer &&
    store.snapshot.quality === 'valid' &&
    !store.snapshot.running &&
    store.snapshot.speed === 0
);
const review = ref(false);
watch(
  guideStep,
  () => {
    const scroller = dialog.value?.querySelector<HTMLElement>('.recipe-scroll');
    if (scroller) scroller.scrollTop = 0;
  },
  { flush: 'post' }
);
watch(pendingSelection, async (target) => {
  if (!target) return;
  await nextTick();
  dialog.value
    ?.querySelector<HTMLElement>('[aria-label="处理未保存修改"]')
    ?.scrollIntoView({ block: 'nearest' });
});
async function startCopy() {
  copying.value = true;
  copyName.value = draft.value.name + ' 副本';
  const menu = dialog.value?.querySelector<HTMLDetailsElement>('.recipe-more');
  if (menu) menu.open = false;
  await nextTick();
  dialog.value?.querySelector<HTMLElement>('.recipe-copy')?.scrollIntoView({ block: 'nearest' });
}

// Navigation keeps the device-scoped preparation session; replacing/discarding is explicit.
const differences = computed(() => recipeChanges(store.processState.appliedRecipe, draft.value));
const draftChanges = computed(() => recipeChanges(JSON.parse(original.value), draft.value));

function extract(recipe: Recipe) {
  if (dirty.value) {
    pendingSelection.value = recipe;
    setMessage('切换前请选择如何处理当前修改');
    return;
  }
  setMessage('');
  draft.value = JSON.parse(JSON.stringify(recipe));
  draft.value.process = recipeProcess(draft.value);
  original.value = JSON.stringify(draft.value);
  review.value = false;
  guideStep.value = 0;
  guided.value = false;
  pendingSelection.value = undefined;
  copying.value = false;
  focusedUnit.value = undefined;
  draftStructure.value = structure.value;
  restoredReview.value = false;
  store.preparationRestored = false;
}
const focusedUnit = ref<string>();
const checkedUnit = ref(typeof route.query.unit === 'string' ? route.query.unit : '');
watch(() => route.query.unit, unit => { checkedUnit.value = typeof unit === 'string' ? unit : ''; });
const pendingRecipeUnit = ref<string>();
function selectPreparationUnit(unitId: string) {
  checkedUnit.value = unitId;
  if (props.mode && !props.panel) void router.replace({ query: { ...route.query, section: 'quality', unit: unitId || undefined } });
}
function openPreparationEngineering(unitId: string) {
  void router.push({ path: '/engineering', query: { section: 'quality', object: unitId, returnTo: router.resolve({ path: '/preparation', query: { ...route.query, section: 'quality', unit: unitId } }).fullPath } });
}
async function focusRecipeUnit(unitId: string) {
  guideStep.value = 2;
  focusedUnit.value = unitId;
  libraryOpen.value = false;
  await nextTick();
  dialog.value?.querySelector<HTMLElement>(`[data-recipe-unit="${unitId}"]`)?.scrollIntoView({ block: 'nearest' });
}
async function openPreparationRecipe(unitId?: string) {
  const preserved = dirty.value;
  const applied = store.processState.appliedRecipe;
  const source = store.processState.recipes.find((r) => r.id === applied?.id);
  if (unitId && !source) { setMessage('配方库中已无此配方，生效快照仍可查看。'); return; }
  if (!preserved && source) extract(source);
  await openPreparationSection('recipe');
  if (!unitId) libraryOpen.value = true;
  if (unitId && preserved && draft.value.id !== source?.id) {
    pendingSelection.value = source;
    pendingRecipeUnit.value = unitId;
    setMessage('切换前请选择如何处理当前修改');
    return;
  }
  if (unitId) await focusRecipeUnit(unitId);
  setMessage(''); // The editor state and version are visible in the header.
}
function save(copy = false) {
  let succeeded = false;
  run(
    () => {
      if (compatibilityReview.value) throw new Error('请先复核恢复草稿及设备配置');
      if (!copy && revisionConflict.value) throw new Error('配方版本已变化，请另存或重新载入');
      if (preparationIssues.value.length) throw new Error(preparationIssues.value.join('；'));
      const value = { ...draft.value, units: [...draft.value.units] };
      if (copy) {
        if (!copyName.value.trim()) throw new Error('请输入新配方名称');
        value.id = `recipe-${recordId()}`;
        value.name = copyName.value.trim();
        value.confirmed = false;
      }
      const saved = store.saveProcessRecipe(value);
      copying.value = false;
      draft.value = saved;
      draft.value.process = recipeProcess(draft.value);
      // A failed durable write must not discard the draft or allow "save and continue".
      if (store.processState.engineering.storageError) return;
      original.value = JSON.stringify(draft.value);
      review.value = false;
      if (guided.value) guideStep.value = 3;
      succeeded = true;
    },
    copy ? '新配方已保存，原配方保留；尚未应用到设备' : '配方已保存；尚未应用到设备'
  );
  return succeeded;
}
function create() {
  if (dirty.value) {
    pendingSelection.value = 'new';
    return;
  }
  setMessage('');
  pendingSelection.value = undefined;
  draft.value = newPreparationRecipe(
    store.snapshot.units.map((u) => u.id),
    `recipe-${recordId()}`
  );
  original.value = JSON.stringify(draft.value);
  guided.value = true;
  copying.value = false;
  focusedUnit.value = undefined;
  libraryOpen.value = false;
  guideStep.value = 1;
  draftStructure.value = structure.value;
  restoredReview.value = false;
  store.preparationRestored = false;
  review.value = false;
}
function resolveSelection(action: 'save' | 'discard') {
  const target = pendingSelection.value;
  if (!target) return;
  if (action === 'save' && !save()) return;
  if (action === 'discard') {
    draft.value = JSON.parse(original.value);
  }
  pendingSelection.value = undefined;
  if (target === 'new') create();
  else extract(store.processState.recipes.find((r) => r.id === target.id) ?? target);
  if (pendingRecipeUnit.value && target !== 'new') void focusRecipeUnit(pendingRecipeUnit.value);
  pendingRecipeUnit.value = undefined;
}
function previewRecipe() {
  guideStep.value = 3;
  review.value = true;
}
function reopenRecipeEditor() {
  run(() => {
    const step = guideStep.value;
    const unitId = focusedUnit.value;
    extract(store.reopenProcessRecipe(draft.value.id));
    guideStep.value = step === 3 ? 1 : step;
    if (unitId) void focusRecipeUnit(unitId);
  }, '');
}
function applyRecipe() {
  run(() => {
    extract(store.applyProcessRecipe(draft.value.id));
    guideStep.value = 3;
    review.value = false;
  }, '配方已应用至 Mock 会话；设备未启动，请继续准备检查');
}
const appliedMatches = computed(
  () =>
    !needsSave.value &&
    store.processState.appliedRecipe?.id === draft.value.id &&
    store.processState.appliedRecipe?.version === draft.value.version
);
const editingRecipe = computed(() => !confirmed.value && appliedMatches.value);
const writeReason = computed(() => {
  if (props.readOnly || store.preview) return '预览模式仅可查看';
  if (!store.canEngineer) return '当前身份无工艺编辑权限';
  if (store.pending || store.unresolved) return '请先核对待处理操作';
  if (store.snapshot.quality !== 'valid') return '数据无效，请恢复通信后核对';
  if (store.snapshot.running || store.snapshot.speed !== 0) return '设备停止后可保存或应用配方';
  return '';
});
function removeRecipe() {
  if (!window.confirm(bilingual(`删除配方“${draft.value.name}”？此操作不能恢复。`, `Delete recipe “${draft.value.name}”? This cannot be undone.`))) return;
  run(() => {
    store.deleteProcessRecipe(draft.value.id);
    const next = preferredRecipe(store.processState.recipes, store.processState.appliedRecipe);
    original.value = JSON.stringify(draft.value);
    if (next) extract(next);
    else create();
  }, '配方已删除');
}
const coating = ref<CoatingSettings>({ ...store.processState.coating });
const labels: Record<string, string> = {
  idle: '未启动',
  'low-speed': '低速空转',
  linking: '联动走料',
  running: '运行中',
  unknown: '结果待核对',
  cancelled: '已结束旧任务',
  accelerating: '加速中',
  decelerating: '减速中',
  steady: '稳速',
  stopped: '已停止',
  ready: '已覆盖的模拟准备项通过',
  blocked: '已阻止',
  off: '关闭',
  tracking: '跟踪中',
  searching: '搜索中',
  candidate: '候选待确认',
  locked: '已锁标',
  'no-result': '未找到',
  valid: '有效',
  weak: '弱信号',
  incomplete: '帧不完整',
  invalid: '无效',
  stale: '过期',
  empty: '无采样',
  pending: '等待反馈',
  completed: '已完成',
  partial: '部分完成',
  interrupted: '已中断',
  print: '标准印刷',
  soft: '软涂布',
  hard: '硬涂布',
  'vertical-plus': '纵向正修',
  'vertical-minus': '纵向负修',
  'horizontal-plus': '横向正修',
  'horizontal-minus': '横向负修',
};
const label = (value: string | undefined) => labels[value ?? 'idle'] ?? value;
const preparationGroups = computed(() => {
  const entries = Object.entries(store.processState.preparation.steps);
  return [false, true].map(review => ({
    key: review ? 'reviewed' : 'attention', review,
    steps: Object.fromEntries(entries.filter(([, status]) => ['completed', 'not-required'].includes(status) === review)),
  })).filter(group => Object.keys(group.steps).length);
});
const stepNames: Record<string, string> = {
  press: '压辊投入',
  mounting: '装版定点读回',
  secondPass: '二次印刷首遍基准',
  recipe: '配方与设备匹配',
  phase: '相位恢复／预对版条件',
  preregister: '预对版',
  tension: '张力质量',
  operations: '待处理操作',
  targets: '色组信号与偏差反馈',
  lock: '锁标（升速前）',
};
</script>
<template>
  <div v-if="!mode" class="process-entry">
    <button ref="entry" class="button" @click="opened = true">{{ uiText("生产准备与调机") }}</button
    ><span
      >{{ uiText("配方 ") }}{{ store.processState.appliedRecipe?.name ?? store.processState.activeRecipeId }} ·
      {{ uiText(display.stage) }}{{ uiText(" · 涂布响应 ") }}{{ uiText(store.processState.coating.response.toFixed(2)) }}</span
    >
  </div>
  <Teleport to="body" :disabled="!!mode"
    ><div
      v-if="opened || mode"
      :data-background="panel ? undefined : background"
      class="process-modal hmi-element"
      :class="{ 'process-inline': !!mode, 'process-embedded-panel': !!panel }"
      ref="dialog"
      tabindex="-1"
      @keydown="!mode && containFocus($event)"
      :role="mode ? undefined : 'dialog'"
      :aria-modal="mode ? undefined : true"
      :aria-label='uiText("生产准备与调机")'
      @keydown.esc="!mode && !isOpenSelectEvent($event) && closeModal()"
    >
      <section class="process-workbench">
        <header v-if="!panel" class="process-header">
          <div class="process-title">
            <span class="process-title-icon"><SlidersHorizontal :size="24" /></span>
            <div>
              <h2>{{ uiText(heading) }} <small>{{ uiText("本地模拟") }}</small></h2>
              <p v-if="!mode">{{ uiText("核对工艺与设备状态，完成生产前准备") }}</p>
            </div>
          </div>
          <div class="process-header-actions">
            <PreparationPageHelp v-if="mode" :key="tab" :section="tab" :engineering="mode === 'engineering'" />
            <PageReturnButton :label="internalReturn ? '关闭并' + closeLabel : closeLabel" @click="closeWorkbench" />
          </div>
        </header>
        <ProcessRunSummary :compact="!!mode" />
        <div class="process-body" :class="{ 'nav-collapsed': navCollapsed && !panel }">
          <ProcessWorkspaceNav v-if="!panel" v-model:collapsed="navCollapsed" :tabs="visibleTabs" :descriptions="tabDescriptions" :selected="tab" :engineering="mode === 'engineering'" :recipe="store.processState.appliedRecipe" @select="changeTab" />
          <div class="process-content" :class="{ 'production-content': tab === 'production' }">
            <div v-if="tab !== 'recipe'" class="process-section-heading">
              <div>
                <h3>{{ uiText(tabs[tab as keyof typeof tabs]) }}</h3>
                <p>{{ uiText(tabDescriptions[tab as keyof typeof tabs]) }}</p>
              </div>
              <p v-if="tab === 'production' && message" role="status" class="process-feedback has-message production-feedback"><Info :size="16" /><span>{{ uiText(message) }}</span></p>
              <span v-if="!mode" class="process-stage-chip">{{
                uiText(display.stage)
              }}</span>
            </div>
            <p
              v-if="message && tab !== 'production' && tab !== 'recipe'"
              role="status"
              class="process-feedback"
              :class="{ 'has-message': message }"
            >
              <Info :size="16" /><span>{{
                uiText(message || '操作前核对对象，应用后查看统一读回。')
              }}</span>
            </p>
            <main :key="tab" class="process-main" :class="{ 'phase-main': tab === 'phase', 'recipe-main': tab === 'recipe', 'quality-main': tab === 'quality' && mode === 'engineering', 'production-main': tab === 'production' }">
              <template v-if="tab === 'recipe'">
                <div
                  class="process-columns"
                  :class="{
                    'library-collapsed': !libraryOpen || !store.processState.recipes.length,
                  }"
                >
                  <RecipeLibrary
                    v-if="libraryOpen && store.processState.recipes.length"
                    v-model:query="query"
                    v-model:group="group"
                    v-model:page="page"
                    v-model:exact="exact"
                    v-model:case-sensitive="caseSensitive"
                    :results="results"
                    :selected-id="draft.id"
                    :applied-id="store.processState.appliedRecipe?.id"
                    :applied-version="store.processState.appliedRecipe?.version"
                    :count="store.processState.recipes.length"
                    :capacity="store.processState.engineering.capacity"
                    :writable="recipeWritable"
                    :admin="store.role === 'admin' && recipeWritable"
                    @select="extract"
                    @create="create"
                    @capacity="
                      (value) => run(() => store.processAction({ type: 'capacity', value }))
                    "
                  />
                  <section class="recipe-editor" @input="setMessage('')" @change="setMessage('')">
                    <p v-if="!store.canEngineer" class="inline-warning" role="status">{{ uiText(store.permissionBlockReason('engineering')) }}{{ uiText("。可查看已保存配方；准备完成后可进入启动与运行。") }}</p>
                    <div class="recipe-scroll">
                      <header class="recipe-context">
                        <div>
                          <span class="recipe-eyebrow">{{ uiText(guided ? '新建配方' : '当前选择') }}</span>
                          <h3>
                            {{ draft.name }}
                            <small>{{
                              uiText(editingRecipe && !needsSave ? '编辑中' : needsSave
                                ? '未保存'
                                : appliedMatches
                                  ? '当前已应用'
                                  : confirmed
                                    ? '已确认 · 只读'
                                    : '已保存 · 待应用')
                            }}</small>
                          </h3>
                          <p>{{ uiText(" 当前已应用：") }}<strong>{{
                              store.processState.appliedRecipe?.name ?? uiText('尚未应用')
                            }}</strong
                            ><template v-if="store.processState.appliedRecipe">
                              · v{{ uiText(store.processState.appliedRecipe.version) }}</template
                            >
                          </p>
                        </div>
                        <div class="process-tool-actions">
                          <button
                            v-if="store.processState.recipes.length"
                            class="button"
                            @click="libraryOpen = !libraryOpen"
                          >
                            {{ uiText(libraryOpen ? '收起配方库' : '选择已有配方') }}
                          </button>
                          <button
                            v-if="!libraryOpen"
                            class="button"
                            :disabled="!recipeWritable"
                            @click="create"
                          >{{ uiText(" 新建配方 ") }}</button>
                        </div>
                      </header>
                      <p v-if="guided" class="preparation-intro">{{ uiText(" 新建引导：预填值为模拟示例，请逐项核对后保存并应用。 ") }}</p>
                      <nav
                        class="process-tool-actions preparation-step-nav"
                        :aria-label="uiText(guided ? '新建配方步骤' : '配方内容分组')"
                      >
                        <button
                          v-if="!guided"
                          class="button"
                          :aria-pressed="guideStep === 0"
                          @click="
                            guideStep = 0;
                            review = false;
                          "
                        >{{ uiText(" 配方摘要 ") }}</button>
                        <button
                          v-for="(title, i) in [
                            '材料与基础工艺',
                            '参与色组与逐色参数',
                            '核对与应用',
                          ]"
                          :key="title"
                          class="button"
                          :aria-pressed="guideStep === i + 1"
                          @click="
                            guideStep = i + 1;
                            review = false;
                          "
                        >
                          <template v-if="guided">{{ uiText(i + 1) }}. </template>{{ uiText(title) }}
                        </button>
                      </nav>
                      <section
                        v-if="pendingSelection"
                        class="recipe-review"
                        :aria-label='uiText("处理未保存修改")'
                      >
                        <h4>{{ uiText("当前修改尚未保存") }}</h4>
                        <p>{{ uiText("选择保存后继续，或放弃本次修改；不会自动应用到设备。") }}</p>
                        <button
                          class="button"
                          :disabled="!recipeWritable || confirmed"
                          @click="resolveSelection('save')"
                        >{{ uiText(" 保存后继续 ") }}</button>
                        <button class="button" @click="resolveSelection('discard')">{{ uiText(" 放弃修改并继续 ") }}</button>
                        <button class="button" @click="pendingSelection = undefined; pendingRecipeUnit = undefined">{{ uiText(" 继续编辑 ") }}</button>
                      </section>
                      <section v-if="guideStep === 0" class="recipe-overview">
                        <dl class="recipe-facts">
                          <div>
                            <dt>{{ uiText("材料") }}</dt>
                            <dd>{{ draft.material }}</dd>
                          </div>
                          <div>
                            <dt>{{ uiText("幅宽 / 膜厚") }}</dt>
                            <dd>
                              {{ uiText(draft.width ?? '未记录') }} mm /
                              {{ uiText(draft.thickness ?? '未记录') }} μm
                            </dd>
                          </div>
                          <div>
                            <dt>{{ uiText("版周") }}</dt>
                            <dd>{{ uiText(draft.circumference ?? '未记录') }} mm</dd>
                          </div>
                          <div>
                            <dt>{{ uiText("目标速度") }}</dt>
                            <dd>{{ uiText(draft.speed ?? '未记录') }} m/min</dd>
                          </div>
                          <div>
                            <dt>{{ uiText("参与色组") }}</dt>
                            <dd>{{ uiText(draft.units.join('、') || '尚未选择') }}</dd>
                          </div>
                          <div>
                            <dt>{{ uiText("备注") }}</dt>
                            <dd>{{ draft.notes || uiText('无') }}</dd>
                          </div>
                        </dl>
                      </section>
                      <p v-if="store.preparationStorageError" role="alert">
                        {{ uiText(store.preparationStorageError) }}
                      </p>
                      <section v-if="compatibilityReview || revisionConflict" class="recipe-review">
                        <p>{{ uiText("恢复的草稿或设备／配方版本需要复核，不会自动应用。") }}</p>
                        <p v-if="revisionConflict">{{ uiText(" 配方库版本已变化，请另存为或放弃草稿重新载入，不能覆盖新版。 ") }}</p>
                        <button
                          class="button"
                          :disabled="!!preparationIssues.length"
                          @click="acceptRecovery"
                        >{{ uiText(" 已核对参数与当前设备 ") }}</button>
                        <button class="button" @click="discardPreparation">{{ uiText("放弃并重新载入") }}</button>
                      </section>
                      <section v-if="guideStep === 3 && !review" class="recipe-check" :class="{ 'has-issues': preparationIssues.length }">
                        <h4>{{ uiText(appliedMatches ? '当前版本已应用' : '配置检查') }}</h4>
                        <p v-for="issue in preparationIssues" :key="issue">{{ uiText(issue) }}</p>
                        <p v-if="!preparationIssues.length">{{ uiText(appliedMatches ? '当前配方设定已生效。' : needsSave ? '参数检查通过，保存后可应用。' : '参数检查通过，可核对差异并应用。') }}</p>
                        <p v-for="change in differences" :key="change.field">
                          {{ uiText(change.field) }}：{{ uiText(change.before) }} → {{ uiText(change.after) }}
                        </p>
                      </section>
                      <details v-if="dirty && guideStep !== 3" class="draft-change-summary">
                        <summary>{{ uiText("本次修改 · ") }}{{ uiText(draftChanges.length) }}{{ uiText(" 项") }}</summary>
                        <p v-for="change in draftChanges" :key="change.field">
                          {{ uiText(change.field) }}：{{ uiText(change.before) }} → {{ uiText(change.after) }}
                        </p>
                      </details>
                      <RecipeParameterForm
                        v-if="guideStep === 1 || guideStep === 2"
                        v-model="draft"
                        :step="guideStep"
                        :focus-unit="focusedUnit"
                        :units="store.snapshot.units"
                        :disabled="confirmed || !recipeWritable"
                      />
                      <form
                        v-if="copying"
                        class="recipe-review recipe-copy"
                        @submit.prevent="save(true)"
                      >
                        <label class="hmi-element"
                          >{{ uiText("新配方名称") }}<ElInput v-model="copyName" required maxlength="80" inputmode="none" data-inputmode="zh" data-hmi-keyboard
                        /></label>
                        <p>{{ uiText("复制当前编辑内容，保留原配方，不自动应用到设备。") }}</p>
                        <button
                          class="button primary"
                          :disabled="!recipeWritable || !copyName.trim()"
                        >{{ uiText(" 保存新配方 ") }}</button>
                        <button class="button" type="button" @click="copying = false">{{ uiText("取消") }}</button>
                      </form>
                      <section v-if="review" class="recipe-review">
                        <h4>{{ uiText(" 确认并应用会替换当前生效配方，锁标与启动准备需重新核对，不会自动启动设备 ") }}</h4>
                        <p v-if="!differences.length">{{ uiText("参数与当前生效配方一致。") }}</p>
                        <p v-for="change in differences" :key="change.field">
                          {{ uiText(change.field) }}：{{ uiText(change.before) }} → {{ uiText(change.after) }}
                        </p>
                        <button
                          class="button primary"
                          :disabled="
                            needsSave ||
                            !recipeWritable ||
                            compatibilityReview ||
                            revisionConflict ||
                            !!preparationIssues.length
                          "
                          @click="applyRecipe"
                        >
                          {{ uiText(confirmed ? '停机应用此配方' : '确认并应用配方') }}
                        </button>
                      </section>
                    </div>
                    <footer class="recipe-actions">
                      <p v-if="message" class="process-feedback recipe-feedback has-message" :class="{ 'is-error': messageError }" :role="messageError ? 'alert' : 'status'" aria-live="polite">
                        <Info :size="18" /><span>{{ uiText(message) }}</span>
                      </p>
                      <div v-if="!message || writeReason" class="recipe-action-note" role="status">
                        {{
                          uiText(writeReason ||
                          (editingRecipe && !needsSave
                            ? '编辑中，修改后保存再应用。'
                            : needsSave
                            ? '尚未保存。保存后再检查并应用。'
                            : appliedMatches
                              ? '本版本已应用；请继续核对设备准备条件。'
                              : '已保存，应用前请核对与当前配方的差异。'))
                        }}
                      </div>
                      <div class="process-tool-actions">
                        <button v-if="internalReturn" class="button" @click="closeWorkbench">{{ uiText(closeLabel) }}</button>
                        <details class="recipe-more">
                          <summary>{{ uiText("更多操作") }}</summary>
                          <div class="recipe-more-menu">
                            <button class="button" :disabled="!recipeWritable" @click="startCopy">{{ uiText(" 另存为 ") }}</button>
                            <button class="button" @click="discardPreparation">{{ uiText("放弃草稿") }}</button>
                            <button
                              class="button"
                              :disabled="confirmed || !recipeWritable || !savedSource"
                              @click="removeRecipe"
                            >{{ uiText(" 删除所选 ") }}</button>
                          </div>
                        </details>
                        <button
                          v-if="confirmed && guideStep !== 0"
                          class="button"
                          :disabled="!recipeWritable"
                          @click="reopenRecipeEditor"
                        >{{ uiText(" 重新编辑 ") }}</button>
                        <button
                          v-if="guided && guideStep > 1"
                          class="button"
                          @click="
                            guideStep--;
                            review = false;
                          "
                        >{{ uiText(" 上一步 ") }}</button>
                        <button
                          v-if="!guided && guideStep === 0"
                          class="button"
                          :disabled="!recipeWritable"
                          @click="
                            confirmed
                              ? run(() => {
                                  extract(store.reopenProcessRecipe(draft.id));
                                  guideStep = 1;
                                }, '')
                              : (guideStep = 1)
                          "
                        >{{ uiText(" 修改此配方 ") }}</button>
                        <span class="action-spacer"></span>
                        <button
                          v-if="guided && guideStep < 3"
                          class="button primary"
                          @click="guideStep++"
                        >{{ uiText(" 下一步：") }}{{ uiText(guideStep === 1 ? '配置色组' : '核对配方') }}
                        </button>
                        <button
                          v-else-if="needsSave"
                          class="button primary"
                          :disabled="
                            confirmed || !recipeWritable || compatibilityReview || revisionConflict
                          "
                          @click="save()"
                        >
                          {{ uiText(guided ? '保存新配方' : '保存修改') }}
                        </button>
                        <button
                          v-else-if="!review && !appliedMatches"
                          class="button"
                          :class="{ primary: !appliedMatches }"
                          @click="previewRecipe"
                        >{{ uiText(" 检查并应用 ") }}</button>
                        <button
                          v-if="appliedMatches && !editingRecipe && !needsSave"
                          class="button primary"
                          @click="changeTab('production')"
                        >{{ uiText(" 查看剩余准备 ") }}</button>
                      </div>
                    </footer>
                  </section>
                </div>
              </template>
              <section v-if="tab === 'registration'">
                <h3>{{ uiText("单元锁标工作台") }}</h3>
                <button
                  v-for="u in store.snapshot.units"
                  :key="u.id"
                  class="button"
                  @click="openLock(u.id)"
                >
                  {{ uiText(u.id) }}{{ uiText(" 检测曲线 ") }}</button>
              </section>
              <UnitPreparationPanel
                v-if="tab === 'quality' && mode === 'preparation'"
                :selected-unit="checkedUnit"
                @select="selectPreparationUnit"
                @recipe="openPreparationRecipe"
                @engineering="openPreparationEngineering"
              />
              <UnitQualityPanel v-else-if="tab === 'quality'" @close="route.query.returnTo && closeWorkbench()" :initial-unit="typeof route.query.object === 'string' ? route.query.object : undefined" />
              <PhaseProcessPanel v-if="tab === 'phase'" />
              <section v-if="tab === 'coating'" class="coating-card hmi-element">
                <h3>{{ uiText("涂布参数") }}</h3>
                <div class="process-fields">
                  <div class="select-field"><span>{{ uiText("模式") }}</span><ElSelect v-model="coating.mode" :aria-label="uiText('模式')" :teleported="false">
                      <ElOption value="print" :label="uiText('标准印刷')"  data-hmi-option-value="print" />
                      <ElOption value="soft" :label="uiText('软涂布')"  data-hmi-option-value="soft" />
                      <ElOption value="hard" :label="uiText('硬涂布')"  data-hmi-option-value="hard" />
                    </ElSelect></div
                  ><div class="select-field"><span>{{ uiText("辊径关系") }}</span><ElSelect v-model="coating.geometry" :aria-label="uiText('辊径关系')" :teleported="false">
                      <ElOption value="same" :label="uiText('同径')"  data-hmi-option-value="same" />
                      <ElOption value="different" :label="uiText('异径')"  data-hmi-option-value="different" />
                    </ElSelect></div
                  ><label
                    >{{ uiText("涂布辊周长 mm") }}<HmiNumberInput v-model="coating.circumference" :label="uiText('涂布辊周长 mm')" /></label
                  ><label
                    >{{ uiText("系数") }}<HmiNumberInput v-model="coating.coefficient" :label="uiText('系数')" /></label
                  ><label
                    >{{ uiText("微调 ±0.2") }}<HmiNumberInput v-model="coating.trim" :label="uiText('微调 ±0.2')" :min="-0.2" :max="0.2"
                  /></label>
                </div>
                <button class="button primary" @click="run(() => store.setProcessCoating(coating))">{{ uiText(" 应用涂布参数 ") }}</button>
                <p>{{ uiText(" 模拟响应 = 线速度 × 系数 × (1 + 微调) × 异径版周比。模式、辊径关系与周长仅停机可改。 ") }}</p>
                <p>{{ uiText(" 已应用：") }}{{ uiText(label(store.processState.coating.mode)) }} /
                  {{ uiText(store.processState.coating.coefficient) }} /
                  {{ uiText(store.processState.coating.trim) }} ·
                  {{ uiText(label(store.processState.coating.status)) }}{{ uiText(" · 辊面速度 ") }}{{ uiText(store.processState.coating.response.toFixed(2)) }} m/min
                </p>
              </section>
              <TensionProcessPanel v-if="tab === 'reels'" />
              <section v-if="tab === 'production'" class="production-layout" :class="{ 'production-stop-only': !preparationAvailable }">
                <section v-if="preparationAvailable" class="preparation-card">
                  <div class="preparation-card-heading"><h3>{{ uiText("启动条件检查") }}</h3><button class="button" :disabled="!!controlReason" @click="run(() => store.startProcessPreparation(), '准备检查已更新，请查看检查结果。')">{{ uiText("核对准备与启动预警") }}</button></div>
                  <div class="preparation-check-body">
                  <div class="preparation-context">
                  <div class="preparation-scenario hmi-element"
                    ><span>{{ uiText("准备场景") }}</span><ElRadioGroup
                      :model-value="store.processState.workflowScenario ?? 'new'"
                      :aria-label="uiText('准备场景')"
                      :disabled="!!controlReason || !!store.processOperationBlockReason || store.snapshot.running || store.snapshot.speed !== 0"
                      @update:model-value="value => run(() => store.setWorkflowScenario(value as keyof typeof scenarioNames), '场景已切换，请重新核对准备条件')"
                    >
                      <ElRadioButton v-for="(name, key) in scenarioNames" :key="key" :value="key">{{ uiText(name) }}</ElRadioButton>
                    </ElRadioGroup></div
                  >
                  <div class="preparation-rules" :aria-label='uiText("相位与预对版要求")'>
                    <span>{{ uiText("相位要求") }}</span>
                    <span>{{ uiText("低速前 ") }}<strong>{{ uiText(requirementNames[workflowRule.low]) }}</strong></span>
                    <span>{{ uiText("升速前 ") }}<strong>{{ uiText(requirementNames[workflowRule.running]) }}</strong></span>
                  </div>
                  </div>
                  <p class="preparation-note">
                    {{
                      uiText(store.processState.preparation.reason?.replaceAll(
                        '目标色组',
                        '色组信号与偏差反馈'
                      ) || '请先核对准备条件')
                    }}
                  </p>
                  <p role="alert" v-if="store.processState.engineering.storageError">
                    {{ uiText(store.processState.engineering.storageError) }}
                  </p>
                  <template v-for="section in needsProductionRecovery ? ['recovery', 'checks'] : ['checks', 'recovery']" :key="section">
                  <template v-if="section === 'checks'">
                  <component v-for="group in preparationGroups" :key="group.key" :is="group.review ? 'details' : 'section'" class="preparation-check-group" :class="{ 'preparation-reviewed': group.review }">
                    <summary v-if="group.review">{{ uiText("已满足 / 本阶段不要求 · ") }}{{ uiText(Object.keys(group.steps).length) }}{{ uiText(" 项") }}</summary>
                    <h4 v-else>{{ uiText("待处理 · ") }}{{ uiText(Object.keys(group.steps).length) }}{{ uiText(" 项") }}</h4>
                    <div class="preparation-grid">
                    <div
                      v-for="(status, step) in group.steps"
                      :key="step"
                      class="preparation-item"
                      :data-status="status"
                    >
                      <component
                        :is="status === 'completed' ? CheckCircle2 : CircleDashed"
                        :size="18"
                      /><span
                        >{{ uiText(stepNames[step] ?? step)
                        }}<small>{{
                          uiText(status === 'completed'
                            ? '已满足'
                            : status === 'not-required'
                              ? '本阶段不要求'
                              : status === 'pending'
                                ? '升速前待完成'
                                : '需处理')
                        }}</small></span
                      >
                      <template v-if="status !== 'completed' && status !== 'not-required'">
                        <template v-if="step === 'targets'">
                          <div
                            class="preparation-followup"
                            v-for="item in targetGuidance"
                            :key="item.id"
                          >
                            <span>{{ uiText(item.id) }}：{{ uiText(item.reason) }}</span>
                            <button class="button" @click="openTargetHelp(item.id, item.action)">
                              {{
                                uiText(item.action === 'recipe'
                                  ? '检查配方对象'
                                  : item.action === 'alarms'
                                    ? '查看报警'
                                    : '检查／设置检测窗')
                              }}
                            </button>
                          </div>
                          <p class="preparation-help" v-if="!targetGuidance.length">{{ uiText(" 请重新核对准备；检查各参与色组的报警与偏差反馈。 ") }}</p>
                        </template>
                        <template v-else-if="step === 'lock'">
                          <p class="preparation-help">{{ uiText(" 联动走料后搜索并确认锁标，升速前完成。 ") }}</p>
                          <button
                            v-for="id in lockTargets"
                            :key="id"
                            class="button"
                            @click="openLock(id)"
                          >
                            {{ uiText(id) }}{{ uiText(" · 设置检测窗与锁标（") }}{{ uiText(lockStatus(id)) }}）
                          </button>
                        </template>
                        <button
                          v-else-if="
                            [
                              'phase',
                              'preregister',
                              'mounting',
                              'secondPass',
                              'tension',
                              'recipe',
                            ].includes(String(step))
                          "
                          class="button"
                          :disabled="
                            !store.canEngineer &&
                            ['phase', 'preregister', 'mounting', 'secondPass'].includes(
                              String(step)
                            )
                          "
                          @click="handlePreparation(String(step))"
                        >{{ uiText(" 去处理 ") }}</button>
                        <button
                          v-if="step === 'phase'"
                          class="button"
                          :disabled="!store.canEngineer"
                          @click="handlePreparation('preregister')"
                        >{{ uiText(" 去预对版 ") }}</button>
                      </template>
                    </div>
                  </div>
                  </component>
                  </template>
                <details v-else class="recovery-card" :open="needsProductionRecovery">
                  <summary>{{ uiText("停机异常恢复与处理记录") }}</summary>
                  <p>{{ uiText(" 先停止并核对位置。结束旧任务不会把未知结果改为成功；将撤出自动控制并清除本轮准备依据，之后按当前场景重新核对失效条件，不自动重新启动。 ") }}</p>
                  <ElCheckbox v-model="recoveryConfirmed" class="hmi-element">{{ uiText("已确认停机与当前位置") }}</ElCheckbox>
                  <button
                    class="button"
                    :disabled="!recoveryConfirmed"
                    @click="
                      run(() => {
                        store.processAction({
                          type: 'recover',
                          confirmation: 'stopped-and-reviewed',
                        });
                        recoveryConfirmed = false;
                      })
                    "
                  >{{ uiText(" 结束旧任务并重新准备 ") }}</button>
                  <p
                    v-for="(
                      event, eventIndex
                    ) in store.processState.engineering.requestEvents.slice(-10)"
                    :key="event.at + event.action + eventIndex"
                  >
                    {{ uiText(new Date(event.at).toLocaleTimeString()) }} · {{ uiText(event.action) }} ·
                    {{ uiText(event.status) }}
                    <span v-if="event.action !== 'recover'">{{ uiText(event.reason) }}</span
                    ><span v-else>{{ uiText("旧状态和位置已保留；请重新准备") }}</span>
                  </p>
                </details>
                  </template>
                  </div>
                  <p class="preparation-boundary">{{ uiText("模拟检查范围：干燥、排风及真实设备允许信号尚未接入。") }}</p>
                </section>
                <ProductionRunControls v-model:target="runningTarget" :control-reason="controlReason" :start-reasons="startReasons" :stop-reason="props.readOnly ? '当前为只读预览' : store.processOperationBlockReason" :press-reason="pressReason" :speed-reason="speedReason" :press-engaged="store.processState.engineering.pressEngaged" :movement="movement"
                  @start="stage => run(() => store.startProcessProduction(stage))"
                  @press="run(() => store.processAction({ type: 'press', engaged: !store.processState.engineering.pressEngaged }))"
                  @speed="run(() => store.adjustProcessSpeed(runningTarget))"
                  @stop="emergency => run(() => store.stopProcessProduction(emergency))" />

              </section>
            </main>
          </div>
        </div>
        <footer v-if="!mode" class="process-readback">
          <span
            ><i :class="{ valid: store.snapshot.quality === 'valid' }"></i>{{ uiText("数据") }}{{
              uiText(label(store.snapshot.quality))
            }}{{ uiText(" · 张力") }}{{ uiText(label(store.snapshot.fieldQuality?.tension)) }}</span
          ><span
            >{{ uiText("当前工况 ") }}<strong>{{ uiText(display.stage) }}</strong></span
          ><span
            >{{ uiText("线速度 ") }}<strong>{{ uiText(liveSpeed(store.snapshot)) }}</strong> m/min</span
          ><span
            >{{ uiText("运动读回 ") }}<strong>{{ uiText(display.motion) }}</strong></span
          >
        </footer>
      </section>
    </div></Teleport
  >
</template>
<style scoped src="../processWorkbench.css"></style>
