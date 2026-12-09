# HMI 通用组件封装示例

精选 4 个 Vue 3 SFC 示例，每个组件一个目录。它们用于帮助 AI 理解“如何基于已有 UI／键盘能力封装工业业务交互”，不是需要整包安装的组件库，提交与发布内容不包含 Demo 工程、测试、词库数据或依赖安装目录。本地开发测试保留在 Git 忽略的 `local-tests/hmi/`，直接验证此处源码。

| 示例 | 封装来源 | 重点 |
| --- | --- | --- |
| [HmiInput](hmi-input/README.md) | antdv-next Input + 本目录 HmiKeyboard | 输入外观、字段属性透传、草稿确认／取消、业务事件 |
| [HmiKeyboard](hmi-keyboard/README.md) | vue3-virtual-keyboard-cn 的候选词引擎二次开发 | 独立输入会话、自定义软键盘面板、数字校验、词库降级 |
| [HmiSegmented](hmi-segmented/README.md) | antdv-next Segmented | 互斥选项、主题和触屏尺寸、受控值及选项事件 |
| [HmiRepeatButton](hmi-repeat-button/README.md) | Vue 3 + 原生 button／Pointer Events | 单击、按住重复、取消与卸载清理，不依赖第三方 UI 库 |

## AI 什么时候读取

当需要封装或改造 HMI 业务组件时，先选与任务相符的示例，读取对应 README，再检查 SFC 及其局部依赖。已有业务组件满足需求时直接复用；不要为了使用示例重建组件库、安装所有依赖或覆盖目标主题。

- 保持每个示例目录内的相对路径；HmiInput 额外依赖相邻的 hmi-keyboard 目录，复制时一并处理，或替换成目标已有键盘。
- 这些源码原来使用 Vite 的 CSS ?raw 导入；使用其他构建链时按目标方式适配，不能仅复制 SFC 就宣称可运行。
- 当前示例仅为 Vue 3。React 项目借鉴交互与业务边界，按其现有组件体系实现，不直接导入 .vue。
- 业务数据绑定使用目标工程真实 OD 导出。示例不提供设备变量、不创建或修改 available_objects，不把本地 confirm／change／trigger 当作设备已完成。
- 本地草稿／preview 不写设备；业务层在权限、只读、范围和前置条件满足后调用已有公开 API，按真实回执处理拒绝、超时及结果未知。
- 本目录默认不进入助手安装包；需要随完整包提供时由维护者显式选择组件参考。

## 来源

由本项目原有可选 HMI UI 参考精简而来，原始摘要与本次整理见 provenance.json。保留的底层依赖及补丁各自遵循原许可；原组件自身的发布许可未明确，不擅自标记为 MIT。采用前检查目标工程、依赖版本和实际交互行为，示例不代表现场设备或安全功能验收。
