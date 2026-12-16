<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Bell, CircleHelp, Grid2X2, Radio, Waves, Ellipsis, SlidersHorizontal } from 'lucide-vue-next';
import RegistrationMonitor from './components/RegistrationMonitor.vue';
import LockMarkPage from './components/LockMarkPage.vue';
import ConsoleCircuits from './components/ConsoleCircuits.vue';
import { setScenario, tick, useWorkbench } from './stores/workbench';
import { locale, setLocale, uiText as t } from './i18n';
import { monitorConfig } from './monitor-config';
import { publishedMachineStructure } from './machineStructure';
import type { Scenario } from './domain/machine';

const store = useWorkbench(), router = useRouter(), route = useRoute();
const nav = [
  { id: 'overview', label: '整机总览', icon: Grid2X2 },
  { id: 'registration', label: '套准监测', icon: Radio },
  { id: 'tension', label: '张力与卷材', icon: Waves },
  { id: 'more', label: '更多', icon: Ellipsis },
];
const shortcuts = [nav[1], nav[2], { id: 'alarms', label: '报警中心', icon: Bell }];
const titles: Record<string,string> = Object.fromEntries([...nav, ...shortcuts].map(item => [item.id,item.label]));
Object.assign(titles, { lock: '检测与锁标', preparation: '启动与运行', help: '帮助', account: '账户' });
const active = computed(() => route.path.slice(1));
const title = computed(() => titles[active.value] ?? '套准监测');
const running = computed(() => store.snapshot.running);
const stateLabel = computed(() => store.snapshot.quality !== 'valid' ? '数据无效或过期' : running.value ? '模拟运行' : '模拟停止');
const scale = ref(1);
function fit() { scale.value = Math.min(innerWidth / 1920, innerHeight / 1080); }
let timer: ReturnType<typeof setInterval>;
onMounted(() => { fit(); window.addEventListener('resize', fit); tick(); timer = setInterval(tick, 500); });
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', fit); });
const scenarioDialog = ref<HTMLDialogElement>();
const scenes: {id: Scenario; label: string}[] = [
  {id:'stopped',label:'模拟停止'}, {id:'running',label:'模拟运行'}, {id:'deviation',label:'偏差超限'}, {id:'offline',label:'通信中断'},
];
function chooseScene(id: Scenario) { setScenario(id); scenarioDialog.value?.close(); }
function navigate(id: string) {
  if (active.value === id) return;
  if (id === 'registration') { router.push('/registration'); return; }
  router.push({ path: '/' + id, query: { returnTo: route.fullPath } });
}
function resumeMonitor() {
  const from = route.query.returnTo;
  router.push(typeof from === 'string' && /^\/(registration|lock)(?:\?|$)/.test(from) ? from : '/registration');
}
</script>

<template>
  <div class="unified-console hmi-element frame" data-background="silver" :style="{ '--screen-scale': scale }">
    <ConsoleCircuits />
    <header class="topbar">
      <a href="#/overview" class="brand" :aria-label="t('整机总览')">
        <span aria-hidden="true"><Grid2X2 :size="26" /></span>
        <div><b>{{ t('凹版印刷') }}</b><small>GRAVURE HMI</small></div>
      </a>
      <div class="machine-title"><h1>{{ t(title) }}</h1><span>{{ monitorConfig.deviceId }} / {{ monitorConfig.units }} {{ t('色凹版印刷机') }}</span></div>
      <span class="machine-status" :class="{warn:store.snapshot.quality !== 'valid'}">• {{ t(stateLabel) }}</span>
      <select class="language" :value="locale" :aria-label="t('界面语言')" @change="setLocale(($event.target as HTMLSelectElement).value === 'en' ? 'en':'zh')"><option value="zh">中文</option><option value="en">English</option></select>
      <div class="source"><b>● {{ t('演示 · 未连接设备') }}</b><small>500 ms {{ t('更新') }}</small></div>
      <button class="shell-help" :aria-label="t('帮助')" @click="navigate('help')"><CircleHelp :size="21"/></button>
      <div class="account"><b>{{ t('演示管理员') }}</b><small>{{ t('管理员') }} · {{ t('内置标准') }}</small></div>
      <button class="session" @click="navigate('account')">{{ t('退出登录') }}</button>
      <button class="alarms" @click="navigate('alarms')"><Bell :size="22"/>{{ t('报警') }} <b>{{ store.snapshot.units.filter(u=>u.alarm).length }}</b></button>
    </header>
    <main>
      <RegistrationMonitor v-if="active === 'registration'" />
      <LockMarkPage v-else-if="active === 'lock'"/>
      <section v-else class="card host-page">
        <h2>{{ t(title) }}</h2><p>{{ t('宿主页面入口，客户项目可在此接入对应功能。') }}</p>
        <button @click="resumeMonitor">{{ t('返回套准监测') }}</button>
      </section>
    </main>
    <footer class="page-meta"><span>HMI　v0.1.0 · {{ t('前端 Mock') }}</span><span>{{ t(publishedMachineStructure ? '宿主已发布机型' : '本机独立配置') }}　 ·　 {{ t('屏幕 / 页面') }} 1920 × 1080　 ·　 {{ t('无真实设备连接') }}</span></footer>
    <aside class="dock"><small class="nav-label">{{ t('页面导航') }}</small><nav class="navigation">
      <button v-for="item in nav" :key="item.id" :class="{active:active === item.id}" @click="navigate(item.id)"><i><component :is="item.icon" :size="20"/></i>{{ t(item.label) }}</button>
    </nav><small class="shortcut-label">{{ t('快捷操作') }}</small><nav class="shortcuts">
      <button v-for="item in shortcuts" :key="item.id" @click="navigate(item.id)"><component :is="item.icon" :size="20"/>{{ t(item.label) }}</button>
      <button class="scenes" @click="scenarioDialog?.showModal()"><SlidersHorizontal :size="20"/>{{ t('演示场景') }}</button>
    </nav></aside>
    <dialog ref="scenarioDialog" class="scene-dialog"><h2>{{ t('演示场景') }}</h2>
      <button v-for="s in scenes" :key="s.id" :aria-pressed="s.id===store.scenario" @click="chooseScene(s.id)">{{ t(s.label) }}</button>
      <button @click="scenarioDialog?.close()">{{ t('关闭') }}</button>
    </dialog>
  </div>
</template>
