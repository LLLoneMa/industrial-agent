<script setup lang="ts">
import { useId } from "vue";
defineProps<{
  y: number;
  radius: number;
  running: boolean;
  travel?: number;
  reverse?: boolean;
  reel?: boolean;
}>();
const uid = `roller-${useId().replace(/:/g, "")}`;
const paint = (name: string) => `url(#${uid}-${name})`;
// Small static sectors simulate a machined face; only the separate marks rotate.
const sectors = Array.from({ length: 72 }, (_, i) => {
  const a = (i * Math.PI) / 36,
    b = a + Math.PI / 36 + 0.003;
  const light = Math.round(
    216 + 15 * Math.cos(2 * a - 0.8) + 6 * Math.sin(4 * a),
  );
  return {
    d: `M0 0 L${100 * Math.cos(a)} ${100 * Math.sin(a)} A100 100 0 0 1 ${100 * Math.cos(b)} ${100 * Math.sin(b)}Z`,
    color: `rgb(${light - 14},${light},${Math.min(255, light + 8)})`,
  };
});
</script>
<template>
  <g :transform="`translate(0 ${y}) scale(${radius / 100})`" aria-hidden="true">
    <defs>
      <linearGradient :id="`${uid}-side`" x2=".3" y2="1"
        ><stop stop-color="#e3f5ff" /><stop
          offset=".48"
          stop-color="#adcbdc" /><stop offset="1" stop-color="#648ca4"
      /></linearGradient>
      <linearGradient :id="`${uid}-rim`" x2=".7" y2="1"
        ><stop stop-color="#effaff" /><stop
          offset=".3"
          stop-color="#cee5f2" /><stop offset=".65" stop-color="#6f97ae" /><stop
          offset="1"
          stop-color="#c6e1ed"
      /></linearGradient>
      <linearGradient :id="`${uid}-satin`" x2=".7" y2="1"
        ><stop stop-color="#e8f0f5" /><stop offset="1" stop-color="#cddde7"
      /></linearGradient>
      <radialGradient :id="`${uid}-shade`" cx=".43" cy=".36" r=".67"
        ><stop offset=".55" stop-color="#f5fcff" stop-opacity="0" /><stop
          offset="1"
          stop-color="#4b7c99"
          stop-opacity=".28"
      /></radialGradient>
    </defs>
    <circle
      cx="9"
      cy="-6"
      r="100"
      :fill="paint('side')"
      stroke="#abcbdc"
      stroke-width="1.5"
    />
    <circle r="100" :fill="paint('rim')" stroke="#b5d4e4" stroke-width="1.5" />
    <g v-if="!reel" transform="scale(.93)">
      <path
        v-for="(sector, i) in sectors"
        :key="i"
        :d="sector.d"
        :fill="sector.color"
      />
      <circle
        v-for="n in 28"
        :key="`ring-${n}`"
        :r="18 + n * 2.8"
        fill="none"
        stroke="#6a8c9e"
        stroke-opacity=".14"
        stroke-width=".45"
      />
      <circle r="100" :fill="paint('shade')" />
    </g>
    <circle
      v-else
      r="82"
      :fill="paint('satin')"
      stroke="#829faf"
      stroke-width="1.5"
    />
    <circle
      :r="reel ? 80 : 94"
      fill="none"
      stroke="#f2fbff"
      stroke-opacity=".85"
      stroke-width="1.2"
    />
    <path
      d="M-88 -25 A92 92 0 0 1 35 -85"
      fill="none"
      stroke="#f7fdff"
      stroke-width="2"
    />
    <path
      d="M89 -25 A93 93 0 0 1 42 83"
      fill="none"
      stroke="#659bb7"
      stroke-opacity=".7"
      stroke-width="1.5"
    />
    <g
      class="marks"
      :transform="`rotate(${((travel ?? 0) / radius) * (180 / Math.PI) * (reverse ? -1 : 1) % 360})`"
      :style="{ color: running ? '#4f86a0' : '#9aafbc' }"
    >
      <g
        :transform="reverse ? 'scale(-1 1)' : undefined"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="M0 -69 A69 69 0 0 1 69 0 M63 -7 L69 0 L75 -7" />
        <path d="M-65 37 L-72 41 M-75 13 L-82 15" />
      </g>
    </g>
    <circle r="15" :fill="paint('rim')" stroke="#8aaec2" stroke-width="1.3" />
    <circle r="11" fill="none" stroke="#eaf8ff" stroke-width="1" />
    <circle r="5.5" fill="#7a9caf" />
  </g>
</template>
