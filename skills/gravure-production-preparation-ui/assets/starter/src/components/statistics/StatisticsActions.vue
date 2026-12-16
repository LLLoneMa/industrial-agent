<script setup lang="ts">
import ElSelect from '../ui/HmiSelect.vue';
import { ElCheckbox, ElOption, ElTable, ElTableColumn } from 'element-plus';
import HmiNumberInput from '../ui/HmiNumberInput.vue';
import { uiText } from '../../i18n/index';

import { SlidersHorizontal, RotateCcw } from 'lucide-vue-next';
import PageReturnButton from '../PageReturnButton.vue';
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { useWorkbench } from '../../stores/workbench';
import {
  statisticsKey,
  statisticsOptions,
  defaultStatisticsOptions,
  validateStatisticsOptions,
  type StatisticsRule,
  type StatisticsPreview,
} from '../../domain/deviationStatistics';
const props = defineProps<{ rules: StatisticsRule[] }>();
const s = useWorkbench();
const dialog = shallowRef<HTMLDialogElement>();
const mode = shallowRef<'settings' | 'reset'>();
const direction = shallowRef('both');
const gate = shallowRef(false),
  speed = shallowRef(100);
const onReel = shallowRef<'off' | 'unwinder' | 'rewinder' | 'both'>('off'),
  onPlate = shallowRef(false);
const preview = shallowRef<StatisticsPreview>();
const error = shallowRef(''),
  message = shallowRef('');
const selected = ref<string[]>([]);
const applicable = computed(() => props.rules.filter((r) => r.applicable));
const keys = computed(() =>
  selected.value.filter((key) => direction.value === 'both' || key.endsWith(`:${direction.value}`))
);
const units = computed(() => [...new Set(applicable.value.map((r) => r.unitId))]);
const blocked = computed(
  () =>
    s.processOperationBlockReason ||
    s.statisticsError ||
    (s.snapshot.quality !== 'valid' ? '数据无效，请恢复后操作' : '')
);
const label = (key: string) => key.replace(':vertical', ' 纵向').replace(':horizontal', ' 横向');
const rulesKey = computed(() => JSON.stringify(props.rules));
watch([() => s.identity.id, () => s.identity.generation, rulesKey], () => {
  if (dialog.value?.open) {
    close();
    message.value = '身份或统计对象变化，请重新选择操作范围';
  }
});
watch(
  [direction, selected, gate, speed, onReel, onPlate],
  () => {
    preview.value = undefined;
    error.value = '';
  },
  { deep: true }
);
function close() {
  dialog.value?.close();
  preview.value = undefined;
  mode.value = undefined;
}
async function open(next: 'settings' | 'reset') {
  error.value = '';
  message.value = '';
  preview.value = undefined;
  direction.value = 'both';
  selected.value = applicable.value.map(statisticsKey);
  mode.value = next;
  await nextTick();
  dialog.value?.showModal();
}
const mixed = shallowRef(false);
watch(keys, () => {
  const choices = keys.value.map((key) => statisticsOptions(s.deviationStatistics, key));
  mixed.value = choices.some((value) => JSON.stringify(value) !== JSON.stringify(choices[0]));
  const value = !mixed.value && choices.length ? choices[0]! : defaultStatisticsOptions();
  gate.value = value.minimumSpeed !== null;
  speed.value = value.minimumSpeed ?? 100;
  onReel.value = value.onReel;
  onPlate.value = value.onPlate;
});
function toggle(unitId: string, checked: boolean) {
  selected.value = checked
    ? [
        ...new Set([
          ...selected.value,
          ...applicable.value.filter((r) => r.unitId === unitId).map(statisticsKey),
        ]),
      ]
    : selected.value.filter((key) => !key.startsWith(unitId + ':'));
}
function review() {
  try {
    if (mode.value === 'settings')
      validateStatisticsOptions({
        minimumSpeed: gate.value ? speed.value : null,
        onReel: onReel.value,
        onPlate: onPlate.value,
      });
    preview.value = s.previewStatistics(keys.value);
    error.value = '';
  } catch (e) {
    error.value = (e as Error).message;
  }
}
function confirm() {
  if (!preview.value) return;
  try {
    if (mode.value === 'settings')
      s.configureStatistics(preview.value, {
        minimumSpeed: gate.value ? speed.value : null,
        onReel: onReel.value,
        onPlate: onPlate.value,
      });
    else s.resetStatistics(preview.value);
    message.value = mode.value === 'settings' ? '设置已保存' : '已复位并归档';
    close();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
const reelName = (value: string) =>
  ({ off: '关闭', unwinder: '放卷', rewinder: '收卷', both: '放卷与收卷' })[value] ?? value;
</script>
<template>
  <div class="statistics-actions">
    <button
      class="settings-trigger"
      v-if="s.canEngineer"
      :disabled="!!blocked || !applicable.length"
      :title="uiText(blocked)"
      @click="open('settings')"
    >
      <SlidersHorizontal :size="18" aria-hidden="true" />{{ uiText('统计设置 ') }}
    </button>
    <button
      class="reset-trigger"
      :disabled="!!blocked || !applicable.length"
      :title="uiText(blocked)"
      @click="open('reset')"
    >
      <RotateCcw :size="18" aria-hidden="true" />{{ uiText('复位统计 ') }}
    </button>
    <span v-if="message" class="statistics-result" role="status">{{ uiText(message) }}</span>
    <dialog
      ref="dialog"
      class="statistics-dialog hmi-dialog"
      :aria-label="uiText(mode === 'settings' ? '统计设置' : '复位统计')"
      @cancel="close"
    >
      <header class="hmi-dialog-header">
        <div>
          <h3>{{ uiText(mode === 'settings' ? '统计设置' : '复位统计') }}</h3>
          <p class="dialog-subtitle">
            {{ uiText(preview ? '核对影响后确认执行' : '先选择作用范围，再预览影响') }}
          </p>
        </div>
        <PageReturnButton label="关闭统计操作" @click="close" />
      </header>
      <div class="statistics-dialog-content hmi-dialog-body">
        <p class="statistics-boundary">
          {{ uiText('作用于当前统计；已有历史记录保持不变。复位会将当前累计归档后重新开始。') }}
        </p>
        <template v-if="!preview">
          <section class="statistics-scope">
            <fieldset class="statistics-targets">
              <legend>
                {{ uiText(' 作用色组 ')
                }}<small
                  >{{ uiText('已选 ')
                  }}{{ uiText(new Set(keys.map((key) => key.split(':')[0])).size)
                  }}{{ uiText(' 组') }}</small
                >
              </legend>
              <ElCheckbox
                v-for="unitId in units"
                :key="unitId"
                class="unit-check"
                :model-value="selected.some((key) => key.startsWith(unitId + ':'))"
                @change="toggle(unitId, !!$event)"
                >{{ uiText(unitId) }}</ElCheckbox
              >
            </fieldset>
            <div class="element-field statistics-field">
              {{ uiText('作用方向')
              }}<ElSelect v-model="direction" :aria-label="uiText('作用方向')" :teleported="false">
                <ElOption value="both" :label="uiText('纵向与横向')" data-hmi-option-value="both" />
                <ElOption
                  value="vertical"
                  :label="uiText('仅纵向')"
                  data-hmi-option-value="vertical"
                />
                <ElOption
                  value="horizontal"
                  :label="uiText('仅横向')"
                  data-hmi-option-value="horizontal"
                />
              </ElSelect>
            </div>
          </section>
          <template v-if="mode === 'settings'">
            <p v-if="mixed" class="muted">
              {{ uiText(' 所选方向的原设置不同。以下为统一设置，保存前请核对各项原值。 ') }}
            </p>
            <div class="statistics-rule-grid">
              <section class="statistics-rule-section">
                <h4>{{ uiText('采样条件') }}</h4>
                <ElCheckbox v-model="gate" class="unit-check">{{
                  uiText('启用速度门槛')
                }}</ElCheckbox>
                <label v-if="gate" class="statistics-field"
                  >{{ uiText('最低采样速度（m/min）')
                  }}<HmiNumberInput
                    v-model="speed"
                    :label="uiText('最低采样速度')"
                    :min="0"
                    :max="300"
                /></label>
                <p class="field-help">
                  {{ uiText(gate ? '仅累计达到门槛的有效样本。' : '不按速度过滤有效样本。')
                  }}{{ uiText('Mock 范围 0–300 m/min。 ') }}
                </p>
              </section>
              <section class="statistics-rule-section">
                <h4>{{ uiText('自动复位') }}</h4>
                <div class="element-field statistics-field">
                  {{ uiText('换卷／接料自动复位')
                  }}<ElSelect
                    v-model="onReel"
                    :aria-label="uiText('换卷自动复位')"
                    :teleported="false"
                  >
                    <ElOption value="off" :label="uiText('关闭')" data-hmi-option-value="off" />
                    <ElOption
                      value="unwinder"
                      :label="uiText('仅放卷')"
                      data-hmi-option-value="unwinder"
                    />
                    <ElOption
                      value="rewinder"
                      :label="uiText('仅收卷')"
                      data-hmi-option-value="rewinder"
                    />
                    <ElOption
                      value="both"
                      :label="uiText('放卷与收卷')"
                      data-hmi-option-value="both"
                    />
                  </ElSelect>
                </div>
                <ElCheckbox
                  v-model="onPlate"
                  class="unit-check"
                  :aria-label="uiText('换版自动复位（已应用版辊身份变化）')"
                  >{{ uiText('换版自动复位') }}</ElCheckbox
                >
                <p class="field-help">
                  {{ uiText('换版以已应用版辊身份变化为准，设置仅影响后续事件。') }}
                </p>
              </section>
            </div>
            <p class="statistics-caution">
              {{ uiText('仅修改选中色组与方向；更改速度门槛会归档旧统计。') }}
            </p>
          </template>
        </template>
        <p class="statistics-boundary">
          {{
            uiText(
              ' 只影响偏差统计，旧分布保留；不清零卷轴计长、累计产量或报警。运行时可操作，采样继续。 '
            )
          }}
        </p>
        <section v-if="preview" class="statistics-impact" :aria-label="uiText('统计影响预览')">
          <h4>
            {{ uiText('确认影响范围 · ') }}{{ uiText(preview.keys.length) }}{{ uiText(' 项') }}
          </h4>
          <p v-if="mode === 'settings'">
            {{ uiText(' 门槛 ') }}{{ uiText(gate ? speed + ' m/min' : '关闭')
            }}{{ uiText(' · 换卷 ') }}{{ uiText(reelName(onReel)) }}{{ uiText(' · 换版 ')
            }}{{ uiText(onPlate ? '开启' : '关闭') }}
          </p>
          <div class="impact-table-wrap">
            <ElTable
              role="table"
              :data="preview.before"
              row-key="key"
              :aria-label="uiText('当前统计与原设置')"
            >
              <ElTableColumn :label="uiText('色组 / 方向')" min-width="150"
                ><template #default="{ row }"
                  ><span role="rowheader">{{ uiText(label(row.key)) }}</span></template
                ></ElTableColumn
              >
              <ElTableColumn prop="valid" :label="uiText('有效样本')" min-width="120" />
              <ElTableColumn prop="within" :label="uiText('公差内')" min-width="100" />
              <template v-if="mode === 'settings'">
                <ElTableColumn :label="uiText('原门槛')" min-width="140"
                  ><template #default="{ row }">{{
                    uiText(
                      statisticsOptions(s.deviationStatistics, row.key).minimumSpeed === null
                        ? '关闭'
                        : statisticsOptions(s.deviationStatistics, row.key).minimumSpeed + ' m/min'
                    )
                  }}</template></ElTableColumn
                >
                <ElTableColumn :label="uiText('原换卷')" min-width="120"
                  ><template #default="{ row }">{{
                    uiText(reelName(statisticsOptions(s.deviationStatistics, row.key).onReel))
                  }}</template></ElTableColumn
                >
                <ElTableColumn :label="uiText('原换版')" min-width="100"
                  ><template #default="{ row }">{{
                    uiText(
                      statisticsOptions(s.deviationStatistics, row.key).onPlate ? '开启' : '关闭'
                    )
                  }}</template></ElTableColumn
                >
              </template>
            </ElTable>
          </div>

          <small>{{
            uiText('上述为预览时计数；确认时按最新累计留档，记录实际复位前数值。')
          }}</small>
        </section>
        <p v-if="error || blocked" role="alert">{{ uiText(error || blocked) }}</p>
      </div>
      <footer class="hmi-dialog-footer">
        <button @click="close">{{ uiText('取消') }}</button>
        <button v-if="preview" @click="preview = undefined">{{ uiText('返回修改') }}</button>
        <button
          v-if="!preview"
          class="confirm-button"
          :disabled="!keys.length || !!blocked"
          @click="review"
        >
          {{ uiText(' 预览影响') }}</button
        ><button v-else class="confirm-button" :disabled="!!blocked" @click="confirm">
          {{ uiText(mode === 'settings' ? '确认保存设置' : '确认复位统计') }}
        </button>
      </footer>
    </dialog>
  </div>
</template>
<style scoped>
.statistics-actions {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.statistics-actions button,
.statistics-dialog select,
.statistics-dialog input[type='number'] {
  min-height: 48px;
  padding: 8px 14px;
  font-size: 18px;
  color: var(--ui-text);
  background: var(--ui-soft);
  border: 1px solid var(--ui-border);
  border-radius: 8px;
}
.statistics-actions .confirm-button {
  background: var(--ui-primary);
  color: var(--ui-on-primary);
  border-color: var(--ui-primary);
}
.statistics-result {
  font-size: 16px;
  color: var(--ui-muted);
}
.statistics-actions .reset-trigger {
  color: var(--ui-muted);
}
.statistics-actions button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.statistics-dialog {
  --dialog-width: 800px;
}
.statistics-dialog-content {
  display: grid;
  gap: 16px;
}
.statistics-scope {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 210px;
  gap: 24px;
  align-items: start;
}
.statistics-dialog .statistics-targets {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}
.statistics-targets legend {
  padding: 0;
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 8px;
}
.statistics-targets legend small {
  font-size: 16px;
  font-weight: 400;
  color: var(--ui-muted);
  margin-left: 12px;
}
.statistics-dialog .unit-check {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  min-height: 48px;
  margin: 0 16px 0 0;
  width: auto;
  font-size: 18px;
}
.statistics-targets .unit-check {
  padding: 0 10px;
  margin: 0 8px 8px 0;
  border: 1px solid var(--ui-border);
  border-radius: 6px;
}
.statistics-targets .unit-check:has(:checked) {
  border-color: var(--ui-accent);
  background: var(--ui-selected);
}
.statistics-dialog input[type='checkbox'] {
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--ui-accent);
}
.statistics-dialog .statistics-field {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: auto;
  margin: 0;
  font-size: 18px;
}
.statistics-dialog select,
.statistics-dialog input[type='number'] {
  width: 100%;
  margin: 0;
  box-sizing: border-box;
}
.statistics-rule-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--ui-border);
}
.statistics-rule-section {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  min-width: 0;
}
.statistics-rule-section + .statistics-rule-section {
  border-left: 1px solid var(--ui-border);
  padding-left: 24px;
}
.statistics-dialog h4 {
  margin: 0;
  font-size: 20px;
}
.statistics-dialog :is(.field-help, .statistics-boundary, .statistics-caution, .muted) {
  margin: 0;
  font-size: 16px;
  line-height: 1.6;
  color: var(--ui-muted);
}
.statistics-dialog .statistics-caution {
  color: var(--ui-text);
  background: var(--ui-soft);
  border-left: 3px solid var(--ui-accent);
  padding: 10px 12px;
}
.statistics-impact {
  min-width: 0;
}
.statistics-impact > p {
  margin: 10px 0;
  font-size: 16px;
}
.impact-table-wrap {
  overflow-x: auto;
  margin: 12px 0;
}
.statistics-impact table {
  margin: 0;
  width: 100%;
  border-collapse: collapse;
  font-size: 16px;
}
.statistics-impact caption {
  text-align: left;
  font-size: 16px;
  color: var(--ui-muted);
  padding-bottom: 8px;
}
.statistics-impact :is(th, td) {
  font-size: 16px;
  color: var(--ui-text);
  text-align: left;
  padding: 10px 8px;
  border-bottom: 1px solid var(--ui-border);
  background: transparent;
  font-variant-numeric: tabular-nums;
}
.statistics-impact thead {
  background: var(--ui-soft);
}
.statistics-impact small {
  font-size: 16px;
  color: var(--ui-muted);
}
@media (max-width: 700px) {
  .statistics-scope,
  .statistics-rule-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .statistics-rule-section + .statistics-rule-section {
    border-left: 0;
    padding-left: 0;
    border-top: 1px solid var(--ui-border);
    padding-top: 16px;
  }
}
</style>

<style scoped>
.settings-trigger,
.reset-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
</style>
