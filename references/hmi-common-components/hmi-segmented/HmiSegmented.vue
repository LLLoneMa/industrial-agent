<template>
  <span ref="host" class="hmi-segmented" :data-hmi-theme="activeTheme" :class="{'is-block':block,'is-disabled':disabled}" :style="{'--hmi-segment-default-height':`${height}px`,'--hmi-segment-active':activeBgColor}" data-swipe-lock>
    <component :is="'style'">{{styles}}</component>
    <StyleProvider v-if="styleRoot" :container="styleRoot"><ConfigProvider :theme="componentTheme">
      <Segmented :value="selected" :options="normalized" :disabled="disabled" :block="block" :aria-label="label || $attrs['aria-label']" @change="change" @focusin="emit('focus',$event)" @focusout="emit('blur',$event)">
        <template #labelRender="option"><span class="hmi-segment-label"><slot name="option" :option="typeof option.source==='object' && option.source!==null ? option.source : option">{{option.label}}</slot></span></template>
      </Segmented>
    </ConfigProvider></StyleProvider>
    <span v-if="thumb.width" class="hmi-segmented-thumb" aria-hidden="true" :style="{width:`${thumb.width}px`,height:`${thumb.height}px`,transform:`translate(${thumb.left}px,${thumb.top}px)`}"></span>
  </span>
</template>
<script setup>
import {computed,ref,shallowRef,nextTick,onMounted,onBeforeUnmount,onUpdated,watch} from 'vue';
import {Segmented,StyleProvider,ConfigProvider,theme} from 'antdv-next';
import {activeTheme} from './theme.js';
import {normalizeSelectOptions} from './selectLayout.mjs';
import styles from './segmented.css?raw';
defineOptions({ name: 'HmiSegmented' });
const props=defineProps({modelValue:{type:[String,Number,Boolean],default:undefined},value:{type:[String,Number,Boolean],default:undefined},options:{type:Array,default:()=>[]},disabled:Boolean,label:String,activeBgColor:String,block:{type:Boolean,default:true},height:{type:Number,default:44}});
const emit=defineEmits(['update:modelValue','update:value','change','focus','blur']);
const selected=computed(()=>props.modelValue!==undefined?props.modelValue:props.value);
const normalized=computed(()=>normalizeSelectOptions(props.options));
const host=ref(),styleRoot=shallowRef(),thumb=ref({left:0,top:0,width:0,height:0});
const componentTheme=computed(()=>({algorithm:['4','bright-blue'].includes(activeTheme.value)?theme.defaultAlgorithm:theme.darkAlgorithm,token:{fontSize:16,controlHeight:props.height}}));
function change(value){emit('update:modelValue',value);emit('update:value',value);emit('change',value,normalized.value.find(option=>option.value===value)?.source);}
function measure(){
 const element=host.value?.querySelector('input:checked')?.closest('.ant-segmented-item');
 if(!element){if(thumb.value.width)thumb.value={left:0,top:0,width:0,height:0};return;}
 const root=host.value.getBoundingClientRect(),rect=element.getBoundingClientRect(),scale=root.width/host.value.offsetWidth||1;
 const next={left:(rect.left-root.left)/scale,top:(rect.top-root.top)/scale,width:rect.width/scale,height:rect.height/scale};
 if(Object.keys(next).some(key=>Math.abs(next[key]-thumb.value[key])>.1))thumb.value=next;
}
let observer,disposed=false;
watch([selected,normalized,activeTheme,()=>props.height],()=>nextTick(measure),{deep:true});
onUpdated(()=>nextTick(measure));
onMounted(async()=>{const root=host.value.getRootNode();styleRoot.value=root instanceof ShadowRoot?root:document.head;await nextTick();if(disposed)return;observer=new ResizeObserver(measure);observer.observe(host.value);measure();document.fonts?.ready.then(()=>{if(!disposed)measure();});});
onBeforeUnmount(()=>{disposed=true;observer?.disconnect();});
defineExpose({focus:()=>host.value?.querySelector('input:checked')?.focus(),blur:()=>host.value?.querySelector('input:focus')?.blur()});
</script>
