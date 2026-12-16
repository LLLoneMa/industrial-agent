<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ArrowUpRight, Bell, BookOpen, Gauge, Layers, RotateCcw, RotateCw, Waves, X } from 'lucide-vue-next';
import { featureEnabled } from '../domain/features';
import { liveSpeed, processDisplay } from '../domain/processDisplay';
import { recipeProcess } from '../domain/processEngineering';
import { deviationText } from '../domain/registrationView';
import { configuredUnits } from '../domain/unitPresentation';
import { useWorkbench } from '../stores/workbench';
import GravureLine from './gravure/GravureLine.vue';

const store = useWorkbench();
const route = useRoute();
const router = useRouter();
const snapshot = computed(() => store.snapshot);
const config = computed(() => store.activeConfig);
const structure = computed(() => config.value.structure);
const fresh = computed(() => snapshot.value.quality === 'valid');
const qualityLabels = { pending: '等待反馈', invalid: '反馈无效', stale: '反馈过期', valid: '反馈有效' };
const quality = computed(() => qualityLabels[snapshot.value.quality]);
const stage = computed(() => processDisplay(snapshot.value, store.processState.production.status).stage);
const recipe = computed(() => store.processState.appliedRecipe);
const process = computed(() => recipe.value ? recipeProcess(recipe.value) : undefined);
const units = computed(() => configuredUnits(structure.value, snapshot.value));
const activeAlarms = computed(() => store.alarmRecords.filter(alarm =>
  alarm.active && (!alarm.deviceId || alarm.deviceId === store.device.id)
));
const alarmsKnown = computed(() => fresh.value && !store.serviceError);
const tensionEnabled = computed(() => featureEnabled(config.value, 'tension'));
const tensionQuality = computed(() => fresh.value ? snapshot.value.fieldQuality?.tension : snapshot.value.quality);

function reading(value: number | null | undefined, valid: boolean) {
  return valid && typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) : '—';
}

const reelSides = [
  { id: 'unwinder', label: '放卷', icon: RotateCcw, axes: 'unwind' },
  { id: 'rewinder', label: '收卷', icon: RotateCw, axes: 'rewind' },
] as const;
const reels = computed(() => reelSides.map(side => {
  const count = structure.value[side.axes];
  const active = store.processState.reels.filter(reel => reel.id === side.id && reel.active &&
    (reel.axis === 'A' || count === 2));
  return { ...side, count, working: active.length === 1 ? active[0] : undefined };
}));

// The URL identifies the object. Feedback can disappear independently of its installed position.
const requested = computed(() => route.query.object);
const hasRequest = computed(() => requested.value !== undefined);
const unit = computed(() => units.value.find(item => item.id === requested.value));
const reel = computed(() => reels.value.find(item => item.id === requested.value));
const selected = computed(() => unit.value?.id ?? reel.value?.id ?? '');
const detailTitle = computed(() => unit.value ? unit.value.id + ' · 印刷色组' : reel.value ? reel.value.label + '单元' : '对象不可用');
const participates = computed(() => !!unit.value && !!recipe.value?.units.includes(unit.value.id));
const reference = computed(() => participates.value && unit.value?.id === process.value?.reference);
const follower = computed(() => participates.value && !reference.value);
const unitRole = computed(() => {
  if (!recipe.value) return '尚无生效配方';
  if (!participates.value) return '未参与本单';
  return reference.value ? '基准组' : '参与组 · 跟随';
});
const objectQuality = computed(() => {
  if (!fresh.value) return quality.value;
  if (unit.value && !unit.value.hasFeedback) return '暂无色组反馈';
  if (reel.value && !reel.value.working) return '工作轴待核对';
  return quality.value;
});
const deviationValid = computed(() => fresh.value && unit.value?.hasFeedback === true && !unit.value.signalReason);
const objectAlarm = computed(() => {
  if (!fresh.value || (unit.value && !unit.value.hasFeedback)) return '当前条件未知';
  if (unit.value?.alarm) return '存在活动报警';
  if (!alarmsKnown.value) return '报警记录不可用';
  return activeAlarms.value.some(alarm => alarm.sourceId === selected.value) ? '存在活动报警' : '无活动报警';
});
const canPrepare = computed(() => participates.value && featureEnabled(config.value, 'preparation'));
const canTune = computed(() => participates.value && unit.value?.hasFeedback && store.canEngineer);
const hasHistory = computed(() => follower.value && featureEnabled(config.value, 'registration'));

function destination(path: string, query: Record<string, string>) {
  return { path, query: {
    ...query,
    ...(route.query.preview === '1' ? { preview: '1', from: route.query.from } : {}),
    returnTo: route.fullPath,
  } };
}

const lineHeading = ref<HTMLElement>();
const detailHeading = ref<HTMLElement>();
let trigger: HTMLElement | SVGElement | undefined;
async function selectObject(id: string) {
  const origin = document.activeElement;
  if (origin instanceof HTMLElement || origin instanceof SVGElement) trigger = origin;
  await router.push({ path: route.path, query: {
    ...route.query, object: id, tension: undefined, alarmId: undefined, alarmReturn: undefined,
  }, hash: route.hash });
  await nextTick();
  detailHeading.value?.focus({ preventScroll: true });
}
async function closeDetail() {
  await router.push({ path: route.path, query: {
    ...route.query, object: undefined, alarmId: undefined, alarmReturn: undefined,
  }, hash: route.hash });
  await nextTick();
  (trigger?.isConnected && trigger !== document.body ? trigger : lineHeading.value)?.focus({ preventScroll: true });
}
</script>

<template>
  <section class="press-overview" aria-label="整机总览">
    <div class="metrics" aria-label="生产摘要" role="group">
      <article class="panel metric">
        <div class="caption"><Layers aria-hidden="true" />整线工况</div>
        <strong>{{ stage }}</strong>
        <span class="sub" :class="{ warning: !fresh }">{{ snapshot.source === 'mock' ? 'Mock' : '设备' }} · {{ quality }}</span>
      </article>
      <article class="panel metric">
        <div class="caption"><Gauge aria-hidden="true" />实际线速度</div>
        <strong>{{ liveSpeed(snapshot) }} <small>m/min</small></strong>
        <span class="sub">目标速度 {{ reading(snapshot.targetSpeed, fresh) }} m/min</span>
      </article>
      <article class="panel metric">
        <div class="caption"><BookOpen aria-hidden="true" />当前生效配方</div>
        <strong class="recipe-name" :title="recipe?.name">{{ recipe?.name || '尚无生效配方' }}</strong>
        <span v-if="recipe" class="sub">v{{ recipe.version }} · {{ recipe.material || '材质未填写' }} · {{ recipe.units.length }} 组参与</span>
      </article>
      <article class="panel metric">
        <div class="caption"><Bell aria-hidden="true" />报警状态</div>
        <strong :class="{ warning: !alarmsKnown || activeAlarms.length }">
          {{ alarmsKnown ? (activeAlarms.length ? activeAlarms.length + ' 条活动报警' : '无活动报警') : '当前条件未知' }}
        </strong>
        <span class="sub">{{ store.serviceError ? '报警记录不可用' : '当前设备 · 活动条件' }}</span>
      </article>
    </div>

    <div class="workspace" :class="{ inspecting: hasRequest }">
      <section class="panel line-panel" aria-label="设备整线">
        <header class="panel-heading">
          <h2 ref="lineHeading" tabindex="-1">印刷整线</h2>
          <span class="sub">{{ structure.units }} 色组 · 放卷 {{ structure.unwind }} 轴 · 收卷 {{ structure.rewind }} 轴</span>
        </header>
        <GravureLine :structure="structure" :snapshot="snapshot" :selected="selected" @select="selectObject" />
      </section>

      <div class="material-row">
        <section class="panel tension-panel" aria-label="分区实际张力">
          <h3><Waves aria-hidden="true" />分区实际张力 <small>N</small></h3>
          <p v-if="!tensionEnabled" class="sub">本机未启用张力模块</p>
          <p v-else-if="!store.processState.engineering.zones.length" class="sub">暂无区段反馈</p>
          <template v-else>
            <dl class="zones">
              <div v-for="zone in store.processState.engineering.zones" :key="zone.id">
                <dt>{{ zone.name }} <small>{{ zone.id }}</small></dt>
                <dd>{{ reading(zone.actual, tensionQuality === 'valid' && zone.quality === 'valid') }}</dd>
              </div>
            </dl>
            <p v-if="tensionQuality !== 'valid'" class="sub warning">{{ tensionQuality ? qualityLabels[tensionQuality] : '张力质量未知' }}</p>
          </template>
        </section>
        <button v-for="side in reels" :key="side.id" type="button" class="panel reel-panel"
          :aria-label="side.label + '卷材详情'" :aria-pressed="selected === side.id" @click="selectObject(side.id)">
          <span class="card-title"><component :is="side.icon" aria-hidden="true" />{{ side.label }}卷材 <ArrowUpRight class="open-icon" aria-hidden="true" /></span>
          <span class="reel-diameter">{{ reading(side.working?.diameter, fresh) }} <small>mm</small></span>
          <span class="sub">当前卷径 · {{ fresh && side.working ? side.working.axis + ' 轴工作' : '工作轴待核对' }}</span>
        </button>
      </div>

      <aside v-if="hasRequest" class="panel details" aria-labelledby="press-object-title" @keydown.esc.stop="closeDetail">
        <header class="panel-heading">
          <h2 id="press-object-title" ref="detailHeading" tabindex="-1">{{ detailTitle }}</h2>
          <button type="button" class="close-detail" aria-label="关闭对象详情" @click="closeDetail"><X aria-hidden="true" /></button>
        </header>
        <div class="detail-content">
          <p v-if="!selected" role="status" class="notice">当前结构中没有此对象。请从整线重新选择。</p>
          <template v-else>
            <dl class="facts">
              <div><dt>对象标识</dt><dd>{{ store.device.id }} / {{ selected }}</dd></div>
              <div><dt>数据质量</dt><dd>{{ objectQuality }}</dd></div>
              <template v-if="unit">
                <div><dt>配方角色</dt><dd>{{ unitRole }}</dd></div>
                <div><dt>印色</dt><dd>{{ process?.units[unit.id]?.colorName || (fresh && unit.hasFeedback ? unit.colorName : '') || '—' }}</dd></div>
                <template v-if="follower && featureEnabled(config, 'registration')">
                  <div><dt>纵向偏差</dt><dd>{{ deviationText(deviationValid ? unit.deviation : null) }} mm</dd></div>
                  <div><dt>横向偏差</dt><dd>{{ deviationText(deviationValid ? unit.horizontalDeviation : null) }} mm</dd></div>
                </template>
              </template>
              <template v-if="reel">
                <div><dt>安装轴数</dt><dd>{{ reel.count }} 轴</dd></div>
                <div><dt>当前工作轴</dt><dd>{{ fresh && reel.working ? reel.working.axis + ' 轴' : '待核对' }}</dd></div>
                <div><dt>工作卷径</dt><dd>{{ reading(reel.working?.diameter, fresh) }} mm</dd></div>
                <div><dt>本卷计长</dt><dd>{{ reading(reel.working?.length, fresh) }} m</dd></div>
              </template>
              <div><dt>对象报警</dt><dd>{{ objectAlarm }}</dd></div>
            </dl>
            <p v-if="follower && fresh && unit?.signalReason" class="notice">{{ unit.signalReason }}</p>
            <p v-else-if="reference" class="sub detail-note">基准组不计算自身套准偏差。</p>
            <nav v-if="unit && (canPrepare || canTune || hasHistory)" class="detail-links" :aria-label="unit.id + ' 业务入口'">
              <RouterLink v-if="canPrepare" :to="destination('/preparation', { section: 'quality', unit: unit.id })">
                色组准备检查 <ArrowUpRight aria-hidden="true" />
              </RouterLink>
              <RouterLink v-if="canTune" :to="destination('/engineering', { section: 'quality', object: unit.id })">
                工艺调试 · 运行微调 <ArrowUpRight aria-hidden="true" />
              </RouterLink>
              <RouterLink v-if="hasHistory" :to="destination('/registration', { tab: 'history', trend: unit.id })">
                查看套准历史 <ArrowUpRight aria-hidden="true" />
              </RouterLink>
            </nav>
          </template>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.press-overview {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 16px;
  color: var(--ui-text);
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
.panel {
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--ui-border);
  border-radius: 16px;
  background: var(--ui-panel);
  box-shadow: var(--ui-shadow);
}
.metrics { display: grid; grid-template-columns: 1.05fr 1fr 1.5fr 1fr; gap: 16px; }
.metric { display: grid; align-content: start; gap: 7px; padding: 16px 24px; }
.caption, .card-title, h3 { display: flex; align-items: center; gap: 10px; }
.caption, .sub, small, dt { color: var(--ui-muted); }
.sub, small { font-size: 16px; }
.caption svg, .card-title svg, h3 svg { width: 21px; height: 21px; color: var(--ui-accent); }
.metric strong, .reel-diameter { font-weight: 650; font-size: 29px; line-height: 1.25; }
.recipe-name, .metric .sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.warning { color: var(--ui-warning); }
.workspace {
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) 166px;
  gap: 16px;
}
.workspace.inspecting { grid-template-columns: minmax(0, 1fr) 440px; }
.line-panel { grid-area: 1 / 1; display: grid; grid-template-rows: auto minmax(0, 1fr); overflow: hidden; --line-height: 100%; }
.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 12px 22px; min-height: 60px; border-bottom: 1px solid var(--ui-border); }
h2, h3, dl, dd, p { margin: 0; }
h2 { font-size: 24px; }
h3, .card-title { font-size: 20px; font-weight: 650; }
.material-row { grid-area: 2 / 1; min-width: 0; display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 16px; }
.tension-panel, .reel-panel { padding: 16px 22px; display: flex; flex-direction: column; justify-content: center; align-items: stretch; gap: 10px; }
.zones { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.zones dt { font-size: 16px; }
.zones dd { font-size: 26px; font-weight: 650; }
.reel-panel { font: inherit; color: inherit; text-align: left; cursor: pointer; }
.open-icon { margin-left: auto; }
.reel-panel[aria-pressed='true'], .detail-links a:hover, .reel-panel:hover { background: var(--ui-selected); border-color: var(--ui-accent); }
.details { grid-area: 1 / 2 / 3 / 3; display: flex; flex-direction: column; overflow: hidden; }
.details .panel-heading { padding-block: 8px; }
.close-detail, .detail-links a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  border: 1px solid var(--ui-border);
  border-radius: 8px;
  background: var(--ui-soft);
  color: var(--ui-text);
}
.close-detail { width: 48px; justify-content: center; cursor: pointer; }
.detail-content { padding: 8px 22px 20px; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.facts > div { display: grid; grid-template-columns: 6em minmax(0, 1fr); gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--ui-border); }
.facts dd { text-align: right; font-weight: 600; overflow-wrap: anywhere; }
.detail-note, .notice, .detail-links { margin-top: 16px; }
.notice { background: var(--ui-warning-bg); color: var(--ui-warning); border-left: 3px solid var(--ui-warning-border); padding: 10px 12px; }
.detail-links { display: grid; gap: 8px; }
.detail-links a { padding: 8px 14px; font-weight: 600; text-decoration: none; }
.detail-links svg { width: 18px; }
.press-overview :is(button, a, h2):focus-visible { outline: 3px solid var(--ui-accent); outline-offset: -3px; }
</style>
