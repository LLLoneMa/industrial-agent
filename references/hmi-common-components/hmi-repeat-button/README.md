# HmiRepeatButton：单击与持续触发封装示例

## 来源与依赖

基于 **Vue 3 和原生 button／Pointer Events** 实现，不依赖 antdv-next 或键盘库。参考重点是短按、长按、指针捕获、取消与卸载清理。

已有 Vue 3 工程无需额外 UI 依赖；复制 HmiRepeatButton.vue 与 repeat-button.css，按目标构建链适配 CSS ?raw 导入。当前示例可使用 Vue 3.5+。

## 使用示例

在本目录上一级页面中：

```vue
<script setup>
import {ref} from 'vue';
import HmiRepeatButton from './hmi-repeat-button/HmiRepeatButton.vue';
const count = ref(0);
</script>
<template>
  <HmiRepeatButton :hold-delay="420" :repeat-interval="180" @trigger="count++">
    本地计数 {{count}}
  </HmiRepeatButton>
</template>
```

属性为 disabled、holdDelay（默认 420ms）、repeatInterval（默认 180ms，最小 16ms）。单击或每次连续操作只发 trigger，无参数；不要同时监听 click／repeat 发送业务命令，以免重复。默认插槽提供 pressed、holding，class/style 和原生按钮属性透传。

主指针释放、实际移出、取消、失去捕获、失焦、页面隐藏、禁用和卸载时停止本地触发。按住触发的节拍不是 RT 扫描周期，按钮也不实现通信保活、运动停止保障或安全联锁。

真实设备的允许条件、发送限频、停止、回执与超时应由业务层及 RT 定义。例子只改变本地计数，不连接设备、不创建或修改对象文件。主题和触屏尺寸沿用实际项目，不照搬示例操作名称。
