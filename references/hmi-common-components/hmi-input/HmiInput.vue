<template>
  <div ref="host" class="hmi-input-host" :class="{'uses-virtual-keyboard':virtualKeyboard}" data-no-gesture data-swipe-lock @contextmenu="preventContextMenu">
    <component :is="'style'">{{inputStyles}}</component>
    <StyleProvider :container="styleRoot">
      <Input ref="control" v-bind="$attrs" :value="String(modelValue ?? '')" :type="type==='number'?'text':type"
        class="hmi-input" :disabled="disabled" :readonly="readonly || virtualKeyboard" :required="required" :maxlength="maxlength!=null?Number(maxlength):undefined"
        :inputmode="virtualKeyboard?'none':numeric?'decimal':undefined" :aria-label="label || $attrs['aria-label']" :aria-expanded="keyboard?.isOpen || false" :aria-invalid="virtualKeyboard?undefined:$attrs['aria-invalid']"
        @focus="keyboard?.activate($event)" @click="keyboard?.activate($event)" @input="keyboard?.physicalInput($event)" @keydown="keyboard?.keydown($event)">
        <template v-for="(_,name) in $slots" #[name]="slotProps"><slot :name="name" v-bind="slotProps || {}"/></template>
      </Input>
    </StyleProvider>
    <HmiKeyboard ref="keyboard" v-bind="props" :anchor="nativeInput" :placeholder="$attrs.placeholder"
      @update:model-value="emit('update:modelValue',$event)" @confirm="emit('confirm',$event)" @cancel="emit('cancel',$event)" @preview="emit('preview',$event)" @focus="emit('focus',$event)" @blur="emit('blur',$event)" />
  </div>
</template>
<script setup>
import {computed,ref,shallowRef,onMounted} from 'vue';
import {Input,StyleProvider} from 'antdv-next';
import HmiKeyboard from '../hmi-keyboard/HmiKeyboard.vue';
defineOptions({inheritAttrs:false});
const props = defineProps({ modelValue: { type: [String, Number], default: '' }, type: { type: String, default: 'text' }, numberInput: Boolean,
  defaultValue: { type: [String,Number], default: undefined }, description: { type:String, default:'' }, label: String, disabled: Boolean, readonly: Boolean, min: [Number,String], max: [Number,String], step: [Number,String], required: Boolean,
  maxlength: [Number,String], virtualKeyboard: { type: Boolean, default: true }, dictionary: { type: String, default: `${import.meta.env.BASE_URL}dicts/baseDict.json` }, phraseDictionary: { type: String, default: `${import.meta.env.BASE_URL}dicts/phrases.json` } });

const inputStyles='.hmi-input-host input.hmi-input{font-size:18px;min-height:var(--hmi-control-size,44px);min-width:var(--hmi-control-size,44px);line-height:1.4}';
const emit=defineEmits(['update:modelValue','confirm','cancel','preview','focus','blur']);
const host=ref(),control=ref(),keyboard=ref(),styleRoot=shallowRef();
const numeric=computed(()=>props.numberInput || props.type==='number');
const nativeInput=()=>host.value?.querySelector('input.hmi-input');
function preventContextMenu(event){if(props.virtualKeyboard){event.preventDefault();event.stopPropagation();}}
onMounted(()=>{const root=host.value.getRootNode();styleRoot.value=root instanceof ShadowRoot?root:document.head;});
defineExpose({focus:()=>nativeInput()?.focus(),blur:()=>nativeInput()?.blur(),cancel:()=>keyboard.value?.cancel()});
</script>
