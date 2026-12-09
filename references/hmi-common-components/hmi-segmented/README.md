# HmiSegmented：互斥选项二次封装示例

## 来源

基于 **antdv-next Segmented、StyleProvider、ConfigProvider**，封装受控选项值、触屏尺寸、主题及持续存在的滑块。适用于已经明确业务语义的少量互斥选项，不包含设备模式切换逻辑。

## 依赖与文件

- Vue 3.5+、antdv-next；当前示例参考 antdv-next 1.5.2。已有工程检查兼容性后复用，不默认安装另一套 UI 库。
- 缺少依赖时可使用目标包管理器安装 `vue@^3.5.6`、`antdv-next@1.5.2`。
- HmiSegmented.vue、segmented.css、selectLayout.mjs、theme.js 一起迁移；CSS ?raw 导入需要构建链支持。
- theme.js 只是最小参考状态，应改接目标已有主题；不能覆盖目标全局样式。

## 使用示例

在本目录上一级页面中：

```vue
<script setup>
import {ref} from 'vue';
import HmiSegmented from './hmi-segmented/HmiSegmented.vue';
const selected = ref('first');
const options = [{label:'选项一', value:'first'}, {label:'选项二', value:'second'}];
</script>
<template><HmiSegmented v-model="selected" :options="options" label="本地示例选项" /></template>
```

关键属性：modelValue（兼容 value）、options、disabled、label、height（默认 44）、block（默认 true）、activeBgColor。options 可使用原始值或包含 label/value/disabled 的对象。事件为 update:modelValue、update:value、change(value, originalOption)、focus、blur；支持 option 插槽，保留原选项业务数据。

## 业务边界

布局和指针命中范围按目标触屏核验；该组件的本地选中值不代表 RT 已接受或完成模式切换。控制操作仍须经过目标业务层的权限、前置、拒绝和反馈流程。选项来自真实工艺，不把本示例字符串写入 available_objects。
