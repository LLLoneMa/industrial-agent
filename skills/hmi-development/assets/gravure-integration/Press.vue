<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GravureLine from './line/GravureLine.vue';
import { structure, usePress, type Action } from './usePress';
import { Report } from './pages';
import './theme.css';

const route = useRoute(),
  router = useRouter();
const preview = typeof document !== 'undefined' && !!document.querySelector('meta[name="ia-preview"]');
const { frame, snapshot, send, pending, status, message } = usePress();
const tabs = [
  '整机总览',
  '生产准备',
  '工艺调试',
  '套准监测',
  '套准历史',
  '报警记录',
  ...(Report ? ['套准统计'] : []),
];
const tab = computed(() => tabs.find((t) => t === route.query.page) ?? tabs[0]);
const selected = computed(() => String(route.query.object ?? 'PU1'));
const unit = computed(() => snapshot.value.units.find((u) => u.id === selected.value));
const reel = computed(() =>
  selected.value === 'unwinder' ? '放卷' : selected.value === 'rewinder' ? '收卷' : '',
);
function open(page: string, object = selected.value) {
  void router.replace({ path: '/gravure', query: { page, object } });
}
const participating = computed(() => snapshot.value.units.filter((u) => u.participating).map((u) => u.id));
const alarms = computed(() => snapshot.value.units.filter((u) => u.alarm));
const draft = ref<string[]>([]);
const disabled = computed(() => !frame.value || pending.value);
const editBlocked = computed(() => disabled.value || !!frame.value?.speed || !!alarms.value.length);
watch(
  () => frame.value?.session + '/' + participating.value.join(','),
  () => {
    draft.value = participating.value.slice();
  },
);
const mask = computed(() => draft.value.reduce((m, id) => m | (1 << (Number(id.slice(2)) - 1)), 0));
const log: Record<Action, string> = {
  start: '启动仿真',
  stop: '停止仿真',
  fault: '模拟报警',
  clear: '复位报警',
  recipe: '切换配方',
  trim: '套准修正',
};
const trend = computed(() =>
  (frame.value?.history ?? []).map((row) => ({ time: row.time, value: row.values[selected.value] })),
);
const segments = computed(() =>
  trend.value
    .map((p, i) => {
      const prev = trend.value[i - 1];
      if (!prev || prev.value == null || p.value == null) return '';
      return (
        'M' + (i - 1) * 8 + ' ' + (80 - prev.value * 1500) + ' L' + i * 8 + ' ' + (80 - p.value * 1500)
      );
    })
    .join(' '),
);
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(3));
const clock = (n: number) => new Date(n).toLocaleTimeString('zh-CN', { hour12: false });
</script>
<template>
  <main class="press">
    <header>
      <div>
        <strong>凹版印刷 · {{ structure.units }} 色</strong><small>本地仿真 · 未连接设备</small>
      </div>
      <span role="status" :class="{ bad: !frame }">{{ status }}</span>
      <div class="controls">
        <a v-if="preview" href="/">只读诊断</a>
        <button class="primary" :disabled="editBlocked" @click="send('start')">启动仿真</button>
        <button :disabled="disabled || !snapshot.running" @click="send('stop')">停止仿真</button>
      </div>
    </header>
    <p v-if="!frame && !preview" role="note">
      请从工程的凹印仿真服务进入。普通 HMI sim 不提供仿真接口，启动方式见工程的 gravure-demo.md。
    </p>
    <nav aria-label="凹印工作区">
      <button v-for="t in tabs" :key="t" :aria-pressed="tab === t" @click="open(t)">{{ t }}</button>
    </nav>
    <div class="metrics">
      <article>
        线速度 <b>{{ frame?.speed ?? '—' }} <small>m/min</small></b>
      </article>
      <article>
        安装结构
        <b>{{ structure.units }} 色组 · 放卷 {{ structure.unwind }} 轴 · 收卷 {{ structure.rewind }} 轴</b>
      </article>
      <article>
        生效配方 <b>{{ frame ? participating.length : '—' }} 组参与</b>
      </article>
      <article>
        活动报警 <b :class="{ bad: alarms.length }">{{ frame ? alarms.length : '—' }}</b>
      </article>
    </div>
    <p class="notice" aria-live="polite">
      {{
        !frame
          ? status + '，数据无效，已禁用操作。'
          : message || '选择整线中的对象，查看配方角色与套准反馈。'
      }}
    </p>
    <div class="work">
      <article>
        <template v-if="tab === '整机总览'">
          <h2>印刷整线 <small>比例示意</small></h2>
          <GravureLine
            :structure="structure"
            :snapshot="snapshot"
            :selected="selected"
            @select="open(tab, $event)"
          />
        </template>
        <template v-else-if="tab === '生产准备'">
          <h2>配方参与组</h2>
          <p>停机后勾选参与组，序号最小的参与组为基准。</p>
          <div class="choices">
            <label v-for="u in snapshot.units" :key="u.id"
              ><input v-model="draft" type="checkbox" :value="u.id" :disabled="editBlocked" />
              {{ u.id }}</label
            >
          </div>
          <button class="primary" :disabled="editBlocked || !mask" @click="send('recipe', mask)">
            应用仿真配方
          </button>
        </template>
        <template v-else-if="tab === '套准历史'">
          <h2>{{ selected }} · 纵向偏差 <small>mm</small></h2>
          <svg viewBox="0 0 720 160" role="img" aria-label="纵向偏差历史">
            <path d="M0 80H720" stroke="#9dadb8" stroke-dasharray="4 5" />
            <path :d="segments" fill="none" stroke="var(--press-primary)" stroke-width="3" />
          </svg>
          <p v-if="!segments.trim()">所选对象暂无连续偏差采样</p>
          <p v-else>
            最近 {{ trend.length }} 次采样 · {{ clock(trend[0].time) }} 至
            {{ clock(trend[trend.length - 1].time) }}
          </p>
        </template>
        <template v-else-if="tab === '报警记录'">
          <h2>活动报警与操作记录</h2>
          <p class="bad" v-for="a in alarms" :key="a.id">{{ a.id }} 模拟故障</p>
          <button :disabled="disabled || snapshot.running || !alarms.length" @click="send('clear')">
            复位报警
          </button>
          <p v-for="e in frame?.events.slice().reverse()" :key="e.time">
            {{ clock(e.time) }} · 已受理 {{ log[e.action] }}
            {{ ['fault', 'trim'].includes(e.action) ? 'PU' + e.value : '' }}
          </p>
        </template>
        <component
          v-else-if="tab === '套准统计' && Report"
          :is="Report"
          :history="frame?.history ?? []"
          :selected="selected"
        />
        <template v-else>
          <h2>{{ tab }} <small>偏差单位 mm</small></h2>
          <table>
            <thead>
              <tr>
                <th>色组</th>
                <th>角色</th>
                <th>纵向</th>
                <th>横向</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in snapshot.units" :key="u.id">
                <td>
                  <button :aria-pressed="u.id === selected" @click="open(tab, u.id)">{{ u.id }}</button>
                </td>
                <td>{{ u.reference ? '基准' : u.participating ? '跟随' : '未参与' }}</td>
                <td>{{ fmt(u.deviation) }}</td>
                <td>{{ fmt(u.horizontalDeviation) }}</td>
              </tr>
            </tbody>
          </table>
        </template>
      </article>
      <article class="detail">
        <h2>{{ selected }}</h2>
        <p v-if="!frame">等待有效回读</p>
        <p v-else-if="reel">
          {{ reel }} · {{ selected === 'unwinder' ? structure.unwind : structure.rewind }} 轴
        </p>
        <template v-else-if="unit">
          <p>{{ unit.reference ? '配方基准组' : unit.participating ? '参与组 · 跟随' : '未参与本单' }}</p>
          <p>纵向偏差　{{ fmt(unit.deviation) }} mm</p>
          <p>横向偏差　{{ fmt(unit.horizontalDeviation) }} mm</p>
          <button @click="open('套准历史')">查看套准历史</button>
          <button
            v-if="tab === '工艺调试'"
            :disabled="disabled || !unit.participating || unit.reference || !!alarms.length"
            @click="send('trim', Number(unit.id.slice(2)))"
          >
            模拟套准修正
          </button>
          <button
            :disabled="disabled || !unit.participating || !!alarms.length"
            @click="send('fault', Number(unit.id.slice(2)))"
          >
            注入仿真报警
          </button>
        </template>
        <p v-else>当前结构中没有此对象</p>
      </article>
    </div>
  </main>
</template>
<style scoped>
.press {
  min-height: 100vh;
  background: #eef3f6;
  color: #213a4b;
  padding: 20px 2.4vw;
  font:
    16px/1.5 system-ui,
    sans-serif;
  --line-height: clamp(250px, 28vw, 440px);
}
header,
.controls,
nav,
.choices {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
header {
  justify-content: space-between;
}
strong {
  font-size: 24px;
  font-weight: 650;
  margin-right: 18px;
}
header span {
  color: #147663;
  margin-left: auto;
}
small,
.notice {
  color: #526877;
  font-size: 14px;
  font-weight: 400;
}
nav {
  margin: 18px 0;
  gap: 6px;
}
button,
label {
  font: inherit;
  border: 1px solid #c9d6de;
  background: #fff;
  color: #234354;
  padding: 9px 17px;
  border-radius: 7px;
  min-height: 44px;
  cursor: pointer;
}
button:hover:not(:disabled) {
  border-color: var(--press-primary);
  box-shadow: 0 1px 5px #23435524;
}
button.primary,
button[aria-pressed='true'] {
  background: var(--press-primary);
  color: white;
  border-color: transparent;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.metrics,
.work {
  display: grid;
  gap: 14px;
  grid-template-columns: 1fr 2fr 1fr 1fr;
}
article {
  background: #fff;
  border-radius: 12px;
  border: 1px solid #dce5eb;
  padding: 18px 20px;
  min-width: 0;
}
.metrics article {
  color: #546c79;
}
.metrics b {
  display: block;
  color: #183349;
  font-size: clamp(17px, 1.5vw, 24px);
  margin-top: 5px;
  font-variant-numeric: tabular-nums;
}
.bad,
.metrics b.bad {
  color: #b63720;
}
.notice {
  margin: 12px 0;
}
.work {
  grid-template-columns: minmax(0, 1fr) minmax(238px, 20%);
  align-items: start;
}
h2 {
  font-size: 19px;
  font-weight: 650;
  margin: 0 0 16px;
}
.detail button {
  width: 100%;
  margin-top: 10px;
}
.choices {
  margin: 16px 0;
}
input {
  accent-color: var(--press-primary);
  width: 18px;
  height: 18px;
  vertical-align: middle;
}
table {
  width: 100%;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
td,
th {
  padding: 6px;
}
svg {
  width: 100%;
  background: #f7fafc;
}
@media (max-width: 940px) {
  .metrics {
    grid-template-columns: 1fr 1fr;
  }
  .work {
    grid-template-columns: 1fr;
  }
  .press {
    padding: 12px;
  }
  .detail button {
    width: auto;
    margin-right: 8px;
  }
}
</style>
