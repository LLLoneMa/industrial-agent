<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';
import { Bell, ClipboardList, Ellipsis, Grid2X2, Radio, ScanLine, Settings2, SlidersHorizontal, Waves } from 'lucide-vue-next';
import ConsoleCircuits from './components/ConsoleCircuits.vue';
import PageReturnButton from './components/PageReturnButton.vue';
import FloatingKeyboard from './components/ui/FloatingKeyboard.vue';
import { featureEnabled } from './domain/features';
import type { Scenario } from './domain/machine';
import { globalMenus, menuCatalog, menuLabel, type MenuItem } from './domain/menuCatalog';
import { visibleMenuItems } from './domain/menuConfiguration';
import { bilingual, locale, setLocale, uiText as t } from './i18n';
import { authenticatedDestination, pageClosePath } from './navigation';
import { useWorkbench } from './stores/workbench';

const router = useRouter();
const route = useRoute();
const store = useWorkbench();
const active = computed(() => String(route.params.view));
const config = computed(() => store.activeConfig);
const icons = {
  overview: Grid2X2, registration: Radio, tension: Waves, preparation: ClipboardList,
  engineering: Settings2, lock: ScanLine, alarms: Bell,
};
const lockItem: MenuItem = { id: 'lock', label: '检测与锁标', feature: 'registration' };
function available(item: MenuItem) {
  return Object.hasOwn(icons, item.id) && (!item.feature || featureEnabled(config.value, item.feature)) &&
    (item.access !== 'engineering' || store.canEngineer);
}
function menu(group: 'navigation' | 'shortcuts' | 'more') {
  return visibleMenuItems(config.value, group, menuCatalog(config.value, group), item => item.id).filter(available);
}
const navigation = computed(() => menu('navigation'));
const shortcuts = computed(() => menu('shortcuts').slice(0, 3));
const moreItems = computed(() => [...menu('more'), ...(available(lockItem) ? [lockItem] : [])]);
const icon = (id: string) => icons[id as keyof typeof icons];
const title = computed(() => {
  const item = active.value === 'lock' ? lockItem : globalMenus.find(item => item.id === active.value);
  return item ? menuLabel(config.value, item) : '整机总览';
});
const valid = computed(() => store.snapshot.quality === 'valid');
const stateLabel = computed(() => !valid.value ? '数据无效或过期' : store.snapshot.running ? '模拟运行' : '模拟停止');
const activeAlarms = computed(() => store.alarmRecords.filter(a => a.active && (!a.deviceId || a.deviceId === store.device.id)).length);
const scale = ref(1);
function fit() { scale.value = Math.min(window.innerWidth / 1920, window.innerHeight / 1080); }
function activity(event: Event) { if (event.isTrusted) store.recordUserActivity(false); }
let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  fit();
  window.addEventListener('resize', fit);
  store.tick();
  timer = setInterval(store.tick, 500);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener('resize', fit);
});

const more = ref<HTMLDialogElement>();
const scenes = ref<HTMLDialogElement>();
const sceneOptions: { id: Scenario; label: string }[] = [
  { id: 'stopped', label: '模拟停止' }, { id: 'running', label: '模拟运行' },
  { id: 'deviation', label: '偏差超限' }, { id: 'offline', label: '通信中断' },
];
const menuOpen = computed(() => store.identity.active && route.query.menu === 'more');
const origin = computed(() => {
  const { menu: _, ...query } = route.query;
  return router.resolve({ path: route.path, query, hash: route.hash });
});
function dismissMore() { return router.replace(origin.value.fullPath); }
watchEffect(() => {
  if (more.value && more.value.open !== menuOpen.value) {
    if (menuOpen.value) more.value.showModal();
    else more.value.close();
  }
}, { flush: 'post' });

function navigate(id: string) {
  if (!store.identity.active) return;
  const source = origin.value;
  const path = '/' + id;
  const visit = menuOpen.value ? router.replace : router.push;
  if (path === source.path) {
    if (menuOpen.value) void dismissMore();
    return;
  }
  // Reuse the matching ancestor when moving back through a chain of workspaces.
  let parent = pageClosePath(source);
  const seen = new Set<string>();
  while (!seen.has(parent)) {
    seen.add(parent);
    const previous = router.resolve(parent);
    if (previous.path === path) { void visit(parent); return; }
    parent = pageClosePath(previous);
  }

  const query = { ...(store.preview ? { preview: '1', from: route.query.from } : {}), returnTo: source.fullPath };
  // Some child close buttons use the shared cross-page return field for origins
  // outside their own workbench (e.g. registration opened from preparation).
  const to = { path, query };
  if (id !== 'overview' && pageClosePath(router.resolve(to)) !== source.fullPath) {
    void visit({ path, query: { ...query, helpReturn: source.fullPath } });
  } else {
    void visit(to);
  }
}
function resumeDemo() {
  store.reauthenticateDemoIdentity();
  const destination = authenticatedDestination(route, store);
  if (destination) void router.replace(destination);
}
watch(() => store.identity.active, active => {
  if (!active) scenes.value?.close();
});
watch(() => store.canEngineer, allowed => {
  if (store.identity.active && !allowed && active.value === 'engineering') {
    void router.replace('/preparation?section=production');
  }
});
watchEffect(() => {
  document.documentElement.lang = locale.value === 'en' ? 'en' : 'zh-CN';
  document.title = t(title.value) + ' · ' + t('凹版印刷机');
});
</script>

<template>
  <div class="unified-console hmi-element frame press-shell" data-background="silver"
    :style="{ '--screen-scale': scale }" @pointerdown.capture="activity" @keydown.capture="activity">
    <ConsoleCircuits />
    <header class="topbar">
      <button type="button" class="brand" :aria-label="t('整机总览')" :disabled="!store.identity.active" @click="navigate('overview')">
        <span>印</span><div><b>GRAVURE</b><small>PRESS HMI</small></div>
      </button>
      <div class="machine-title"><h1>{{ t(title) }}</h1><span>{{ store.device.id }} / {{ config.structure.units }} {{ t('色凹版印刷机') }}</span></div>
      <span class="machine-status" :class="{ warn: !valid }">{{ t(stateLabel) }}</span>
      <button v-if="store.identity.active && active === 'overview' && route.query.alarmId" class="button alarm-return" @click="router.replace(pageClosePath(route))">{{ t('返回报警中心') }}</button>
      <select class="language" :aria-label="t('界面语言')" :value="locale" @change="setLocale(($event.target as HTMLSelectElement).value === 'en' ? 'en' : 'zh')">
        <option value="zh">中文</option><option value="en">English</option>
      </select>
      <div class="source"><b>{{ bilingual('本地 Mock', 'Local Mock') }}</b><small>{{ t('无真实设备连接') }}</small></div>
      <div v-if="store.identity.active" class="account"><b>{{ t(store.identity.name) }}</b><small>{{ t(store.role === 'admin' ? '管理员' : store.role === 'technician' ? '机长／工艺' : '操作员') }}</small></div>
      <button v-if="store.identity.active" class="session" @click="store.expireDemoIdentity()">{{ t('退出登录') }}</button>
      <button class="alarms" :disabled="!store.identity.active" @click="navigate('alarms')">
        <Bell :size="22" />{{ t('报警') }} <b>{{ valid && !store.serviceError ? activeAlarms : '—' }}</b>
      </button>
    </header>

    <main>
      <section v-if="!store.identity.active" class="card host-page">
        <h2>{{ t('会话已失效') }}</h2>
        <button class="button" @click="resumeDemo">{{ t('进入本地演示') }}</button>
      </section>
      <section v-else-if="active === 'tension'" class="card press-tension">
        <header><h2>{{ t(title) }}</h2><PageReturnButton label="返回来源页面" :to="pageClosePath(route)" /></header>
        <RouterView />
      </section>
      <RouterView v-else :key="active" />
    </main>
    <footer class="page-meta"><span>GRAVURE HMI · {{ t('前端 Mock') }}</span><span>500 ms {{ t('更新') }} · 1920 × 1080</span></footer>
    <aside v-if="store.identity.active" class="dock">
      <small class="nav-label">{{ t('页面导航') }}</small>
      <nav class="navigation" :aria-label="t('页面导航')">
        <button v-for="item in navigation" :key="item.id" :class="{ active: active === item.id }"
          :aria-current="active === item.id ? 'page' : undefined" @click="navigate(item.id)">
          <i><component :is="icon(item.id)" :size="20" /></i>{{ t(menuLabel(config, item)) }}
        </button>
        <button aria-haspopup="dialog" :aria-expanded="menuOpen" @click="router.push('/more')"><i><Ellipsis :size="20" /></i>{{ t('更多') }}</button>
      </nav>
      <small class="shortcut-label">{{ t('快捷操作') }}</small>
      <nav class="shortcuts" :aria-label="t('快捷操作')">
        <button v-for="item in shortcuts" :key="item.id" @click="navigate(item.id)">
          <component :is="icon(item.id)" :size="20" />{{ t(menuLabel(config, item)) }}
        </button>
        <button class="scenes" :disabled="store.preview" @click="scenes?.showModal()"><SlidersHorizontal :size="20" />{{ t('演示场景') }}</button>
      </nav>
    </aside>

    <dialog ref="more" class="scene-dialog press-menu" aria-labelledby="more-title" @cancel.prevent="dismissMore">
      <h2 id="more-title">{{ t('更多') }}</h2>
      <div class="press-menu-items">
        <button v-for="item in moreItems" :key="item.id" :aria-current="active === item.id ? 'page' : undefined" @click="navigate(item.id)">
          <component :is="icon(item.id)" :size="21" />{{ t(menuLabel(config, item)) }}
        </button>
      </div>
      <button @click="dismissMore">{{ t('关闭') }}</button>
    </dialog>
    <dialog ref="scenes" class="scene-dialog" aria-labelledby="scene-title">
      <h2 id="scene-title">{{ t('演示场景') }}</h2>
      <label>{{ t('相位反馈') }}
        <select v-model="store.demoOutcomes.phase" :aria-label="t('相位反馈')">
          <option value="success">{{ t('成功') }}</option><option value="partial">{{ t('部分失败') }}</option>
          <option value="interrupted">{{ t('中断') }}</option><option value="timeout">{{ t('超时') }}</option>
        </select>
      </label>
      <button v-for="s in sceneOptions" :key="s.id" :aria-pressed="s.id === store.scenario" @click="store.scenario = s.id; scenes?.close()">{{ t(s.label) }}</button>
      <button @click="scenes?.close()">{{ t('关闭') }}</button>
    </dialog>
  </div>
  <FloatingKeyboard v-if="store.identity.active" />
</template>

<style scoped>
.press-shell .brand { border: 0; padding: 0; background: transparent; text-align: left; }
.press-shell .source { padding-left: 14px; }
.press-shell .account { left: 1430px; max-width: 172px; }
.alarm-return { position: absolute; left: 806px; top: 21px; }
.press-tension { display: grid; grid-template-rows: auto minmax(0,1fr); height: 100%; padding: 16px 20px; gap: 12px; box-sizing: border-box; }
.press-tension > header { display: flex; align-items: center; justify-content: space-between; }
.press-menu-items { display: grid; grid-template-columns: repeat(2, minmax(180px,1fr)); gap: 10px; margin-top: 16px; }
.press-menu-items button { display: flex; align-items: center; gap: 12px; min-height: 52px; margin: 0; font-size: 17px; }
.press-menu-items [aria-current="page"] { border-color: var(--ui-accent); color: var(--ui-accent); }
</style>
