# HmiInput：HMI 参数输入封装示例

## 来源与二次封装

基于 **antdv-next 的 Input、StyleProvider** 包装输入外观、属性和插槽，再组合相邻的 **HmiKeyboard** 管理草稿与软键盘。它不是另写一套输入控件；业务页面通过明确事件处理最终提交。

## 依赖与文件

- Vue 3.5+、antdv-next；当前源码参考 antdv-next 1.5.2 的 API，目标工程已有版本需先核对。
- 还依赖 `../hmi-keyboard/HmiKeyboard.vue` 及其辅助文件、浮层定位库和键盘引擎；具体安装及补丁见 [键盘说明](../hmi-keyboard/README.md)。即使关闭软键盘，当前源码仍有静态导入，不应声称只复制本文件即可构建。
- 没有这些依赖的新项目，可先安装 `vue@^3.5.6`、`antdv-next@1.5.2`，再按键盘说明补齐；已有工程复用已有兼容依赖，不自动强制升级。

## 使用示例

在两个示例目录的上一级 Vue 页面中：

```vue
<script setup>
import {ref} from 'vue';
import HmiInput from './hmi-input/HmiInput.vue';
const draftValue = ref(25);
function confirmValue({value}) {
  // 仅处理本地确认；业务层另核对真实对象、权限、范围和反馈。
  draftValue.value = value;
}
</script>
<template>
  <HmiInput v-model="draftValue" number-input label="本地示例数值"
    :min="0" :max="100" :step="1" @confirm="confirmValue" />
</template>
```

0–100 是示例范围，不是工艺量程。关键属性为 modelValue、label、numberInput/type、min/max/step、required、disabled/readonly、virtualKeyboard、dictionary/phraseDictionary；已有 antdv-next Input 的属性及插槽透传到输入控件。

虚拟键盘模式中，update:modelValue 在确认后发出，preview 只表示草稿；confirm/cancel 提供 `{original, value}`。关闭虚拟键盘时普通输入可直接产生 model 更新，不能把 v-model 更新统一视为设备提交。暴露 focus、blur、cancel；以实际 SFC 接口为准。

## 适配边界

接入目标主题和真实公开绑定 API；中文输入所需词库由目标项目提供。取消、卸载或断线不能产生设备写入。组件的 readonly 与业务授权分别核对，不能因 is_read_only=false 就自动发送操作。
