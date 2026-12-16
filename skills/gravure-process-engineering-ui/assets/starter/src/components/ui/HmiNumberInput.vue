<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElInput } from 'element-plus';

const props = defineProps<{
  modelValue?: number;
  rawValue?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  label?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: number]; change: [value: number] ;
  rawInput: [value: string];
}>();
const text = ref(props.rawValue !== undefined &&
    (Number(props.rawValue) === props.modelValue || Number.isNaN(props.modelValue))
    ? props.rawValue
    : props.modelValue === undefined ? '' : String(props.modelValue));
const invalid = computed(() => {
  if (text.value.trim() === '' && props.modelValue === undefined) return false;
  const value = text.value.trim() === '' ? NaN : Number(text.value);
  return (
    !Number.isFinite(value) || (props.min !== undefined && value < props.min) || (props.max !== undefined && value > props.max));
});
watch(() => props.modelValue, (value ) => {
  if (value === undefined && text.value === '') return;
  if (Number.isNaN(value) && (text.value.trim() === '' || Number.isNaN(Number(text.value)))) return;
  if (text.value.trim() === '' || Number(text.value) !== value) text.value = value === undefined ? '' : String(value);
});
function update(value: string) {
  text.value = value;
  emit('rawInput', value);
  // Keep the original form's number model semantics: range validation remains
  // with the existing draft/submit rules, and intermediate empty input is invalid.
  emit('update:modelValue', value.trim() === '' ? NaN : Number(value));
}
function change() { emit('change', text.value.trim() === '' ? NaN : Number(text.value)); }
</script>

<template>
  <ElInput
    class="hmi-element"
    :model-value="text"
    :aria-label="label"
    :aria-invalid="invalid || undefined"
    :disabled="disabled"
    inputmode="none"
    data-inputmode="num"
    data-hmi-keyboard
    @update:model-value="update"
    @change="change"
  />
</template>
