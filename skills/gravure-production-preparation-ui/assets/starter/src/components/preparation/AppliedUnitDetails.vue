<script setup lang="ts">
import { computed } from 'vue';
import { ElTable, ElTableColumn } from 'element-plus';
import { uiText } from '../../i18n';
import { qualityFields, type UnitProcess, type UnitQuality } from '../../domain/processEngineering';
const props = defineProps<{
  unitId: string;
  value: UnitProcess;
  override?: UnitQuality;
  reference: boolean;
}>();
const quality = computed(() =>
  qualityFields.filter(
    ([key]) =>
      key !==
      (props.value.inkMode === 'auto' && (!props.override || props.override.inkMode === 'auto')
        ? 'inkFrequency'
        : props.value.inkMode === 'manual' &&
            (!props.override || props.override.inkMode === 'manual')
          ? 'inkAutoRatio'
          : '')
  )
);
type DetailItem = { label: string; value: string | number; color?: boolean };
const item = (label: string, value: string | number, color = false): DetailItem => ({
  label,
  value,
  color,
});
const groups = computed(() => [
  {
    title: '色组与版辊',
    items: [
      item('色名', props.value.colorName),
      item('显示色', props.value.color, true),
      item('版辊身份', props.value.rollerId),
    ],
  },
  {
    title: '检测与跟随',
    items: [
      [
        '纵向跟随',
        props.reference
          ? '不适用（基准组）'
          : { first: '跟基准', previous: '跟前色', custom: '指定色组' }[props.value.follow],
      ],
      ['纵向参考', props.reference ? '不适用（基准组）' : props.value.reference],
      ['横向参考', props.reference ? '不适用（基准组）' : props.value.horizontalReference],
      ['标形', props.value.markShape === 'line' ? '线形' : '三角形'],
      ['T1', props.value.t1 === 'light' ? '亮标' : '暗标'],
      ['T2', props.value.t2 === 'light' ? '亮标' : '暗标'],
      ['色标角度 °', props.value.markAngle],
      ['标序', props.value.markOrder],
      ['顺逆标', props.value.markDirection === 'forward' ? '顺标' : '逆标'],
      ['单标模式（双光眼共同检测）', props.value.singleMark ? '是' : '否'],
    ].map(([label, value]) => item(String(label), value)),
  },
  {
    title: '印刷设置',
    items: [
      ['正反印刷', props.value.printSide === 'front' ? '正面' : '反面'],
      ['套印', props.value.overprint === 'normal' ? '标准' : '套印'],
      ['压力方向', props.value.pressure === 'positive' ? '正压' : '逆压'],
      ['装版定点停止', props.value.mountStop ? '是' : '否'],
      ['二次印刷', props.value.secondPass ? '是' : '否'],
    ].map(([label, value]) => item(label, value)),
  },
  {
    title: '相位设置',
    items: [
      item('装版键槽角 °', props.value.keyAngle),
      item('细调步幅 mm', props.value.fineStep),
      item('粗调步幅 mm', props.value.coarseStep),
      item('设定相位差 mm', props.value.setDifference),
      item('试印补偿 mm', props.value.compensation),
    ],
  },
]);
const current = computed(() => props.override ?? props.value);
function qualityValue(value: UnitQuality, key: (typeof qualityFields)[number][0]) {
  if (
    (key === 'inkFrequency' && value.inkMode === 'auto') ||
    (key === 'inkAutoRatio' && value.inkMode === 'manual')
  )
    return '不适用';
  return value[key] ?? (key === 'inkAutoRatio' ? 100 : '—');
}
const comparison = computed(() => [
  ...quality.value.map(([key, title, unit]) => ({
    key,
    label: title,
    unit,
    applied: qualityValue(props.value, key),
    current: qualityValue(current.value, key),
  })),
  {
    key: 'inkMode',
    label: '递墨模式',
    unit: '',
    applied: props.value.inkMode === 'auto' ? '自动' : '手动',
    current: current.value.inkMode === 'auto' ? '自动' : '手动',
  },
]);
</script>
<template>
  <div class="applied-unit-details">
    <ElTable
      role="table"
      :data="comparison"
      row-key="key"
      :aria-label="uiText('配方与运行设定对照')"
      :row-class-name="({ row }) => (row.applied !== row.current ? 'has-difference' : '')"
    >
      <ElTableColumn :label="uiText('参数')" min-width="190"
        ><template #default="{ row }"
          ><span role="rowheader">{{ uiText(row.label) }} {{ row.unit }}</span></template
        ></ElTableColumn
      >
      <ElTableColumn :label="uiText('生效配方设定')" min-width="180"
        ><template #default="{ row }">{{ uiText(row.applied) }}</template></ElTableColumn
      >
      <ElTableColumn :label="uiText('当前运行设定')" min-width="180"
        ><template #default="{ row }">{{ uiText(row.current) }}</template></ElTableColumn
      >
    </ElTable>
    <details>
      <summary>{{ uiText('检测、印刷与相位参数') }}</summary>
      <section
        v-for="group in groups"
        :key="group.title"
        class="parameter-group"
        :aria-label="uiText(group.title)"
      >
        <h4>{{ uiText(group.title) }}</h4>
        <dl class="parameter-grid">
          <div v-for="entry in group.items" :key="entry.label" class="parameter-pair">
            <dt>{{ uiText(entry.label) }}</dt>
            <dd>
              <span
                v-if="entry.color"
                class="color-swatch"
                :style="{ backgroundColor: String(entry.value) }"
                aria-hidden="true"
              ></span
              >{{ uiText(entry.value === '' ? '未填写' : entry.value) }}
            </dd>
          </div>
        </dl>
      </section>
    </details>
  </div>
</template>
<style scoped>
.applied-unit-details table {
  width: 100%;
  border-collapse: collapse;
}
th,
td {
  text-align: left;
  padding: 10px 16px;
  border-bottom: 1px solid var(--ui-border);
}
thead {
  background: var(--ui-soft);
}
tbody th {
  font-weight: 400;
}
summary {
  min-height: 48px;
  padding: 14px 0;
  cursor: pointer;
}
:deep(.has-difference) {
  --el-table-tr-bg-color: var(--ui-selected);
}
:deep(.has-difference td:last-child) {
  color: var(--ui-accent);
  font-weight: 600;
}
.parameter-group {
  padding: 12px 0;
  border-top: 1px solid var(--ui-border);
}
.parameter-group h4 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 600;
}
.parameter-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 32px;
  row-gap: 0;
  margin: 0;
  font-size: inherit;
}
.parameter-pair {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  align-items: baseline;
  gap: 12px;
  min-height: 44px;
  padding: 8px 0;
}
.parameter-pair dt {
  color: var(--ui-muted);
  overflow-wrap: anywhere;
}
.parameter-pair dd {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  text-align: left;
  overflow-wrap: anywhere;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.color-swatch {
  flex: 0 0 18px;
  height: 18px;
  border: 1px solid var(--ui-border);
  border-radius: 3px;
}
@media (max-width: 1200px) {
  .parameter-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
