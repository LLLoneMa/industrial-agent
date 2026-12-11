<script setup lang="ts">
import { computed, useId, ref, onMounted, onUnmounted } from "vue";
import type { Structure } from "./types";
import type { Snapshot } from "./types";
import {
  configuredUnits,
  machineObjectStatus,
  machineObjectMoving,
} from "./unitPresentation";
import SvgMetalRoller from "./SvgMetalRoller.vue";
const props = defineProps<{
  structure: Structure;
  snapshot: Snapshot;
  selected: string;
}>();
defineEmits<{ select: [id: string] }>();
const uid = `machine-${useId().replace(/:/g, "")}`;
const paint = (name: string) => `url(#${uid}-${name})`;
const width = computed(() => (props.structure.units + 2) * 110);
const running = computed(
  () =>
    props.snapshot.running &&
    props.snapshot.quality === "valid" &&
    Number.isFinite(props.snapshot.speed) && props.snapshot.speed > 0,
);
const objects = computed(() =>
  [
    {
      id: "unwinder",
      label: "放卷",
      axes: props.structure.unwind,
      color: "",
    },
    ...configuredUnits(props.structure, props.snapshot).map((unit) => ({
      id: unit.id,
      label: unit.id,
      axes: 0,
      color: unit.color,
    })),
    {
      id: "rewinder",
      label: "收卷",
      axes: props.structure.rewind,
      color: "",
    },
  ].map((object) => ({
    ...object,
    status: machineObjectStatus(props.snapshot, object.id),
    moving: machineObjectMoving(props.snapshot, object.id),
  })),
);
const web = computed(
  () =>
    `M55 155 Q110 155 165 169 H${width.value - 165} Q${width.value - 110} 169 ${width.value - 55} 155`,
);
// Match the reference's speed-integrated belt motion, scaled to our station spacing.
const travel = ref<Record<string, number>>({});
const arrowOffset = ref(0);
const edgeOffset = ref(0);
const pulseTime = ref(0);
const reduceMotion = ref(false);
const arrowSpacing = (156 * 110) / 117;
let frame = 0;
let previous: number | undefined;
let media: MediaQueryList | undefined;
const syncMotion = () => {
  reduceMotion.value = media?.matches ?? false;
};
function animate(time: number) {
  const dt =
    previous === undefined ? 0 : Math.min((time - previous) / 1000, 0.1);
  previous = time;
  if (running.value && !reduceMotion.value && !document.hidden) {
    const distance = (props.snapshot.speed / 60) * 200 * (110 / 117) * dt;
    for (const object of objects.value) {
      if (object.moving) travel.value[object.id] = (travel.value[object.id] ?? 0) + distance;
    }
    arrowOffset.value = (arrowOffset.value + distance) % arrowSpacing;
    edgeOffset.value = (edgeOffset.value + distance) % 30;
    pulseTime.value = (pulseTime.value + dt) % 18;
  }
  frame = requestAnimationFrame(animate);
}
onMounted(() => {
  media = window.matchMedia("(prefers-reduced-motion: reduce)");
  syncMotion();
  media.addEventListener("change", syncMotion);
  frame = requestAnimationFrame(animate);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  media?.removeEventListener("change", syncMotion);
});
</script>
<template>
  <svg
    class="machine-svg metal-machine"
    :class="{ 'is-running': running }"
    :viewBox="`0 0 ${width} 320`"
    role="group"
    :aria-label='"SVG整机兼容视图，金属辊筒与独立墨槽"'
  >
    <defs>
      <linearGradient :id="`${uid}-base`" x2="0" y2="1">
        <stop stop-color="#d5e3eb" />
        <stop offset="1" stop-color="#91acbc" />
      </linearGradient>
      <linearGradient :id="`${uid}-stand`">
        <stop stop-color="#7897aa" />
        <stop offset=".45" stop-color="#d3e2e9" />
        <stop offset="1" stop-color="#8ca8b9" />
      </linearGradient>
      <linearGradient :id="`${uid}-web`" x2="0" y2="1">
        <stop stop-color="#dbf9fc" />
        <stop offset=".45" stop-color="#f2fdff" />
        <stop offset="1" stop-color="#a1dce8" />
      </linearGradient>
      <clipPath :id="`${uid}-arrow-clip`">
        <rect x="165" y="160" :width="width - 330" height="18" />
      </clipPath>
    </defs>
    <!-- Rear supports stay behind the web and roller faces. -->
    <g
      v-for="(object, i) in objects"
      :key="`stand-${object.id}`"
      :transform="`translate(${55 + i * 110},0)`"
      aria-hidden="true"
    >
      <ellipse cx="6" cy="268" rx="47" ry="7" fill="#8ba5b5" opacity=".15" />
      <path d="M-42 253 L-31 244 H47 L37 253Z" fill="#d8e5ec" />
      <path d="M-42 253 H37 V263 H-42Z" :fill="paint('base')" />
      <path d="M37 253 L47 244 V254 L37 263Z" fill="#849faf" />
      <rect
        x="-32"
        y="117"
        width="8"
        height="128"
        rx="2"
        :fill="paint('stand')"
      />
      <rect
        x="29"
        y="112"
        width="8"
        height="133"
        rx="2"
        :fill="paint('stand')"
      />
      <path d="M-28 234 H33" stroke="#829eae" stroke-width="7" />
    </g>
    <path :d="web" fill="none" stroke="#9ad5df" stroke-width="19" />
    <path :d="web" fill="none" :stroke="paint('web')" stroke-width="16" />
    <g
      aria-hidden="true"
      fill="none"
      stroke="#529eb5"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      pointer-events="none"
    >
      <g :clip-path="paint('arrow-clip')">
        <g class="web-arrows" :transform="`translate(${arrowOffset} 0)`">
          <path
            v-for="n in Math.ceil(width / arrowSpacing) + 1"
            :key="n"
            :d="`M${(n - 1) * arrowSpacing - 12} 165 l4 4 l-4 4 m6 -8 l4 4 l-4 4`"
          />
        </g>
      </g>
      <path
        v-for="y in [160, 178]"
        :key="`edge-${y}`"
        :d="`M165 ${y} H${width - 165}`"
        stroke="#69b9ce"
        stroke-width="1"
        stroke-dasharray="12 18"
        :stroke-dashoffset="-edgeOffset"
      />
      <g
        v-for="n in structure.units - 1"
        :key="`pulse-${n}`"
        :opacity="
          reduceMotion
            ? 0.65
            : 0.12 +
              0.88 *
                ((1 + Math.cos((pulseTime * Math.PI * 2) / 1.8 - n * 0.28)) /
                  2) **
                  2
        "
      >
        <path
          v-for="y in [160, 178]"
          :key="y"
          :transform="`translate(${110 + n * 110} ${y})`"
          d="M-7 -3 L-2 0 L-7 3 M0 -3 L5 0 L0 3"
          stroke-width="1"
        />
      </g>
    </g>
    <g
      v-for="(object, i) in objects"
      :key="object.id"
      :transform="`translate(${55 + i * 110},0)`"
      class="svg-object metal-object"
      tabindex="0"
      role="button"
      :aria-pressed="selected === object.id"
      :aria-label="`${object.label}，查看详情`"
      :aria-description="object.status.description"
      :data-object-id="object.id"
      :data-state="object.status.kind"
      @click="$emit('select', object.id)"
      @keydown.enter="$emit('select', object.id)"
      @keydown.space.prevent="$emit('select', object.id)"
    >
      <rect
        class="focus-ring"
        x="-49"
        y="64"
        width="101"
        height="220"
        rx="9"
        :fill="selected === object.id ? '#48b5ce20' : 'transparent'"
        :stroke="
          selected === object.id ? 'var(--ui-accent, #087d9c)' : 'transparent'
        "
        :stroke-width="selected === object.id ? 3 : 1"
      />
      <text
        y="57"
        text-anchor="middle"
        font-size="13"
        font-weight="600"
        fill="#4f697c"
      >
        {{ object.label }}
      </text>
      <template v-if="object.axes === 0">
        <path
          d="M-36 232 L-29 221 H42 L35 232Z"
          fill="#e4eff5"
          stroke="#b7cedb"
          stroke-width=".7"
        />
        <path d="M-36 232 H35 L31 245 H-32Z" :fill="paint('base')" />
        <path d="M35 232 L42 221 L38 235 L31 245Z" fill="#87a4b5" />
        <path d="M-30 227 H35 L30 239 H-27Z" :fill="object.color" />
        <path
          d="M-30 227 H35"
          stroke="#fff"
          stroke-opacity=".65"
          stroke-width="2"
        />
        <SvgMetalRoller :y="132" :radius="33" :travel="travel[object.id] ?? 0" :running="object.moving" reverse />
        <SvgMetalRoller :y="198" :radius="31" :travel="travel[object.id] ?? 0" :running="object.moving" />
      </template>
      <template v-else>
        <SvgMetalRoller :y="120" :radius="43" :travel="travel[object.id] ?? 0" :running="object.moving" reel />
        <template v-if="object.axes === 2">
          <SvgMetalRoller :y="214" :radius="30" :running="false" reel reverse />
          <text x="37" y="219" font-size="9" fill="#7d95a5">B</text>
        </template>
        <text x="-38" y="83" font-size="9" fill="#648b9b">A</text>
      </template>
      <path
        v-if="selected === object.id"
        d="M-43 265 H39 L48 256"
        fill="none"
        stroke="#169e97"
        stroke-width="3"
        stroke-linecap="round"
      />
      <g
        v-if="object.status.label"
        class="svg-state"
        :class="object.status.kind"
      >
        <rect x="-43" y="275" width="86" height="26" rx="5" />
        <text y="292" text-anchor="middle" font-size="13" font-weight="600">
          {{ object.status.kind === "alarm" ? "⚠ " : ""
          }}{{ object.status.label }}
        </text>
      </g>
    </g>
  </svg>
</template>
<style scoped>
.metal-object {
  outline: none;
}
.svg-state rect {
  fill: var(--ui-surface);
  stroke: var(--ui-border);
}
.svg-state text {
  fill: var(--ui-muted);
}
.svg-state.alarm rect {
  fill: var(--ui-warning-bg);
  stroke: var(--ui-warning-border);
}
.svg-state.alarm text {
  fill: var(--ui-warning);
}
.svg-state.unknown rect {
  stroke-dasharray: 3 2;
}
.metal-object:focus-visible .focus-ring {
  stroke: #169e97;
  stroke-dasharray: 4 3;
}
.metal-object:hover .focus-ring {
  fill: #72b6c408;
}
</style>
