---
name: hmi-development
description: 开发 Vue 3 / React HMI 功能或完整应用，支持直接生成凹版印刷机整机 HMI。复用既有通信和服务，交付代码与相关验证。纯局部样式修改使用 hmi-screen-design。
---

# HMI 功能与应用开发

## 范围与按需读取

用户只改文案、颜色、字号、间距或局部布局且不改变业务语义时，直接按 hmi-screen-design 处理，不继续下面的应用开发步骤。功能和完整应用的区分遵循 industrial-development；明确的单页功能不自动变成整套 HMI 重新设计。

| 本次需要 | 读取内容 |
| --- | --- |
| 选择组件库／识别已有技术栈 | 先看目标工程；必要时读 [组件库规则](../../references/hmi.md#ui-组件库选择)。Vue 3 默认 antdv-next，React 默认 Ant Design，用户选择及已有工程优先。 |
| 新画面、触屏布局或交互 | hmi-screen-design 及其本次适用章节，不预读全部设计技能。 |
| 新建凹版印刷机或凹印整机 HMI | 按下方「生成凹印整机 HMI」执行。仅点名单个工作台时使用对应专项技能。 |
| 现场换机型，或管理员需要保存、预览和发布本机配置 | 使用 `gravure-machine-configuration`，复用项目已有配置页和运行配置服务。 |
| 凹版生产准备工作台 | 用 `gravure-production-preparation-ui` 的模板对接客户配方、色组准备检查和启停读回。 |
| 凹版工艺调试工作台 | 用 `gravure-process-engineering-ui` 的模板对接色组微调、检测、相位保存与恢复、预对版及涂布读回。 |
| 凹版套准监测／套准检测工作台 | 按需使用 `registration-monitor-ui` 的 Vue 模板或移植其中的监测组件。接入设备时按客户工程已有接口替换本地 Mock。 |
| 工艺或用户参考 | 目标工程及 workspace 相关 docs/，按 [资料读取](../../references/workflow.md#用户工程资料读取) 查找所需文件，新增资料无需重装。 |
| 变量绑定、参数或命令 | [变量文件](../../references/hmi.md#hmi-变量访问文件与缺失处理)、[命令与反馈](../../references/hmi.md#命令与反馈)；按需用 hmi-domain-modeling／hmi-device-integration。 |
| 网关、报警、用户、配方接入 | [服务参考](../../references/services.md) 及对应 README、已有接口；优先复用，业务任务必要的源码调整按范围处理。 |
| 多套 HMI／RT 目标有歧义或跨工程语义变化 | [目标判断](../../references/workflow.md#多套-hmirt-的目标判断)、industrial-cross-app 的相关范围。 |
| 整套应用或架构重构 | [共同流程](../../references/workflow.md)、[执行方法](../../references/engineering-method.md)；需正式记录时读 [交付格式](../../references/delivery.md)。 |

需要额外视觉／交互方法时由 hmi-screen-design 选择内置设计技能，按共同来源规则复用用户／宿主适用副本；不一次加载全部设计方法。只读表中适用项和章节。当前会话已核实且未变的上下文直接复用；小功能不强制任务编号、四角色交接、复用台账或测试矩阵。

## 生成凹印整机 HMI

宿主缺少以上行业专项技能且任务需要模板时，按[行业资源流程](../../references/industry-planning.md)使用 fetch --request 获取对应模块及依赖，核对 decision 和回执后读取返回目录的 skills/。局部任务不默认取整包。

在已有基础 Demo 生成完整项目时按[行业资源流程](../../references/industry-planning.md)获取凹印包，按包内 references/gravure-integration.md 接入原工程，复用实际组件和路由，核对来源、状态和断线表现。

首次生成前按[行业选择与一致性检查](../../references/industry-planning.md)核实客户原件、目标模型及模拟范围。已有基础 Demo 时按原工程路由、状态与服务增量实施。需要隔离示范时用行业工具生成到临时目录并核对实际产物，不能覆盖已有应用或在客户工作区另建平行工程。

仅明确新建独立整机界面示范时使用凹印 hmi 模块及依赖内 skills/hmi-development/ 下的整机生成器，例如 `node scripts/create-gravure-hmi.mjs <新目录> --units 5 --unwind 1 --rewind 2 --recipe PU1,PU2,PU3,PU4,PU5 --primary '#124e76'`。按模型传参，无资料时采用八色、双放双收、首单三组的本地模拟。需要对接实机时核对工程中的机型、对象和反馈，单个界面模块没有整机集成资料。

在新工程运行 `npm ci`、`npm run build` 和 `npm run dev`。从整机总览选中一个色组，检查生产准备、工艺调试、套准与历史能打开并保留对象，再检查卷轴、张力和报警入口。向客户交付工程位置与打开方式。

## 接收业务参考与保留客户修改

从当前业务根下 `.industrial-agent/` 的指南和资料索引取得适用业务 reference，按 [页面数据与身份规则](../../references/hmi.md#按项目业务资料实现页面) 核对对象、参数、操作和完成依据。资料尚未整理或语义变化时由 industrial-requirements 处理，前端不另造一套业务定义。

新增或持续修改在客户当前源码上增量实现，保留已认可文案、布局、配置、映射和行为；不从原 Demo 重建覆盖。实时 3D／运动／拾取时才读取 [3D 方法](../../references/hmi-3d.md)。开发完成后自动更新受影响项目说明及视觉／业务约定。

## 实现

1. 核实目标、入口、现有组件与直接依赖；新功能检查相关路由、状态和服务用法，不为局部工作扫描整个 workspace。目标不明确才询问。
2. 依据本次工艺、操作和异常需求实现页面／组件、路由、本地化、真实绑定与反馈，沿用 Vue 3 / React 实际技术栈及公开通信接口。完整 HMI 再设计整体导航和信息架构，不交付静态 HTML 或计划替代实际应用。
3. 真实绑定文件通常在 `<HMI项目根>/assets/available_objects.js`，已有 src/assets 等路径以实际引用为准。文件来自真实 OD 导出；纯消费任务保持只读。缺文件／变量时核实来源和可用工具，任务所需生成同步转 industrial-cross-app，工具不可调用时由客户完成导出后检查续接；不生成替代生产字典。
4. 控制操作核实真实 key、权限、范围、前置和完成反馈，不把发送成功当设备完成，不另建连接。涉及 RT 源码、单位、共享契约或控制语义变化时升级对应控制／跨端核对；只读分析不扩大修改授权。
5. 按影响执行已有 lint／类型检查、相关组件或页面测试；公共组件、路由结构或构建链受影响时扩大检查。完整应用、控制语义与联合验收再使用 industrial-testing；不因触及 HMI 就要求全套联调、现场连接或重复构建。

返回实际修改、验证结果和未验证／阻塞项即可；正式验收才整理需求映射及完整证据。已授权的明确任务继续实施，不增加固定审批，不编造工艺、数据或测试结果。

## 可选组件参考

确需封装类似业务组件且已有实现不足时，按 [组件读取时机](../../references/hmi.md#可选-hmi-组件读取时机) 选择单个示例的 README、SFC 和依赖，不整包加载。示例基于 Vue 3；React 或其他 UI 库按真实 API、生命周期与交互迁移验证，不直接复制 Vue 实现。
