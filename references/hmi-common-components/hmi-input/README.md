# HmiInput

基于 antdv-next Input 的业务输入框，组合独立 HmiKeyboard，统一数值校验、草稿确认和主题。优先用于 HMI 参数输入。

## 迁移到现有 Vue 项目

1. 将 `hmi-input/` 和完整的 `hmi-keyboard/` 放在同一父目录，示例页面放在该父目录。保留键盘辅助模块、CSS、`dicts/` 下的两份 JSON 和 NOTICE.md。
2. 复用 Vue 3.5+、antdv-next 和 @floating-ui/dom。已核对的组合为 Vue 3.5.17、antdv-next 1.5.2 和 @floating-ui/dom 1.8.0。关闭虚拟键盘也保留静态导入。构建需支持 Vue SFC、CSS `?raw` 和模块相对资源 URL，运行环境需支持 Popover API。
3. 旧版升级时同时替换输入框与键盘，保留目标项目的业务修改。若原先显式传入旧的公共词库地址，去掉这两个参数即可恢复内置词库。确认没有其他使用者后再清理旧键盘包、补丁配置及旧静态文件。无需为本组件安装 Sass。
4. 在目标路径构建并打开页面，测试拼音选词、数字范围、取消及外部值更新。下方量程与单位仅供本地演示。

```vue
<script setup>
import {ref} from 'vue';
import HmiInput from './hmi-input/HmiInput.vue';
const name=ref('');
const target=ref(30);
</script>
<template>
  <HmiInput v-model="name" label="设备名称" placeholder="输入拼音后选择候选词" />
  <HmiInput v-model="target" number-input label="目标值"
    :min="0" :max="200" :step="1" :default-value="30"
    @confirm="({value}) => console.log(value)">
    <template #suffix>mm</template>
  </HmiInput>
</template>
```

支持 antdv-next Input 的透传属性（如 placeholder、class）及插槽（如 prefix、suffix）。`ref` 暴露 `focus()`、`blur()`、`cancel()`。背景、边框通过所在主题的 HMI 输入样式控制；单位放在 suffix 内。面板本身的外观和输入逻辑不应在业务页面复制。

## 输入参数（HmiInput 与 HmiKeyboard 共用）

| 参数 | 类型 | 默认值 | 用途 |
| --- | --- | --- | --- |
| modelValue / v-model | string / number | `''` | 已提交值；面板编辑期间保持原值 |
| label / description | string | 未设置 / `''` | 字段名、可选描述 |
| numberInput | boolean | false | 数字面板，确认输出 number；空值输出空字符串 |
| type | string | text | number 等同 numberInput；password 隐藏编辑内容 |
| min / max / step | number / string | 未设置 | 数字范围和步长。正整数步长且下限为整数或未指定时禁止输入小数 |
| required | boolean | false | 不允许确认空值 |
| maxlength | number / string | 未设置 | 文本最大长度 |
| defaultValue | string / number | 未设置 | 提供业务默认值后显示重置；仍需确认提交 |
| disabled / readonly | boolean | false | 禁用 / 只读，不打开面板 |
| virtualKeyboard | boolean | true | false 时关闭软键盘，使用普通输入方式 |
| dictionary | string | 内置 `baseDict.json` | 可指定自定义基础词库 URL |
| phraseDictionary | string | 内置 `phrases.json` | 可指定自定义词组词库 URL，传空字符串可关闭词组匹配 |

## 事件与提交

- `update:modelValue(value)`：面板确认后提交；关闭软键盘模式下随普通输入更新。
- `confirm({ original, value })`：明确确认后通知业务层。
- `cancel({ original, value })`：取消草稿；不修改 v-model。
- `preview(value)`：编辑中的草稿字符串，仅供预览，不用于设备写入。
- `focus(event)` / `blur(event)`：输入焦点通知。

实体键盘可编辑面板草稿，数字模式过滤字母、科学计数法及不允许的符号；Enter 确认、Escape 取消。Tab、点击外部、打开其他输入面板会撤销草稿。外部修改已提交值、范围或禁用状态会关闭面板，避免覆盖较新值。确认提交仍须由业务层负责权限、设备通信和失败回滚。

## 主题、词库与部署

面板使用主题变量，数字面板贴近源控件，文本面板居中。支持 Popover 顶层和 Shadow DOM，数字定位依赖 `@floating-ui/dom`。键盘只编辑当前控件的草稿，确认后才更新原值。

中文输入由 [HmiKeyboard](../hmi-keyboard/README.md) 处理。迁移时一并复制完整的 `hmi-keyboard/` 目录，词库和来源说明已包含在内，无需配置 pnpm 补丁。词库加载失败时可继续输入英文，数字和密码面板不请求词库。
