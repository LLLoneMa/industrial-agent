<script setup lang="ts">
import { uiText } from '../../i18n/index';
import { computed, nextTick, ref, watch } from 'vue';
import { ElInput, type InputInstance } from 'element-plus';

const props = defineProps<{
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  apply: (value: number) => void;
  draft?: boolean;
  displayPrecision?: number;
}>();
const emit = defineEmits<{ pending: [value: boolean] }>();
const input = ref<InputInstance>();
const display = (value: number) => props.displayPrecision == null ? String(value) : String(Number(value.toFixed(props.displayPrecision)));
const text = ref(display(props.value));
const original = ref(props.value);
const editing = ref(false);
const error = ref('');
const number = computed(() => text.value.trim() === '' ? NaN : Number(text.value));
const valid = computed(() => Number.isFinite(number.value) && number.value >= props.min && number.value <= props.max);
const dirty = computed(() => text.value !== display(original.value));
// The owning form must not submit a different value from the visible field draft.
watch(() => editing.value && dirty.value, value => emit('pending', value), { immediate: true, flush: 'sync' });
function reset() {
  text.value = display(props.value);
  original.value = props.value;
  editing.value = false;
  error.value = '';
  input.value?.blur();
}
watch(() => props.value, () => { if (!editing.value) reset(); });
// A reused axis editor must never carry a previous object's pending edit.
watch(() => props.label, reset);
function begin() {
  if (props.disabled || editing.value) return;
  original.value = props.value;
  editing.value = true;
}
async function submit() {
  error.value = '';
  if (!valid.value || !dirty.value) return;
  if (props.disabled) { error.value = '当前状态不可修改，请取消并核对设备。'; return; }
  if (props.value !== original.value) { error.value = '设定已从其他入口变化，请取消后重新编辑。'; return; }
  input.value?.blur();
  try {
    props.apply(number.value);
    editing.value = false;
    // Display the parent's readback, never an unacknowledged local setpoint.
    await nextTick();
    reset();
  } catch (e) { error.value = (e as Error).message; }
}
</script>

<template>
  <div class="touch-number-field hmi-element">
    <ElInput
      ref="input"
      v-model="text"
      :aria-label="uiText(label + '编辑值')"
      :aria-invalid="editing && !valid || undefined"
      :disabled="disabled"
      inputmode="none"
      data-inputmode="num"
      data-hmi-keyboard
      @focus="begin"
      @keydown.enter.prevent="submit"
      @keydown.esc="reset"
    />
    <template v-if="editing && (dirty || error)">
      <small v-if="!valid" role="alert">{{ uiText('请输入 ') }}{{ min }}–{{ max }}{{ uiText(' 范围内的数值。') }}</small>
      <small v-if="valid">{{ original }} → {{ number }}</small>
      <small v-if="error" role="alert">{{ uiText(error) }}</small>
      <div class="number-inline-actions">
        <button type="button" @click="reset">{{ uiText('取消') }}</button>
        <button type="button" class="primary" :disabled="!valid || disabled" @click="submit">
          {{ uiText(draft ? '确认到曲线草稿' : '应用设定') }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.touch-number-field { min-width: 150px; }
.touch-number-field small { display: block; font-size: 14px; line-height: 1.5; margin-top: 6px; }
.touch-number-field [role='alert'] { color: var(--ui-warning); }
.number-inline-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.number-inline-actions button { flex: 1 1 auto; min-height: 48px; padding: 6px 10px; font-size: 16px; }
</style>
