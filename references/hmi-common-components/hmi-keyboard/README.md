# HmiKeyboard

独立 HMI 输入法组件，不绘制源输入框。可与自定义输入、其他 HMI 业务组件组合；HmiInput 已使用它。包含数字面板、完整键盘、拼音候选、物理键盘、校验和草稿确认。

```vue
<script setup>
import {ref} from 'vue';
import HmiKeyboard from './hmi-keyboard/HmiKeyboard.vue';
const value=ref(30), source=ref(), keyboard=ref();
const anchor=()=>source.value;
</script>
<template>
  <input ref="source" :value="value" readonly inputmode="none"
    aria-label="自定义张力" @click="keyboard.show(source)" />
  <HmiKeyboard ref="keyboard" v-model="value" :anchor="anchor"
    number-input label="自定义张力" :min="0" :max="200" :step="1" />
</template>
```

额外参数 `anchor: HTMLElement | (() => HTMLElement)` 指定用于定位和源外观同步的真实控件。推荐传返回 DOM 的函数，避免首次渲染时 ref 尚未挂载；也可以在 `show(element)` 时指定。数字面板应提供 anchor；文本面板仍需要它来恢复源控件状态。

## 暴露的方法

| 方法 | 用途 |
| --- | --- |
| show(anchor?) | 使用指定源控件打开面板；组件挂载后调用 |
| activate(event?) | 使用 anchor 参数打开；可连接源控件 focus/click |
| cancel() | 撤销草稿并关闭 |
| focus() / blur() | 聚焦 / 取消聚焦源控件 |
| keydown(event) | 将源控件的键盘事件交给输入法处理 |
| physicalInput(event) | 使用普通输入模式时同步源 input 事件 |
| isOpen | 只读打开状态，Vue 组件 ref 上自动解包 |

自定义源控件需自行连接上述事件；面板编辑框已自动支持实体键盘，无需额外监听全局事件。不要把 preview 直接写回 modelValue，否则会触发外部更新保护关闭面板。

输入属性、草稿事件和确认行为见 [HmiInput 共用接口](../hmi-input/README.md)。独立使用键盘仅需 Vue 3.5+ 与 @floating-ui/dom（验证版本 1.8.0）。需要支持 Popover API、Vue SFC、CSS `?raw` 和模块相对 URL。

## 目录与迁移

整目录复制，保留以下相对路径。

- `HmiKeyboard.vue` 和 `keyboard.css` 提供面板、触摸、实体键盘、浮层与焦点处理。
- `KeyboardEngine.mjs` 管理每次输入的拼音、候选词和翻页。共用数据由 `keyboardDictionary.mjs` 加载，匹配由 `keyboardPinyin.mjs` 完成。
- `keyboardModel.mjs` 负责草稿与数字范围校验，`numberPanelOutline.mjs` 计算数字面板轮廓。
- `dicts/` 随组件一起复制，部署时保留构建输出的 JSON 和来源声明。使用本地应用静态服务即可，无需外部词库服务。

## 主题、词库与部署

面板使用主题变量，数字面板贴近源控件，文本面板居中。支持 Popover 顶层和 Shadow DOM，数字定位依赖 `@floating-ui/dom`。键盘只编辑当前控件的草稿，确认后才更新原值。

Vite 按相对模块路径将[基础字典](./dicts/baseDict.json)、[词组字典](./dicts/phrases.json) 和[来源说明](./dicts/NOTICE.md) 输出为独立资源。无需第三方键盘包或 pnpm 补丁。可单独覆盖 `dictionary` 或 `phraseDictionary`，未指定的参数继续使用内置词库。将 `phraseDictionary` 设为空字符串可关闭词组匹配。

首次打开文本面板时按需加载词库。同一地址的请求和已加载数据可在多个面板间复用，拼音和草稿互相独立。词库请求失败、超过 8 秒或数据格式无效时，面板仍可输入英文，下次打开会重试失败的请求。数字和密码面板不请求词库。
