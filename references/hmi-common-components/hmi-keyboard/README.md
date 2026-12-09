# HmiKeyboard：软键盘二次开发示例

## 来源与二次开发

复用 **vue3-virtual-keyboard-cn 1.0.5** 的拼音／候选词算法，通过 KeyboardEngine.mjs 扩展其方法并关闭上游渲染；HmiKeyboard.vue 自己负责面板、焦点、草稿、确认／取消和数字输入。浮层位置使用 **@floating-ui/dom**。它不是只换皮的第三方键盘，也不自动接管所有全局输入框。

## 需要安装的依赖

已有工程先检查版本；缺少时使用目标包管理器安装兼容版本，例如：

```sh
pnpm add vue@^3.5.6 @floating-ui/dom@^1.8.0 vue3-virtual-keyboard-cn@1.0.5
pnpm add -D sass
```

Sass 用于上游 keyboardIndex.vue 的 SCSS 构建。当前示例的 CSS 使用 ?raw 导入，构建链须支持 Vue SFC 与原始文本 CSS 导入，Vite 项目按已有配置复用。

本目录的 `vue3-virtual-keyboard-cn@1.0.5.patch` 修复上游词库初始化／异常处理，不能只安装依赖而漏掉补丁。将补丁放在目标项目维护的位置，再把下面配置合并到目标 pnpm-workspace.yaml，路径替换为其真实相对路径：

```yaml
patchedDependencies:
  vue3-virtual-keyboard-cn@1.0.5: src/components/hmi-keyboard/vue3-virtual-keyboard-cn@1.0.5.patch
```

采用其他包管理器时使用它实际支持的等价补丁机制，不能忽略补丁或假定参数相同。

## 文件和职责

- HmiKeyboard.vue：唯一 SFC，负责输入会话与面板。
- KeyboardEngine.mjs：对第三方拼音候选引擎的局部适配。
- keyboardModel.mjs：草稿编辑与数字语法／范围校验。
- numberPanelOutline.mjs、keyboard.css：面板形状和样式。
- patch 文件：上游适配；不包含 node_modules、词库数据或测试文件。

## 业务使用

通常通过 HmiInput 组合使用，无需单独实例化。单独使用时，需要提供真实输入 anchor，并通过组件 ref 的 show／activate 打开会话；先阅读 SFC 中 defineExpose 和 props，按当前项目的焦点生命周期接入。

关键属性与 HmiInput 一致，另有 anchor（元素或返回元素的函数）。事件包括 update:modelValue、confirm、cancel、preview、focus、blur。数字面板在本地编辑，确认才提交；Enter／Escape 按当前会话确认／取消。

## 中文词库与边界

本示例不打包基础／词组词库。中文输入时由目标项目提供与引擎格式兼容的静态 JSON，并通过 dictionary、phraseDictionary 指定 URL；默认 URL 是 BASE_URL 下的 dicts/baseDict.json 与 dicts/phrases.json，不代表文件已存在。保留所选词库的来源与许可。数字模式不需要词库；词库缺失或异常按组件逻辑降级，不伪造中文候选可用。

焦点、Popover、Shadow DOM 和触屏表现需要目标浏览器核验。键盘只产生界面事件，不发送设备命令、不生成 OD 文件，也不代替设备权限或 RT 联锁。
