<template>
  <div ref="host" class="hmi-keyboard-host" data-no-gesture data-swipe-lock @contextmenu="preventContextMenu">
    <component :is="'style'">{{ styles }}</component>
    <section ref="panel" popover="manual" class="hmi-keyboard" :class="{'is-number':numeric}" role="group" :aria-label="numeric ? '数字输入面板' : '全键盘输入面板'"
      data-no-gesture data-no-swipe @pointerdown.stop="preserveEditorFocus" @pointermove.stop @pointerup.stop @mousedown="preserveEditorFocus" @click.stop @keydown.esc.stop.prevent="cancel">
      <div v-if="open" class="hmi-keyboard-content">
        <header>
          <div class="hmi-keyboard-heading"><small class="hmi-keyboard-field-label">{{ activeLabel }}</small><small v-if="headerHint" class="hmi-keyboard-hint" :class="{'is-error':!!error}" :role="error ? 'alert' : undefined">{{ headerHint }}</small></div>

          <div class="hmi-keyboard-submit"><button type="button" class="hmi-key-cancel" @click="cancel">取消</button><button type="button" class="hmi-key-confirm" :disabled="!!error" @click="confirm">确认</button></div>
        </header>
        <div class="hmi-keyboard-entry">
        <div class="hmi-keyboard-edit-row">
          <div class="hmi-editor-frame">
          <input ref="editor" class="hmi-keyboard-editor" readonly :placeholder="$attrs.placeholder" :value="draft" :type="type === 'password' ? 'password' : 'text'" inputmode="none"
            :aria-label="`${activeLabel}，当前输入`" :maxlength="maxlength != null ? Number(maxlength) : undefined"
            :aria-invalid="!!error" @input="physicalInput" @keydown="keydown" @beforeinput.prevent @paste="pasteInput" @drop.prevent @compositionstart.prevent
            @select="updateCaret" @click="updateCaret" @keyup="updateCaret" @scroll="updateCaret" @focus="updateCaret" />
          <span ref="caretMeasure" class="hmi-caret-measure" aria-hidden="true">{{ caretPrefix }}</span>
          <span v-show="!caretSelected" class="hmi-editor-caret" aria-hidden="true" :style="{left:`${caretX}px`}" />
          </div>
        </div>
        <div class="hmi-keyboard-toolbar">
          <div v-if="!numeric" class="hmi-keyboard-candidates">
            <span v-if="!engine?.cn_input" class="hmi-candidate-hint">{{ candidateHint }}</span>
            <span v-if="engine?.cn_input" class="hmi-candidate-pinyin">{{ engine.cn_input }}</span>
            <button v-if="engine?.cn_input && engine?.cn_list_str.length > 1" type="button" class="hmi-candidate-page" aria-label="上一页候选词" :disabled="!engine || engine.l_min===0" @click="candidatePrevious"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 3 4 8l7 5Z" /></svg></button>
            <div ref="candidateList" class="hmi-candidate-list">
              <button v-for="(word, index) in engine?.cut_cn_list || []" :key="index" type="button" :title="word" @click="choose(word)">{{ word }}</button>
            </div>
            <button v-if="engine?.cn_input && engine?.cn_list_str.length > 1" type="button" class="hmi-candidate-page" aria-label="下一页候选词" :disabled="!engine || engine.l_max >= engine.cn_list_str.length" @click="candidateNext"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5 3 7 5-7 5Z" /></svg></button>
            <button v-if="engine?.cn_input" type="button" class="hmi-clear-pinyin" @click="clearPinyin">清空拼音</button>
          </div>
          <div class="hmi-keyboard-edit-actions">
          <button type="button" aria-label="光标左移" @click="moveCaret(-1)">光标左移</button>
          <button type="button" aria-label="光标右移" @click="moveCaret(1)">光标右移</button>
          <button type="button" :disabled="!draft" @click="selectAll">全选</button>
          <button type="button" :disabled="resetDisabled" @click="resetDefault">重置</button>
          <button type="button" class="hmi-key-clear" :disabled="!draft" @click="clear">清空</button>
          </div>
        </div>
        </div>
        <div class="hmi-keyboard-layout">
          <div v-if="!numeric" class="hmi-keyboard-letters">
            <div v-for="(row, index) in activeKeyRows" :key="row" class="hmi-keyboard-row" :class="`hmi-keyboard-row-${index}`">
              <button v-if="index===2 && !symbols" type="button" class="hmi-key-wide hmi-key-shift" aria-label="切换英文大小写" :aria-pressed="upper" @click="changeCase"><svg viewBox="0 0 1024 1024" aria-hidden="true"><path fill="currentColor" d="M379.794286 909.714286h264.411428c60.013714 0 92.16-35.145143 92.16-91.721143v-192h174.427429c34.706286 0 62.134857-21.430857 62.134857-53.997714 0-20.132571-9.874286-35.145143-25.709714-50.56L564.937143 140.434286c-16.292571-16.713143-33.865143-26.148571-52.717714-26.148572-19.291429 0-36.425143 9.435429-53.156572 26.148572L76.8 521.435429c-16.274286 16.274286-25.709714 30.427429-25.709714 50.56 0 32.585143 27.428571 53.997714 62.573714 53.997714h173.988571v192c0 56.576 32.146286 91.721143 92.16 91.721143z m6.857143-66.432c-16.292571 0-27.428571-11.154286-27.428572-26.989715V575.853714c0-10.715429-3.858286-14.573714-14.153143-14.573714H147.510857c-3.017143 0-4.717714-1.28-4.717714-3.419429 0-1.718857 0.420571-2.998857 2.56-5.138285l357.851428-355.712a11.154286 11.154286 0 0 1 9.014858-4.297143c2.998857 0 5.577143 0.859429 8.996571 4.297143l357.851429 355.712c1.718857 2.139429 2.578286 3.419429 2.578285 5.12 0 2.157714-1.718857 3.437714-4.717714 3.437714H678.948571c-10.294857 0-14.134857 3.858286-14.134857 14.573714v240.438857c0 15.414857-11.574857 26.989714-27.428571 26.989715z" /></svg></button>
              <button v-for="letter in row" :key="letter" type="button" @click="symbols ? edit(letter) : letterKey($event, letter)">{{ upper ? letter.toUpperCase() : letter }}</button>
              <button v-if="index===0" type="button" class="hmi-key-wide" aria-label="退格删除" @click="numericKey($event,'backspace')">⌫</button>
              <template v-if="index===1 && !symbols"><button type="button" @click="edit(';')">;</button><button type="button" @click="edit(String.fromCharCode(39))" >'</button></template>
              <template v-if="index===2 && !symbols"><button type="button" @click="edit(',')">,</button><button type="button" @click="edit('.')">.</button></template>
            </div>
            <div class="hmi-keyboard-row">
              <button type="button" class="hmi-key-language" :aria-label="language==='cn' ? '当前中文，切换英文' : '当前英文，切换中文'" :disabled="type==='password' || !dictReady" @click="changeLanguage">
                <template v-if="dictReady"><span :class="{'is-active':language==='cn'}">中</span><span :class="{'is-active':language==='en'}">EN</span></template><template v-else><span class="is-active">EN</span><span>{{ dictStatus==='loading' ? '加载中' : '中文不可用' }}</span></template>
              </button>
              <button type="button" class="hmi-key-function" :aria-pressed="symbols" @click="symbols=!symbols">{{ symbols ? '字母' : '符号' }}</button><button type="button" class="hmi-key-space" @click="space">空格</button><button type="button" @click="edit('_')">_</button>
            </div>
          </div>
          <div class="hmi-keyboard-numbers"><button v-for="key in numeric ? numberKeys : fullNumberKeys" :key="key" type="button" :class="{'hmi-key-sign':key==='sign'}" :disabled="numeric && ((key==='sign' && !isAllowedNumericDraft('-',props)) || (key==='.' && !isAllowedNumericDraft('.',props)))" :aria-label="key==='backspace' ? '退格删除' : key==='sign' ? '切换正负号' : undefined" @click="numericKey($event,key)">{{ key==='backspace' ? '⌫' : key==='sign' ? '± 正负' : key }}</button></div>
        </div>

        <KeyboardEngine v-if="!numeric" ref="engine" :max-quantify="candidatePageSize" :show-keyboard="true" :blur-hide="false" :input-event="engineInput" :single-dict="dictionary" :many-dict="phraseDictionary" @edit="edit" @init-result="dictionaryLoaded" />
      </div>
    </section>
    <div ref="outline" popover="manual" class="hmi-number-outline" aria-hidden="true"><svg>
      <defs><filter :id="outlineShadowId" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="14" result="blur" />
        <feOffset in="blur" dy="10" result="offset" />
        <feComposite in="offset" in2="SourceAlpha" operator="out" result="outer" />
        <feFlood flood-color="var(--theme-keyboard-shadow-color,#000)" flood-opacity="var(--theme-keyboard-shadow-opacity,0.18)" result="shade" />
        <feComposite in="shade" in2="outer" operator="in" />
      </filter><clipPath :id="`${outlineShadowId}-clip`"><path :d="outlinePath" /></clipPath></defs>
      <path class="hmi-number-shadow" :d="outlinePath" :filter="`url(#${outlineShadowId})`" />
      <path class="hmi-number-fill" :d="outlineFill" fill-rule="evenodd" :clip-path="`url(#${outlineShadowId}-clip)`" />
      <path :d="outlinePath" />
    </svg></div>
  </div>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, useId } from 'vue';
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import KeyboardEngine from './KeyboardEngine.mjs';
import { numberPanelOutline, numberPanelFill } from './numberPanelOutline.mjs';
import { editText, numberError, isAllowedNumericDraft } from './keyboardModel.mjs';
import styles from './keyboard.css?raw';

defineOptions({ inheritAttrs: false });
const props = defineProps({ anchor: [Object,Function], modelValue: { type: [String, Number], default: '' }, type: { type: String, default: 'text' }, numberInput: Boolean,
  defaultValue: { type: [String,Number], default: undefined }, description: { type:String, default:'' }, label: String, disabled: Boolean, readonly: Boolean, min: [Number,String], max: [Number,String], step: [Number,String], required: Boolean,
  maxlength: [Number,String], virtualKeyboard: { type: Boolean, default: true }, dictionary: { type: String, default: `${import.meta.env.BASE_URL}dicts/baseDict.json` }, phraseDictionary: { type: String, default: `${import.meta.env.BASE_URL}dicts/phrases.json` } });
const emit = defineEmits(['update:modelValue','confirm','cancel','preview','focus','blur']);
const host=ref(), editor=ref(), panel=ref(), engine=ref(), engineInput=ref();
const candidateList=ref(),candidatePageSize=ref(4);
const caretMeasure=ref(),caretIndex=ref(0),caretX=ref(13),caretSelected=ref(false);
const caretPrefix=computed(()=>props.type==='password' ? '•'.repeat(caretIndex.value) : draft.value.slice(0,caretIndex.value));
const outlineShadowId=`hmi-number-shadow-${useId()}`;
const outline=ref(),outlinePath=ref(''),outlineFill=ref('');
const activeLabel=ref('输入');
const open=ref(false), draft=ref(''), original=ref(), language=ref('en'), upper=ref(false), dictReady=ref(false), dictStatus=ref('loading');
const numeric=computed(()=>props.numberInput || props.type==='number');
const error=computed(()=>numeric.value ? numberError(draft.value,props) : props.required && !draft.value ? '请输入内容' : '');
const resetDisabled=computed(()=>props.defaultValue===undefined || String(props.defaultValue ?? '')===draft.value ||
  (numeric.value && !!numberError(String(props.defaultValue ?? ''),props)) ||
  (props.maxlength != null && String(props.defaultValue ?? '').length>Number(props.maxlength)));
const restrictionHint=computed(()=>[
  numeric.value && (props.min != null || props.max != null) ? `范围 ${props.min ?? '不限'}–${props.max ?? '不限'}` : '',
  numeric.value && props.step != null && props.step!=='any' ? `步长 ${props.step}` : '',
  props.maxlength != null ? `最多 ${props.maxlength} 字符` : '',
  props.required ? '必填' : '',
].filter(Boolean).join(' · '));
const candidateHint=computed(()=>{
  if(props.type==='password')return '请使用键盘输入密码';
  if(language.value==='cn')return '中文键盘, 请使用拼音输入';
  return '英文键盘';
});
const headerHint=computed(()=>numeric.value ? error.value || [props.description,restrictionHint.value].filter(Boolean).join(' · ') : error.value || restrictionHint.value);
const letterRows=['qwertyuiop','asdfghjkl','zxcvbnm'];
const symbols=ref(false);
const activeKeyRows=computed(()=>symbols.value ? language.value==='cn'
  ? ['，。？！；：、…—·','“”‘’（）【】《》','＋－×÷＝％＠＃＆＊']
  : ['!@#$%^&*()','-_=+[]{};:',String.fromCharCode(39,34)+'<>/?'+String.fromCharCode(92)+'|~`'] : letterRows);
const fullNumberKeys=['7','8','9','4','5','6','1','2','3','sign','0','.'];
const numberKeys=['1','2','3','4','5','6','7','8','9','0','00','000','.','sign','backspace'];
let cleanup, restoreInputBorder, session=0, suppressFocus=false;
let sessionAnchor,sourceRadius,sourceCornerRadius;
const nativeInput=()=>sessionAnchor || (typeof props.anchor==='function'?props.anchor():props.anchor) || host.value;
async function position(token) {
  if (!open.value || token!==session) return;
  const input=nativeInput(), rect=input.getBoundingClientRect();
  const inputStyle=getComputedStyle(input);
  if(!restoreInputBorder){sourceRadius=inputStyle.borderRadius;sourceCornerRadius=parseFloat(inputStyle.borderTopLeftRadius)||0;}
  panel.value.style.setProperty('--hmi-input-radius',sourceRadius);
  if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) { cancel(); return; }
  if (!numeric.value) {
    fitCandidates();
    Object.assign(panel.value.style,{left:'50%',top:'50%',bottom:'auto',transform:'translate(-50%, -50%)'});
    return;
  }
  panel.value.style.setProperty('--hmi-number-align',inputStyle.textAlign || 'start');
  panel.value.style.setProperty('--hmi-number-direction',inputStyle.direction || 'ltr');
  if(!restoreInputBorder){
    const properties=['border-color','outline','box-shadow','background-color','transition','border-radius'];
    const saved=properties.map(name=>[name,input.style.getPropertyValue(name),input.style.getPropertyPriority(name)]);
    restoreInputBorder=()=>saved.forEach(([name,value,priority])=>value ? input.style.setProperty(name,value,priority) : input.style.removeProperty(name));
    input.style.setProperty('transition','none','important');
    input.style.setProperty('border-color','transparent','important');
    input.style.setProperty('outline','none','important');
    input.style.setProperty('box-shadow','none','important');
    input.style.setProperty('background-color',getComputedStyle(panel.value).backgroundColor,'important');
  }
  panel.value.style.transform='none';
  panel.value.style.maxHeight='none';
  const panelHeight=panel.value.getBoundingClientRect().height;
  const alignment=innerHeight-rect.top-12 >= panelHeight ? 'start' : 'end';
  const oppositeAlignment=alignment==='start' ? 'end' : 'start';
  const placements=['bottom-start','bottom-end','top-start','top-end',`right-${alignment}`,`right-${oppositeAlignment}`,`left-${alignment}`,`left-${oppositeAlignment}`];
  const result=await computePosition(input,panel.value,{strategy:'fixed',placement:placements[0],middleware:[offset(0),flip({padding:12,fallbackPlacements:placements.slice(1)}),shift({padding:12})]});
  if(open.value && token===session) {
    Object.assign(panel.value.style,{left:`${result.x}px`,top:`${result.y}px`,bottom:'auto'});
    const panelRect=panel.value.getBoundingClientRect();
    panel.value.style.borderRadius=sourceRadius;
    input.style.setProperty('border-radius',sourceRadius,'important');
    const side=result.placement.split('-')[0];
    if(side==='bottom' || side==='top'){
      const panelEdge=side==='bottom' ? 'Top' : 'Bottom';
      const inputEdge=side==='bottom' ? 'bottom' : 'top';
      panel.value.style[`border${panelEdge}LeftRadius`]='0px';
      panel.value.style[`border${panelEdge}RightRadius`]='0px';
      if(rect.left>=panelRect.left-1)input.style.setProperty(`border-${inputEdge}-left-radius`,'0px','important');
      if(rect.right<=panelRect.right+1)input.style.setProperty(`border-${inputEdge}-right-radius`,'0px','important');
    }
    // A flush shared corner belongs to the combined edge, so keep it square.
    if(side==='right' || side==='left'){
      if(Math.abs(panelRect.top-rect.top)<1)panel.value.style[side==='right' ? 'borderTopLeftRadius' : 'borderTopRightRadius']='0px';
      if(Math.abs(panelRect.bottom-rect.bottom)<1)panel.value.style[side==='right' ? 'borderBottomLeftRadius' : 'borderBottomRightRadius']='0px';
    }else{
      if(Math.abs(panelRect.left-rect.left)<1)panel.value.style[side==='bottom' ? 'borderTopLeftRadius' : 'borderBottomLeftRadius']='0px';
      if(Math.abs(panelRect.right-rect.right)<1)panel.value.style[side==='bottom' ? 'borderTopRightRadius' : 'borderBottomRightRadius']='0px';
    }
    outline.value.style.setProperty('--hmi-fill-background',getComputedStyle(panel.value).backgroundColor);
    outlineFill.value=numberPanelFill(rect,panelRect,result.placement,sourceCornerRadius);
    outlinePath.value=numberPanelOutline(rect,panelRect,result.placement,sourceCornerRadius);

  }
}
function readLabelText(label) {
  if (!label) return '';
  const copy = label.cloneNode(true);
  copy.querySelectorAll('.hmi-input-host,.hmi-keyboard-host,style,script,input,textarea,select,[popover]').forEach(element => element.remove());
  return copy.textContent.replace(/\s+/g, ' ').trim();
}
async function activate(event) {
  if(event?.type==='focus') emit('focus',event);
  if(open.value && event?.type==='click'){editor.value?.focus({preventScroll:true});return;}
  if(suppressFocus || open.value || props.disabled || props.readonly || !props.virtualKeyboard) return;
  document.dispatchEvent(new CustomEvent('hmi-input-open',{detail:host.value}));
  activeLabel.value=props.label || nativeInput()?.getAttribute('aria-label') || readLabelText(nativeInput()?.labels?.[0]) || '输入';
  symbols.value=false;original.value=props.modelValue; draft.value=String(props.modelValue ?? ''); open.value=true; const token=++session;
  await nextTick(); if(!open.value || token!==session)return;
  panel.value.showPopover();
  if(numeric.value)outline.value.showPopover(); editor.value.focus({preventScroll:true});
  editor.value.setSelectionRange(draft.value.length,draft.value.length);await updateCaret();
  await nextTick(); engineInput.value={target:editor.value,mode:props.type==='password' ? 'password' : language.value};
  cleanup=autoUpdate(nativeInput(),panel.value,()=>position(token),{animationFrame:true});
}
async function updateCaret(){
  if(!open.value || !editor.value)return;
  caretSelected.value=editor.value.selectionStart!==editor.value.selectionEnd;
  caretIndex.value=editor.value.selectionEnd ?? draft.value.length;
  await nextTick();if(!open.value || !editor.value)return;
  const input=editor.value,width=caretMeasure.value?.getBoundingClientRect().width || 0;
  caretX.value=Math.max(13,Math.min(input.clientWidth-13,13+width-input.scrollLeft+(numeric.value ? 1.5 : 0)));
}
function physicalInput(event) {
  if(props.virtualKeyboard){event.target.value=event.target===editor.value ? draft.value : String(props.modelValue ?? '');return;}
  if(!open.value){emit('update:modelValue',numeric.value && event.target.value!=='' ? Number(event.target.value) : event.target.value);return;}
  draft.value=event.target.value; emit('preview',draft.value);
}
function edit(key) {
  const input=editor.value;
  const result=editText(draft.value,input.selectionStart ?? draft.value.length,input.selectionEnd ?? draft.value.length,key,numeric.value,Number(props.maxlength ?? Infinity));
  if(numeric.value && !isAllowedNumericDraft(result.value,props))return;
  draft.value=result.value; emit('preview',draft.value);
  nextTick(()=>{if(open.value){input.value=draft.value;input.setSelectionRange(result.caret,result.caret);updateCaret();}});
}
function preserveEditorFocus(event){if(event.target !== editor.value)event.preventDefault();}
function selectAll(){if(engine.value?.cn_input)engine.value.cn_change(language.value);editor.value.focus({preventScroll:true});editor.value.select();updateCaret();}
function moveCaret(direction){
  const input=editor.value,start=input.selectionStart ?? 0,end=input.selectionEnd ?? start;
  const caret=start!==end ? direction<0 ? start : end : Math.max(0,Math.min(draft.value.length,start+direction));
  input.focus({preventScroll:true});input.setSelectionRange(caret,caret);updateCaret();
}
function engineEvent(){editor.value?.focus({preventScroll:true});return {preventDefault(){},stopImmediatePropagation(){},target:{style:{}}};}
function letterKey(event,key){engine.value?.clickKey(engineEvent(),upper.value ? key.toUpperCase() : key);}
function numericKey(event,key){if(!numeric.value && /^\d$/.test(key) && engine.value?.cn_input)engine.value.clickNumber(engineEvent(),key);else if(key==='backspace' && engine.value?.cn_input)engine.value.del(engineEvent());else edit(key==='sign' && !numeric.value ? '-' : key);}
let candidateMeasureKey='',candidateHistory=[];
function fitCandidates(){
  const list=candidateList.value,region=list?.parentElement,current=engine.value;
  if(!list || !region || !current?.cn_input){candidateMeasureKey='';candidateHistory=[];return;}
  const words=current.cn_list_str.slice(current.l_min,current.l_min+10);
  const width=region.clientWidth-[...region.children].filter(child=>child!==list).reduce((sum,child)=>sum+child.getBoundingClientRect().width,0)-Math.max(0,region.children.length-1)*8;
  if(width<=0)return;
  const key=JSON.stringify([current.cn_input,current.l_min,width,words]);
  if(key===candidateMeasureKey)return;
  if(current.l_min===0)candidateHistory=[];
  candidateMeasureKey=key;
  const probe=document.createElement('button');
  probe.type='button';probe.setAttribute('aria-hidden','true');
  probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;width:max-content;';
  list.append(probe);
  let used=0,count=0;
  for(const word of words){
    probe.textContent=word;
    const nextWidth=probe.getBoundingClientRect().width+(count ? 8 : 0);
    if(count && used+nextWidth>width)break;
    used+=nextWidth;count++;
    if(used>=width)break;
  }
  probe.remove();
  candidatePageSize.value=Math.max(1,count);
  current.l_max=current.l_min+candidatePageSize.value;
}
function candidateNext(){
  const current=engine.value;if(!current || current.l_max>=current.cn_list_str.length)return;
  candidateHistory.push(current.l_min);current.l_min=current.l_max;current.l_max=Math.min(current.l_min+10,current.cn_list_str.length);
  candidateMeasureKey='';nextTick(fitCandidates);
}
function candidatePrevious(){
  const current=engine.value;if(!current || current.l_min===0)return;
  current.l_min=candidateHistory.pop() ?? 0;current.l_max=Math.min(current.l_min+10,current.cn_list_str.length);
  candidateMeasureKey='';nextTick(fitCandidates);
}
function choose(word){engine.value.selectCN(word);edit(word);}
function space(){if(engine.value?.cn_input){edit(engine.value.cut_cn_list[0] || engine.value.cn_input);engine.value.cn_change(language.value);}else edit(' ');}
function resetDefault(){
  if(resetDisabled.value || props.defaultValue===undefined)return;
  engine.value?.cn_change(language.value);draft.value=String(props.defaultValue);emit('preview',draft.value);
  nextTick(()=>{if(open.value){editor.value.focus({preventScroll:true});editor.value.setSelectionRange(draft.value.length,draft.value.length);updateCaret();}});
}
function clear(){edit('clear');}
function clearPinyin(){engine.value?.cn_change(language.value);editor.value?.focus({preventScroll:true});updateCaret();}
function changeLanguage(){language.value=language.value==='cn'?'en':'cn';upper.value=false;engine.value?.cn_change(language.value);}
function changeCase(){language.value='en';upper.value=!upper.value;engine.value?.cn_change(upper.value?'en_cap':'en');}
async function dictionaryLoaded(status){dictStatus.value=status;dictReady.value=status==='success';language.value=status==='success' && props.type!=='password'?'cn':'en';await nextTick();engine.value?.cn_change(props.type==='password'?'password':language.value);}
function close(){
  restoreInputBorder?.();restoreInputBorder=undefined;
  open.value=false;++session;cleanup?.();cleanup=undefined;engineInput.value=undefined;
  panel.value?.hidePopover();outline.value?.hidePopover();outlinePath.value='';outlineFill.value='';
}
function cancel(){if(!open.value)return;emit('cancel',{original:original.value,value:draft.value});close();}
function confirm(event){
  if(error.value || props.disabled || props.readonly)return;
  if(engine.value?.cn_input){space();return;}
  const value=numeric.value && draft.value!=='' ? Number(draft.value) : draft.value;
  close();emit('update:modelValue',value);emit('confirm',{original:original.value,value});
  nativeInput()?.blur();
  if(event?.type==='keydown'){
    suppressFocus=true;
    nextTick(()=>{nativeInput()?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'instant'});nativeInput()?.focus({preventScroll:true});queueMicrotask(()=>{suppressFocus=false;});});
  }
}
function pasteInput(event){
  if(!props.virtualKeyboard || !open.value)return;
  event.preventDefault();
  const text=event.clipboardData?.getData('text/plain');
  if(text)edit(text);
}
function keydown(event){
  if(event.key==='Escape'){event.preventDefault();cancel();return;}
  if(event.key==='Enter' && open.value){event.preventDefault();event.stopPropagation();confirm(event);return;}
  if(event.key==='Tab'){cancel();return;}
  if(!props.virtualKeyboard)return;
  if(!open.value)return;
  event.stopPropagation();
  if(event.isComposing || event.key==='Process'){event.preventDefault();return;}
  const shortcut=event.ctrlKey || event.metaKey;
  if(shortcut){
    const key=event.key.toLowerCase();
    if(key==='a'){event.preventDefault();selectAll();}
    else if(!['c','v'].includes(key))event.preventDefault();
    return;
  }
  if(event.altKey)return;
  if(event.key==='Backspace'){event.preventDefault();numericKey(event,'backspace');return;}
  if(event.key==='Delete'){event.preventDefault();if(engine.value?.cn_input)clearPinyin();else edit('delete');return;}
  if(event.key.length!==1)return;
  event.preventDefault();
  if(numeric.value){edit(event.key);return;}
  if(event.key===' '){space();return;}
  if(language.value==='cn' && dictReady.value && /^[a-z]$/i.test(event.key))engine.value?.clickKey(engineEvent(),event.key.toLowerCase());
  else if(/^\d$/.test(event.key))numericKey(event,event.key);
  else edit(event.key);
}
function preventContextMenu(event){if(props.virtualKeyboard){event.preventDefault();event.stopPropagation();}}
function containsEvent(event){const path=event.composedPath();return path.includes(host.value)||path.includes(nativeInput());}
function outside(event){if(!containsEvent(event))cancel();}
function other(event){if(event.detail!==host.value)cancel();}
function focusOutside(event){if(!containsEvent(event)){cancel();emit('blur',event);}}
watch(()=>[props.modelValue,props.disabled,props.readonly,props.min,props.max,props.step],()=>cancel());
onMounted(()=>{document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',focusOutside,true);document.addEventListener('hmi-input-open',other);});
onBeforeUnmount(()=>{close();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',focusOutside,true);document.removeEventListener('hmi-input-open',other);});
function show(anchor){sessionAnchor=anchor;return activate();}
defineExpose({show,activate,cancel,focus:()=>nativeInput()?.focus(),blur:()=>nativeInput()?.blur(),keydown,physicalInput,isOpen:open});
</script>
