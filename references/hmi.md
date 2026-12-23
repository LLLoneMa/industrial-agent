# Vue 3 / React HMI 开发规则

## 读取范围

按 hmi-screen-design／hmi-development 的触发条件定位所需章节，不全文加载。局部样式不默认读取工艺、对象、命令与服务；新增绑定或控制交互才补相关规则。下列工程识别与验收清单按实际差异选用，整套应用才做完整覆盖，不因一次字号调整重查全部视口、点位和服务。

## UI 组件库选择

- 用户显式指定 UI 组件库时，以用户选择为准，按实际框架和该库规范设计、封装与实现；若与工程框架不兼容，先说明冲突并确认适配方案，不静默换库。
- 用户未指定时，新建 HMI 默认采用 Vue 3 + antdv-next；Vue 3 工程新增 UI 能力默认选用 antdv-next。已有工程优先复用现有组件库与主题，不为默认选型自动迁移或引入第二套 UI 库。
- React HMI 默认使用 Ant Design（依赖包 `antd`）；已有工程优先沿用现有组件库与主题。Vue 3 使用 antdv-next，React 使用 Ant Design，按实际框架选择对应组件、API 与封装方式，不跨框架直接导入。
- 开发前检查实际依赖与版本，仅安装当前任务缺少的必要依赖；业务封装遵循所选组件库，参考示例不覆盖用户选型。

HMI 支持 Vue 3 / React 两种技术栈。已有工程沿用实际框架和工具链，新建工程按上述选型优先级确定，不为复用示例强制迁移或混用。如用户提供单页或截图参考，实际交付仍拆分为目标框架的布局、页面与组件。

## 工艺驱动的深度设计

目标 HMI 模板工程需按真实设备、模式、工步和操作员任务形成信息架构、导航、工艺画面、操作与异常反馈，并交付具体业务闭环。模板布局和组件可按需求重组，现有通信与公开能力优先复用。

报警、用户和配方的项目界面可深度设计，底层模块通常开箱使用；先接入和配置，只有特殊需求或能力缺口才安排服务扩展。

## 识别与实现

先核对 package.json、入口、组件文件、路由、状态、测试及公开通信 API；不能只凭截图或目录名推断框架。沿用已有命名、组件库和项目约定，只实现本次需要的画面。

| 事项 | Vue 3 | React |
| --- | --- | --- |
| 页面组件 | SFC 与项目现有组合式 API | 函数组件、JSX/TSX 与项目现有 hooks |
| 视图状态 | 响应式状态、computed 与事件 | state、派生数据与事件 |
| 订阅生命周期 | 沿用组合式绑定，按挂载/卸载清理 | 沿用公开 hook 或 effect，保证注册与清理匹配 |
| 路由、全局状态与主题 | 使用现有方案，Pinia 仅在工程采用时使用 | 使用现有路由、状态和主题方案，不引入 Vue 依赖 |
| 验证 | 现有类型、构建、组件及浏览器测试 | 现有类型、构建、组件及浏览器测试；启用 StrictMode 时核对重复挂载行为 |

用声明式渲染和组件事件实现交互，不用手动 DOM/hidden 切换拼装应用，不以 iframe、v-html 或 dangerouslySetInnerHTML 将整页参考当作最终实现。

## 通信与工业语义

复用现有连接与公开读写入口，不在每页重建通信。按真实 available_objects 及其来源确认 key、类型、权限、单位和反馈；质量或时间字段没有公开提供就不编造。

Vue composable 与 React hook 的名字相似不代表可互换。Vue 响应式返回值不能直接假定可在 React 中订阅和更新。目标仅提供 Vue 专属绑定时，明确最小公开兼容适配及其验证范围；不因此重建协议、连接或伪造接口。

订阅注册与释放必须匹配，开发环境重复挂载不应造成监听累积或设备写入。设备命令由明确用户操作及命令契约驱动，不把渲染或挂载当作写入触发器。未知、合法零值、断线旧值及结果未知分别展示。

## 资源适用性与完成条件

references/hmi-common-components 中的封装示例是 Vue 3 专属资源。React 可参考工业交互、视觉和绑定语义，需按实际框架实现，不能直接导入 .vue 组件；现有资源不证明 React 目标工程已验证。

在目标 Vue 3 / React 工程实际构建和运行，验证导航、绑定清理、输入确认/取消、断线及命令反馈，再完成本次相关隔离联调。模板预览、另一框架的组件测试不能替代目标工程验收。记录执行命令、结果、截图和未验证项。

HMI 消费侧不手改生成对象；涉及 RT 源定义或公开契约变化时转跨端任务。实际工程按 [开发与接入规则](workflow.md)识别并记录证据。

## 触屏设计与验收

适用：Vue 3 / React HMI 上位机，主要输入为手指触摸。以下是本插件工程基线，不声称是所有工业设备的法定标准。戴手套、振动、安装距离、显示缩放应在现场提高要求。

## UX 设计原则

**UX 保持克制，非必要不新增交互。** HMI 和监测大屏优先让人看清工艺、状态与异常。只有当现有画面难以表达变化、操作不易完成或容易误触时，才在对应位置补充交互反馈。

- **优先就地反馈。** 选中色组时突出对应编号并同步读数，输入越界时在字段旁提示允许范围。已有反馈足够时，不再叠加弹窗、浮层或重复提醒。
- **动效只用于解释变化。** 静态标记能说清的就保持静态。需要表现物料流向或工步切换时，只突出变化的局部。避免装饰性循环动画、数字滚动、整屏转场和自动运镜。
- **保留必要反馈。** 焦点、禁用原因、报警、断线、必要的操作确认和命令结果要清晰可辨。关键状态变化立即显示，不等待动画结束，也不只靠短暂提示传达。

### 设计取舍与常见问题

以信息可读、状态真实、操作可辨和工艺关系正确为必须满足的条件。布局、卡片数量、圆角、材质、配色和动效按任务选择；已有工程约定与用户明确偏好优先，但不能掩盖关键状态或改变控制语义。以下用于发现问题，不作为统一外观模板：

- 删除没有信息或操作价值的小字、口号与重复解释；保留设备名称、单位、范围、报警原因和必要操作提示，不按固定比例删文案。
- 同一组数据优先靠对齐、间距和标题组织；卡片用于区分独立任务或操作区域，避免只为装饰而层层套容器。高密度画面可以成立，前提是主次明确、关联清楚。
- 颜色、阴影、渐变与材质应帮助识别选中、分组、空间或设备结构；不能抢过报警和关键读数。风格效果按场景选择。
- 次要参数可放入详情；报警、联锁、当前操作条件和关键反馈不得为追求简洁而隐藏。主操作按任务组织，不机械限制为整页一个按钮。
- 交互立即显示已接收或处理中，设备结果仍以真实反馈为准。需要动效时保持进入、退出与中断的空间连续性，快速操作和关闭动效都不影响任务完成。

使用参考图时先确定本次借用的配色、排版或部件表达，再按目标视口调整；无需整页照搬或为了“高级感”添加无依据的元素。

## 视觉约定与数据映射

从相关实现确认技术栈、主题、组件、数据与操作条件，结合参考确定以下视觉约定：

| 约定 | 明确内容 |
| --- | --- |
| 构图与信息 | 主体比例、信息分区、导航和关键操作位置 |
| 表面与边界 | 背景层级、圆角、边框、阴影、透明度与模糊 |
| 排印与色彩 | 字号层级、颜色职责与数值对齐 |
| 反馈与动效 | 状态反馈、过渡属性与关闭动效后的表达 |

多参考组合可采用以下方式：

- 共用骨架：不同页面共享导航、网格与信息层级。
- 更换皮肤：保留布局，替换配色与材质。
- 场景与操作分层：背景表达空间关系，前景承载读数和操作。
- 切换视图：通过明确入口呈现总览、趋势和维护等任务。

根据需要判读的数据关系选择表达方式：

| 需要判读的关系 | 表达方向 |
| --- | --- |
| 顺序、连接与流向 | 流程、路径及关联测点 |
| 大小、差异与分布 | 对齐比较、偏差或分布图 |
| 空间位置与对象归属 | 布局定位及对象详情 |
| 随时间变化 | 趋势、事件及时间关联 |

对象身份、单位、时间范围、阈值及数据质量以实际工程为依据，模拟数据明确标记。完成后检查关键任务，以及跨页面的排印、表面、边界和反馈一致性。

## 全局样式：字号、颜色、间距

新建 HMI、页面或业务组件，以及调整布局或主题时，**先定操作视口、字号、颜色和间距，再排版**。用户明确要求和已确认的项目规范优先，缺项用下列样板值。即使只有配色参考，也要单独核对文字和触摸尺寸。

[打开样式预览](hmi/preview.html)可切换十套配色，查看实际字号和间距，复制变量与色值。离线使用时让预览文件与[全局变量样板](hmi/index.css)位于同一目录。

### 字号

先按信息用途选字号。表格、导航和告警中的必要信息按正文处理。屏幕放不下时优先减少条目、重排或分页，按[实际操作视口](#尺寸排版与容量)核对缩放后的字号。

| 用途 | 样板变量 | 默认值 | 选用依据 |
| --- | --- | --- | --- |
| 辅助说明、单位、时间 | `--hmi-font-aux` | 14px | 仅用于次要信息，单位紧邻数值 |
| 正文、字段名、表格、导航、报警正文 | `--hmi-font-body` | 16px | 主要文字选 16 或 18px |
| 输入值、主要操作 | `--hmi-font-control` | 18px | 选 16 或 18px，检查实际输入框和按钮文字 |
| 页面标题 | `--hmi-font-title` | 24px | 22–28px |
| 关键读数 | `--hmi-font-value` | 28px | 24–32px，使用等宽数字 `tabular-nums` |

### 颜色

无主题约定时默认使用 **配色1 · 雾蓝银白**。以中性画布和面板承托内容，少量强调色突出选中与主要操作。**6∶3∶1** 是构图参考，随信息重点调整；报警、工艺分类和场景模型按实际信息需要表达。配色2的琥珀色按钮配深色文字。配色3使用深色面板，状态色也随之切换。

先分配颜色职责，再选择色值；已有工程的状态含义优先，参考图中的颜色不能直接作为设备状态定义。

| 职责 | 现有变量 | 使用边界 |
| --- | --- | --- |
| 主操作与选中 | `--theme-primary`、`--theme-selected` 及对应文字色 | 表达交互重点，不代替报警 |
| 分类与图表 | `--theme-series`，按需增加系列色 | 同一对象跨页面保持一致，配合名称、标记或线型 |
| 中性层级 | canvas、panel、surface、text、border 等用途变量 | 用明暗、间距与边界建立阅读层级，不靠不断增加彩色背景 |
| 工业状态 | running、warning、fault、offline 等用途变量 | 含义稳定，配合文字或图标；操作成功不等于设备运行正常 |

沿用组件库和已有变量，按组件需要补充默认、按下、选中浅底、焦点及禁用状态的背景、文字与边框。深色主题的按下态不一定更深，应确保反馈可辨、文字清晰；触屏不能依赖 hover，禁用原因仍须可读。

半透明面板的最终背景由遮罩、透明度与后方场景共同决定，不能只比较两个 CSS 色值。结合亮色建筑、暗色设备、密集纹理和移动场景检查文字、曲线与状态；必要时提高遮罩浓度，并检查实色降级。背景模糊不应用到文字和图表本身。

配色应放进同一信息结构中比较，按本次范围覆盖交互状态与正常、预警、故障、离线等画面。色块或参考截图不能代替实际界面的可读性验证；不因主题调整改变状态含义、字号、间距和操作逻辑。

下面用同一张微型界面比较十组配色：底色是画布，卡片是面板，按钮是主操作，两条线是图表序列；示例读数仅用于观察搭配。点击可放大，完整色值见下表。

[![十组 HMI 配色的微型界面对照](hmi/palette-examples.svg)](hmi/palette-examples.svg)

<!-- hmi-palette:start -->

[配色1 · 雾蓝银白](#palette-1) · [配色2 · 海军蓝与琥珀](#palette-2) · [配色3 · 石墨冰蓝](#palette-3) · [配色4 · 紫夜玫瑰](#palette-4) · [配色5 · 松绿香槟](#palette-5) · [配色6 · 麦田暖白](#palette-6) · [配色7 · 冰灰靛青](#palette-7) · [配色8 · 瓷灰孔雀蓝](#palette-8) · [配色9 · 深灰熔橙](#palette-9) · [配色10 · 深青荧绿](#palette-10)

<a id="palette-1"></a>

#### 配色1 · 雾蓝银白

[查看来源参考](hmi/P1-mist.png) · 主题：`data-hmi-palette="p1"`（默认）

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/EFF3F7.svg) `#EFF3F7` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/285EAB.svg) `#285EAB` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/00786C.svg) `#00786C` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/1C344D.svg) `#1C344D` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/52677D.svg) `#52677D` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/1C344D.svg) `#1C344D` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/285EAB.svg) `#285EAB` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/087456.svg) `#087456` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/985400.svg) `#985400` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/BA303D.svg) `#BA303D` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/5A697B.svg) `#5A697B` | `--theme-offline` |

<a id="palette-2"></a>

#### 配色2 · 海军蓝与琥珀

[查看来源参考](hmi/P2-amber.png) · 主题：`data-hmi-palette="p2"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/F1F4F8.svg) `#F1F4F8` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/F6B344.svg) `#F6B344` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/285EAB.svg) `#285EAB` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/192A40.svg) `#192A40` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/192A40.svg) `#192A40` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/4F6178.svg) `#4F6178` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/1D2D43.svg) `#1D2D43` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/192A40.svg) `#192A40` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/087456.svg) `#087456` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/985400.svg) `#985400` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/BA303D.svg) `#BA303D` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/5A697B.svg) `#5A697B` | `--theme-offline` |

<a id="palette-3"></a>

#### 配色3 · 石墨冰蓝

[查看来源参考](hmi/P3-graphite.png) · 主题：`data-hmi-palette="p3"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/101B29.svg) `#101B29` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/1D2D40.svg) `#1D2D40` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/77C8FF.svg) `#77C8FF` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/45D9CE.svg) `#45D9CE` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/101B29.svg) `#101B29` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/F0F6FC.svg) `#F0F6FC` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/B4C6D9.svg) `#B4C6D9` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/0B1420.svg) `#0B1420` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/F0F6FC.svg) `#F0F6FC` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/77C8FF.svg) `#77C8FF` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/62DBAC.svg) `#62DBAC` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/FFD078.svg) `#FFD078` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/FF9199.svg) `#FF9199` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/B4C6D9.svg) `#B4C6D9` | `--theme-offline` |

<a id="palette-4"></a>

#### 配色4 · 紫夜玫瑰

[查看来源参考](hmi/large-screen/S14-crystal.webp) · 主题：`data-hmi-palette="p4"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/191826.svg) `#191826` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/29263A.svg) `#29263A` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/C8B6FF.svg) `#C8B6FF` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/F3B2C8.svg) `#F3B2C8` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/191826.svg) `#191826` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/F8F4FF.svg) `#F8F4FF` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/C9C3DE.svg) `#C9C3DE` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/191826.svg) `#191826` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/F8F4FF.svg) `#F8F4FF` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/C8B6FF.svg) `#C8B6FF` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/68DDB5.svg) `#68DDB5` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/FFD57E.svg) `#FFD57E` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/FF938C.svg) `#FF938C` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/C9C3DE.svg) `#C9C3DE` | `--theme-offline` |

<a id="palette-5"></a>

#### 配色5 · 松绿香槟

[查看来源参考](hmi/large-screen/S5-regional.webp) · 主题：`data-hmi-palette="p5"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/061C1B.svg) `#061C1B` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/103531.svg) `#103531` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/64E3B9.svg) `#64E3B9` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/EDCB80.svg) `#EDCB80` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/061C1B.svg) `#061C1B` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/F1FBF5.svg) `#F1FBF5` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/ACD0C7.svg) `#ACD0C7` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/061C1B.svg) `#061C1B` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/F1FBF5.svg) `#F1FBF5` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/64E3B9.svg) `#64E3B9` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/74E5A1.svg) `#74E5A1` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/FFD077.svg) `#FFD077` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/FF938E.svg) `#FF938E` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/ACD0C7.svg) `#ACD0C7` | `--theme-offline` |

<a id="palette-6"></a>

#### 配色6 · 麦田暖白

[查看来源参考](hmi/large-screen/S9-schedule.webp) · 主题：`data-hmi-palette="p6"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/F2EFE5.svg) `#F2EFE5` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/FFFDF7.svg) `#FFFDF7` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/256846.svg) `#256846` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/AC4E16.svg) `#AC4E16` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/FFFDF7.svg) `#FFFDF7` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/26392D.svg) `#26392D` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/586558.svg) `#586558` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/26392D.svg) `#26392D` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/FFFDF7.svg) `#FFFDF7` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/256846.svg) `#256846` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/207049.svg) `#207049` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/965211.svg) `#965211` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/B93737.svg) `#B93737` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/586558.svg) `#586558` | `--theme-offline` |

<a id="palette-7"></a>

#### 配色7 · 冰灰靛青

[查看来源参考](hmi/large-screen/S13-lithography.webp) · 主题：`data-hmi-palette="p7"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/ECF0FA.svg) `#ECF0FA` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/344DB0.svg) `#344DB0` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/9C5205.svg) `#9C5205` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/1A284C.svg) `#1A284C` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/4E5F7E.svg) `#4E5F7E` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/1A284C.svg) `#1A284C` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/344DB0.svg) `#344DB0` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/0B7054.svg) `#0B7054` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/915510.svg) `#915510` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/B62B47.svg) `#B62B47` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/4E5F7E.svg) `#4E5F7E` | `--theme-offline` |

<a id="palette-8"></a>

#### 配色8 · 瓷灰孔雀蓝

[查看来源参考](hmi/large-screen/S15-sorting.webp) · 主题：`data-hmi-palette="p8"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/E7F1F2.svg) `#E7F1F2` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/006864.svg) `#006864` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/354FAD.svg) `#354FAD` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/1A353F.svg) `#1A353F` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/44606A.svg) `#44606A` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/1A353F.svg) `#1A353F` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/FFFFFF.svg) `#FFFFFF` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/006864.svg) `#006864` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/146D40.svg) `#146D40` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/8C5204.svg) `#8C5204` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/B72F40.svg) `#B72F40` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/44606A.svg) `#44606A` | `--theme-offline` |

<a id="palette-9"></a>

#### 配色9 · 深灰熔橙

[查看来源参考](hmi/large-screen/S11-machine-energy.webp) · 主题：`data-hmi-palette="p9"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/13161D.svg) `#13161D` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/252C36.svg) `#252C36` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/FFAA60.svg) `#FFAA60` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/8ED6FA.svg) `#8ED6FA` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/13161D.svg) `#13161D` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/F8F6F4.svg) `#F8F6F4` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/C2C9D3.svg) `#C2C9D3` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/13161D.svg) `#13161D` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/F8F6F4.svg) `#F8F6F4` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/FFAA60.svg) `#FFAA60` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/7CE0AC.svg) `#7CE0AC` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/FFD67F.svg) `#FFD67F` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/FF939E.svg) `#FF939E` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/C2C9D3.svg) `#C2C9D3` | `--theme-offline` |

<a id="palette-10"></a>

#### 配色10 · 深青荧绿

[查看来源参考](hmi/large-screen/S12-wafer-transfer.webp) · 主题：`data-hmi-palette="p10"`

| 用途 | 色块与 HEX | CSS 变量 |
| --- | --- | --- |
| 画布底色 | ![](hmi/swatches/081D26.svg) `#081D26` | `--theme-canvas` |
| 面板底色 | ![](hmi/swatches/112F3C.svg) `#112F3C` | `--theme-panel` |
| 选中与主操作 | ![](hmi/swatches/76E8DC.svg) `#76E8DC` | `--theme-primary` |
| 图表第二序列 | ![](hmi/swatches/C5EF86.svg) `#C5EF86` | `--theme-series` |
| 主操作文字 | ![](hmi/swatches/081D26.svg) `#081D26` | `--theme-on-primary` |
| 正文与读数 | ![](hmi/swatches/EEF9FB.svg) `#EEF9FB` | `--theme-text` |
| 辅助文字 | ![](hmi/swatches/B4CED4.svg) `#B4CED4` | `--theme-text-secondary` |
| 深色导航底 | ![](hmi/swatches/081D26.svg) `#081D26` | `--theme-nav` |
| 导航文字 | ![](hmi/swatches/EEF9FB.svg) `#EEF9FB` | `--theme-on-nav` |
| 焦点轮廓 | ![](hmi/swatches/76E8DC.svg) `#76E8DC` | `--theme-focus` |
| ● 运行 | ![](hmi/swatches/7EE7A6.svg) `#7EE7A6` | `--theme-running` |
| ▲ 预警 | ![](hmi/swatches/FFD077.svg) `#FFD077` | `--theme-warning` |
| ◆ 故障 | ![](hmi/swatches/FF929E.svg) `#FF929E` | `--theme-fault` |
| — 离线 | ![](hmi/swatches/B4CED4.svg) `#B4CED4` | `--theme-offline` |


<!-- hmi-palette:end -->

`--theme-primary` 搭配 `--theme-on-primary`，`--theme-nav` 搭配 `--theme-on-nav`。状态色用于面板上的状态文字和图形，运行、预警、故障与离线要有文字或图标标识。不要用选中色代替告警。切换主题只调整颜色，保留字号和间距。

在全局入口设置主题，组件根据用途引用变量。以下是配色1的主操作样式，切换到配色2或配色3时组件样式保持不变。

```css
/* 全局入口中的配色1片段 */
:root {
  --theme-primary: #285EAB;
  --theme-on-primary: #FFFFFF;
}

/* 页面和组件 */
.primary-action {
  color: var(--theme-on-primary);
  background-color: var(--theme-primary);
}
```

### 间距

样板按 4px 的倍数组织间距。**数字与单位可以紧邻，独立操作之间一般至少留 8px。** 页面和面板优先引用用途明确的变量，便于在全局调整密度。以下留白为样板建议值，按项目视口和内容容量调整。

| 默认值 | 基础变量 | 用途变量 | 场景 |
| --- | --- | --- | --- |
| 4px | `--hmi-space-1` | 直接用基础变量 | 读数与单位、图标与文字 |
| 8px | `--hmi-space-2` | `--hmi-touch-gap` | 相邻独立按钮 |
| 12px | `--hmi-space-3` | `--hmi-panel-gap` | 相邻面板 |
| 16px | `--hmi-space-4` | `--hmi-panel-padding` | 面板内边距 |
| 24px | `--hmi-space-6` | `--hmi-page-padding` | 页面内边距 |
| 32px | `--hmi-space-8` | 直接用基础变量 | 大区块分隔 |

### 其他可复用变量

重复出现、跨页面使用或需要随主题统一调整的值，按用途提炼到全局。单个设备插画的坐标和只在一处出现的尺寸留在组件内。

| 用途 | 变量 | 样板值或使用方式 |
| --- | --- | --- |
| 字体与字重 | `--hmi-font-family`、`--hmi-weight-body`、`--hmi-weight-strong` | 系统与中文字体回退，正文 400，标题与关键值 600 |
| 行高 | `--hmi-line-height`、`--hmi-line-height-tight` | 正文 1.5，标题与关键值 1.25 |
| 触控与图标 | `--hmi-touch-compact`、`--hmi-touch-size`、`--hmi-touch-primary`、`--hmi-icon-size` | 命中区 40 / 44 / 48px，图标 20px，分别核对 |
| 圆角 | `--hmi-radius-control`、`--hmi-radius-panel` | 控件 8px，面板 12px |
| 边框 | `--hmi-border-width`、`--theme-border` | 1px，颜色从当前辅助文字色和面板色混合得到 |
| 键盘焦点 | `--hmi-focus-width`、`--hmi-focus-offset`、`--theme-focus` | 轮廓 2px，外移 2px，颜色见上表 |
| 弹层阴影 | `--hmi-shadow-overlay` | 向下 8px，模糊 24px，导航色不透明度 20% |
| 可选的局部过渡 | `--hmi-motion-duration`、`--hmi-motion-easing` | 仅在需要过渡时使用 160ms、`ease-out`，系统要求减少动态效果时为 0ms。报警和状态反馈即时显示 |

### 接入项目与组件

1. **沿用项目初始化选定的样式工具。** 核对应用入口、全局样式导入和构建配置，必要时查依赖与组件的 `lang`。多种语言并存时以实际全局主题入口为准。已有 `main.scss`、`theme.less` 等就地补齐变量，保留路径和命名。局部任务只改受影响的样式和必要变量。
2. **缺少全局入口时才创建。** 按项目约定使用 `src/styles/index.scss`、`src/styles/index.less`、`src/styles/index.css` 或其他实际路径。没有选定工具时默认原生 CSS。不要为了套用样板更换工具、安装额外预处理器或再建一套入口。
3. **全局变量只输出一次。** 在应用入口或框架全局配置加载对应样式文件，例如 SCSS 工程可在 `src/main.ts` 写 `import './styles/index.scss'`。在 `:root` 或已有主题根上输出 CSS 自定义属性。不要把全局声明放进 `scoped`、局部 CSS Module 或逐组件注入的预处理器配置。
4. 页面、组件及弹层继承或使用 `var(...)`。避免重复硬编码字号、主题色、通用间距和回退值。检查 `font` 简写、行内样式、媒体查询和组件库默认值。统一在主题配置或组件封装层适配，避免逐页覆盖或全局强制 `!important`。

已有预处理器变量时，在主题根直接映射。例如 SCSS 可写 `--hmi-font-body: #{$project-body};`，Less 可写 `--hmi-font-body: @project-body;`。两者的页面都用 `font-size: var(--hmi-font-body)`。

以下读数区同时使用字号、颜色和间距。也可以直接复用样板的 `.hmi-panel`、`.hmi-value`、`.hmi-aux` 等类。

```css
.reading {
  display: flex;
  align-items: baseline;
  gap: var(--hmi-space-1);
  padding: var(--hmi-panel-padding);
  border-radius: var(--hmi-radius-panel);
  color: var(--theme-text);
  background-color: var(--theme-panel);
  font-size: var(--hmi-font-value);
  font-variant-numeric: tabular-nums;
}
.unit {
  font-size: var(--hmi-font-aux);
  color: var(--theme-text-secondary);
}
```

组件库或图表 API 只接受数字时，从当前主题根的计算样式读取对应变量并转换成所需单位，主题切换时同步更新。弹窗、下拉层、屏幕键盘挂载到 Portal、Teleport 或 ShadowRoot 时核实实际继承路径。样板末尾有可选 Vue 通用组件的适配，迁移时核对输入框、分段选项、长按按钮及键盘确认键。把入口、项目选值和必要例外记入工程说明，后续页面沿用。

## 尺寸、排版与容量

| 项目 | 基线 | 核对方式 |
| --- | --- | --- |
| 文字 | 按[字号层级](#字号)区分正文、操作、辅助、标题与关键值 | 逐层核对有效字号，关键读数不能挤占操作空间 |
| 命中区 | `--hmi-touch-size` 默认 44px，紧凑操作 `--hmi-touch-compact` 40px，主要操作 `--hmi-touch-primary` 48px | 测实际点击元素的宽高，不只看图标大小 |
| 独立操作间隔 | `--hmi-touch-gap` 一般至少 8px | 分段组可为连续互斥目标，但每项仍需足够命中区，不得挤成微小选项 |
| 目标画布 | 默认检查1920×1080和1280×720，最终按现场分辨率与缩放 | 固定画布按项目约定缩放，缩放后的字号／热区仍须满足实际操作要求 |

**有效字号 = 文字元素的计算字号 × 实际画布缩放系数**。在目标视口读取 `getComputedStyle(element).fontSize`，计入元素和祖先的实际缩放。等比固定画布可用渲染宽度除以设计宽度，响应式重排且无缩放时系数为 1。不要直接拿屏幕宽度比或设备像素比代替。1920×1080 画布等比缩至 1280×720 时，16px 正文实际仅约 10.7px，不能按 16px 通过。优先重排或分页，必须缩放时在全局适配目标尺寸并复测，不能只放大文字而截断内容。真实 IPC 另验系统 DPI 与浏览器缩放。

在浏览器测试中可用下例核对单一等比缩放容器。传入实际承载文字的元素和它所在的固定画布。无缩放或位于画布外的弹层省略第二个参数。嵌套缩放、SVG 和 Canvas 文字按各自实际变换另测。

```js
function measureHmiText(element, canvas) {
  const cssPx = parseFloat(getComputedStyle(element).fontSize)
  const scale = canvas ? canvas.getBoundingClientRect().width / canvas.offsetWidth : 1
  return { cssPx, scale, effectivePx: cssPx * scale }
}
```

先测可用高度：视口−状态栏−导航−外边距−固定操作区；表格每页容量=floor((可用区域−表头−工具栏−分页器)/行高)。示例可用区域440、表头56、工具栏56、分页器56、行高56，则最多4行。数字只解释计算方式，不作为所有页面固定行数。

不整页滚动为优先目标。优先分页、筛选、分组、子页、折叠次要说明；长日志/历史可使用明确边界的局部滚动。不得overflow:hidden裁掉必要内容，不靠缩小字号或按钮补救。flex/grid子项正确设置min-height:0/min-width:0，避免内容撑破容器。键盘弹出时重新计算可用区域。

## 固定画布与实际操作视口

保留工程已采用的布局方式。使用固定画布的示例工程可采用 1920×1080 CSS px，按 `min(可用宽度/1920, 可用高度/1080)` 等比缩放居中，面板内部处理长内容；其他工程不因此强制迁移。头尾栏和业务分区由实际常驻内容与项目规范决定。

区分用于操作的视口与仅预览的视口。用按钮的 `getBoundingClientRect()` 检查缩放后实际热区；48×48 设计热区在 1280×720 中只有 32×32，不能仍报告为 48×48。操作视口需按所需实际尺寸放大设计热区并复核容量，间距同样计算；浏览器 CSS px 不能代替真实面板、手套和观看距离验证。

点击相邻按钮靠近间隙的两侧与间隙，核对命中对象、空隙不误触及标签／弹层定位。保留客户已有较大控件和已认可视觉约定，记录全局规范与页面例外，不因一次局部调整重做全局设计。

## 页面类型与工艺总览

新建页面时按操作任务选择：工艺总览、设备／单元详情、手动调试与维护、参数设置、报警管理、实时趋势与历史、配方／作业／批次、生产与质量看板。它们是可复用的页面能力，不是每个项目的固定页面数量；局部修改沿用已有结构，不自动扩展为整套 HMI。

- **总览主体**：为工艺流程可视化预留大面积主区域，主工作区约 60%—70% 可作布局参考；主工作区指扣除全局导航、状态栏后承载当前业务的区域。辅助参数、关键指标、小趋势与操作沿场景周边组织，保证用户首先看清设备关联、物料／介质路径、运行状态与异常位置。比例按真实流程复杂度、用户要求、既有工程和屏幕条件调整。
- **图形表现**按任务选择[工艺画法](hmi/README.md#工艺画法)。路径、测点和剖面优先用 2D，工位的前后关系用 2.5D 插画，液面和光束等局部变化可用 3D 近景。主图可叠加二维测点、读数与告警。按目标工程选择 SVG、Canvas 或适用的 3D 实现，不为视觉风格默认安装图形引擎。
- **信息叠加与交互**：关键测点、状态、单位和操作使用清晰、稳定的二维叠加层，支持定位设备、查看详情或关联报警；状态、未知值、断线和反馈的含义沿用真实接口。视觉深度与动效服务于理解流程，按实际渲染核对文字大小、遮挡、触控和性能。
- **场景边界**：工艺总览以大场景为主；报警、参数、趋势等页面依据各自任务组织表格、表单或曲线，不强制沿用总览的图形比例。截图、示例数据和设备插画不能替代真实工艺与变量依据。

## 导航与视觉

- **默认主题**：新建且无明确主题要求时使用浅色中性背景、清晰文字和足够对比度。用户指定的主题、参考和既有工程设计体系优先；用户要求或明确场景依据成立时才采用暗色。工业、科技感、大屏等描述不自动触发暗色，也不要求用户先选择主题才能开始工作。
- **报警入口与确认**：全局保留必要的报警入口和状态，确认操作放在报警列表或具体报警上下文中，区分确认、解除与复位。底部按实际信息架构使用事件摘要、导航或轻量状态，不默认给所有页面添加常驻报警确认区。

- 持久可见当前页、设备/工艺上下文、连接状态和主要操作。菜单触摸可达，返回路径明确；手势必须有可见替代入口，不能抢夺滑块/键盘/表格拖动。
- 样式服从宿主设计系统。参考画面的顶部栏、Dock、玻璃和曲线不作为所有工程的固定布局。少用多层套卡片，页面留白与信息密度由任务决定。
- 报警/告警/正常/离线用文字或图标配合颜色，禁止单靠红绿。确保深浅主题下文字、焦点、禁用原因可辨；无hover也能完成全部任务。重要反馈靠近动作且持续到能被理解。
- 中文操作文案、明确动词、稳定单位与小数位。未知值显示未收到/不可用，合法0显示0。不能把旧值当实时正常；质量/采样时间仅在公开API提供时显示，不能编造。

### 从报警定位设备

已有报警汇总的运行页提供单次点按入口。页面提供设备定位时，从报警或总览异常携带稳定的设备 ID 和字段标识，打开对应设备并展开异常字段。多台设备关联同一报警时列出候选设备，由操作员选定；来源未知时展示已确认的范围。定位操作只读取或切换视图，设备控制由独立操作入口处理。

## 触摸控件与输入法

- 显示持久字段标签，范围、单位、步长来自已核实设备资料；placeholder不能代替标签。数字小数、负号、空值、粘贴、超限都要定义。
- 编辑使用本地草稿。输入/滑块preview不发设备值；确认后再校验并调用工程已有连接模块的公开写函数；取消、ESC、外部值变化、禁用、离页按实际交互约定丢弃或提示，不偷偷提交。
- 键盘打开后原字段与确认/取消可见，不遮住关键反馈；点击输入框不同时唤起系统键盘和虚拟键盘。中文候选按钮足够大，字典加载失败明确降级英文，离线行为可测试；禁止全局劫持所有输入。
- 连续按压控件必须在pointerup、pointercancel、移出、失焦、卸载时停止本地重复；绝不能把前端停止事件当成设备急停或硬件安全互锁。实际运动控制沿用已确认命令契约。
- 滑动/长按不可是唯一关键操作方式。对需要确认的动作提供清楚对象、目标值和结果；普通导航不泛滥确认。发送返回不等于设备已执行，不自动重发结果未知命令。

## Vue 3 / React 工程落地

按本次影响读取宿主路由、主题；涉及绑定／通信时才读取实际公开连接 API 用法、对象示例和真实字典；不下钻传输协议。模板HTML仅作画面参考，最终实现 Vue 3 SFC 或 React 组件、路由菜单和必要本地化。优先使用宿主已有依赖；组件参考按文末的可选读取规则处理。ShadowRoot、弹层Portal和虚拟键盘应继承同一主题与字号，测试真实渲染而非只测mock。

## 验收清单与证据

1. 两个目标视口中菜单、主要操作与必要状态可见；整页无溢出，长内容有明确分页/局部滚动理由；打开输入法再检查。
2. 核对全局样式实际加载、页面与组件复用字号、颜色和间距变量。收集本次范围内所有可见文本的有效字号、可交互命中框与间距，按层级逐项修正偏差。记录视口、缩放、各层实测值及例外，缺少运行环境时标注未实测。禁用控件和隐藏元素另行解释，不能掩盖可用操作。
3. 用手指完成导航、选择、输入、取消、确认与弹层关闭。验证外部值变化、中文失败降级、重复按压停止、焦点恢复及所有宿主主题。按 [UX 设计原则](#ux-设计原则)检查新增交互，去掉多余步骤和重复提示，关闭动效后仍能辨认关键状态与操作结果。
4. mock 工程公开连接接口检查未收到、0、断开保留值、恢复、只读/越界拒绝、重复点击与结果未知；不得连接真实设备做自动试写。
5. 在实际应用的目标视口与缩放下检查本次受影响画面，使用正常值、长设备名、量程边界与缺失/离线数据，核对层级、截断、单位和状态区分。涉及异步交互或动效时，补查连续点击、处理中切换设备/页面、取消及迟到响应，不重复提交命令、不将结果归到错误对象。截图标明场景与环境；无法运行则明确未实测，不用参考图代替证据。
6. 类型/构建/相关自动化测试通过，记录命令、环境、截图、缺口与现场待验证项。静态HTML预览和mock不等于真实设备验收。

## 工业对象与命令

### 对象来源与一致性

OD 与 available_objects 是目标工程数据契约。只读分析与纯 HMI 消费保持只读；已授权业务开发需要改变公开对象时，按 [数据契约](workflow.md#od-与-available_objects-数据契约) 使用真实工具生成并同步实际消费者，检查构建／复制副作用，不直接编写生产映射。

普通 HMI 任务不创建或修改设备点表与生成物；任务所需的对象生成同步转跨项目流程处理。hmi（人机界面）和 realtime（实时应用，亦称 rt）是两类项目，不是固定目录名。每个 workspace 的工程名和路径可以不同，两类项目间的通信已由现有工程基础实现，本插件复用其链路与接口，不默认新增协议、重建通信或要求迁移目录。

对象信息入口通常为 `<HMI项目根目录>/assets/available_objects.js`，优先只读检查这个位置；若工程采用 `src/assets`、JSON 或其他布局，沿 import 与构建配置确认真正消费的文件。HMI 项目根目录先从 workspace 识别，不固定其项目名；不预设对象结构一定是一张扁平点表。

## OD 导出文件结构示例

下面是用户提供的 OD 插件导出格式示例，仅用于解释结构，不是当前业务工程的生产对象清单，也不能用来补齐缺失的变量文件。文件可位于 `<HMI项目根目录>/assets/available_objects.js`；现有工程采用 `src/assets/available_objects.js` 时，沿实际 import 确认该位置，不要求迁移。

```js
export default {
    "rt_error.error_nr": {
        "oid": 1000,
        "sid": 1,
        "type": "INT32",
        "is_read_only": false,
        "is_persistent": false
    },
    "rt_error.error_flag": {
        "oid": 1000,
        "sid": 628,
        "type": "BOOL",
        "is_read_only": false,
        "is_persistent": false
    }
};
```

| 字段 | 读取约定 |
| --- | --- |
| 对象键，如 rt_error.error_nr | HMI 绑定使用的完整变量 key，必须在目标工程的导出文件中真实存在 |
| oid、sid | OD 导出的对象映射标识，按现有通信 API 使用，不重编号或从变量名推算 |
| type | 导出的数据类型，如 INT32、BOOL，转换与绑定遵循工程公开接口 |
| is_read_only | 导出的只读属性；false 不等于获得设备写入授权，仍需核对业务条件和权限 |
| is_persistent | OD 导出的持久化标记，具体行为以工程 OD／RT 定义为准，不由 HMI 推测 |

这是 ES module 的对象定义导出，不是包含实时值的 JSON 点表。实时值由现有连接／绑定 API 提供。示例没有单位、范围、枚举、质量、时间和命令完成语义，不能自动补出这些内容；需要时从真实工程资料及工艺要求核对。仅为阅读该数据不执行未知 JS 模块。

## HMI 变量访问文件与缺失处理

`<HMI项目根目录>/assets/available_objects.js` 是 HMI 变量访问的对象定义入口，用于确认可访问变量的真实 key、类型、读写及文件实际提供的元数据；实时值的读取和命令写入仍通过工程现有公开绑定 API。它不是由 AI 按页面需求编写的配置文件。

该文件来自对应 RT 的真实 OD 工具导出，放置与转换按工程已有流程和实际引用确定。现有 `src/assets`、JSON 等布局保持原约定，不因示例路径移动文件。

- **绑定前**：检查实际消费文件是否可解析、需求变量是否存在，核实 key、含义、类型及公开 API。名称相近不能代替已确认的映射。
- **文件／变量缺失**：列出具体缺项，追溯对应 RT、OD 配置和导出工具。任务范围内所必需的源定义及生成同步转 industrial-cross-app，按 [OD 流程](project-tasks.md#od-生成与同步) 执行；用户限定只读、仅界面或模拟时保持该范围。
- **自动与人工衔接**：优先调用已核实的工具；AI 无可用调用方式时，请客户完成具体导出步骤并说明目标格式／位置，之后检查真实产物再继续。不能臆造按钮、命令、空字典或示例字段。
- **消费端适配**：保留 HMI 的模块导出、内部对象合并和既有绑定，按真实关系同步网关等实际消费者；不将任意 generated 副本认定为权威，不用 JSON 原样替换 JS。
- **继续与复核**：只阻塞缺项对应的功能，继续独立工作。用户要求演示时可用明确标注的模拟数据，不能替代生产契约。分别记录文件同步、构建／刷新／重载和业务验证状态。

## 只读核对流程

1. 在目标工程查找上述文件，记录路径、版本/提交和读取时间。两种格式同时存在时，查明构建和运行时代码实际消费哪一份，不能自行设定优先级。
2. 在目标 workspace 根据工作区配置、依赖关系、构建/生成脚本、HMI 中 available_objects 的导入与复制来源，以及现有通信客户端识别两类项目。不能只按 hmi、rt、realtime 目录名匹配。仅在需要核对导出一致性时，沿实际引用或导出记录查找对应 RT／OD 来源；`generated` 只是可能位置，不要求每个工程都存在该目录或副本；有多个实时应用时确定对应关系，不任取首个候选。仍无法确定时才询问项目映射。不要越出用户提供的 workspace 进行全盘搜索。
3. 记录实际的人机界面项目根目录、实时应用项目根目录、对象文件路径、生成/同步方式和通信入口；这些是每个工程的实际映射，不写死到插件的通用规则。
4. 先查生成器及消费代码了解导出形式。JSON 只读解析；JS 优先静态检查对象数据或使用项目已有可信导出流程，不为比较而直接执行未知脚本，不使用正则或 eval 当作通用 JS 解析器。
5. 对同格式文件可先做字节比较；跨 JS/JSON 的文本不同不能直接判定数据不一致。根据实际 schema 比较对象标识集合、层级、属性及其类型、读写能力、地址/映射、单位和缩放等实际存在的字段。只有 schema 证明顺序无语义时才忽略顺序；生成时间等元数据应单独列示，不静默忽略未知字段。
6. 输出一致、不一致或未验证，以及字段级差异与可能影响。文件缺失、结构未知或 rt 不可访问时标记未验证；不擅自重新生成、覆盖文件或选择一份为正确来源。

必要的核对记录可放在项目既有记录或任务交付中，小任务无需新建文档；内容包括：源路径、rt 生成物路径、版本、比较方式/范围、结果、差异和阻塞项。包含不一致对象的绑定与控制功能待来源明确后再继续，其余独立工作可推进。

## 何时执行

本插件仓库不包含目标设备工程，不应在这里搜索或要求提供一套固定命名的 hmi/rt 工程。使用技能处理实际项目时，才在用户给定的 workspace 中识别项目并进行核对。尚未进入目标工程时，状态为未执行，而不是工程缺失或不一致。

插件中没有可替代真实工程的生产对象清单，示例不能用于证明与实时应用生成物一致。

### 命令与反馈

命令矩阵用于让工艺与方案工程师、前端、后端和测试对一次操作的含义达成一致：谁可以做、何时允许做、向哪里发、收到什么才算成功、失败后如何处理。它是项目契约，不是设备点表，不会直接触发控制。

按协议区分本地校验、排队/发送、设备应答、运行反馈、拒绝、超时与结果未知。具体状态不必使用固定枚举，但客户端和服务端语义须一致。

设备已接收不必然代表已执行，执行成功也不必然代表运行工况已达到。成功依据由设备资料和需求确定。没有确认依据时记录未知，不把 UI 点击或 HTTP 成功当设备成功。

超时后命令可能已执行；明确查询/对账与人工恢复路径。仅当设备语义证明重试安全时才自动重试。按矩阵限制重复点击、权限与前置条件，HMI 前置判断不替代控制器侧联锁。

引用 available_objects 中的真实标识；无法确认的请求点、反馈点、参数、阈值和超时填写待确认，不添加到对象文件。模板见 [命令矩阵](delivery.md)。

### 交互审查

概览支持快速识别设备、工况与异常；详情提供原因与操作上下文。沿用现场既有颜色语义，避免把同一颜色用于冲突含义。

区分运行状态、报警状态、通信质量和操作权限。报警确认不等于报警恢复，命令提交不等于设备执行。

写操作展示目标设备、操作含义与必要参数。具有实际风险的操作按需求提供确认和权限校验；不要对所有普通操作统一增加弹窗。

HMI 不承担急停与安全联锁；画面显示的允许条件不能替代控制器侧联锁。布局按实际分辨率、手套与观察距离验证。

## 按项目业务资料实现页面

由 industrial-requirements 按 [业务参考方法](customer-knowledge.md) 整理含义与来源，前端从客户独立资料区读取适用 reference 和项目指南进行实现；技术参考不维护客户实例参数，也不替代业务资料。

- 将对象／字段映射到生效点表或接口，核对设备、含义、类型、单位与质量。列表、历史序列和单点值按实际响应建模；不要求客户逐项选点才生成页面。
- 同一对象跨页使用稳定 ID 和统一来源。配置草稿、预览与运行生效分别表达；切换来源后检查旧响应／订阅，其他设备保持原状态。
- 模拟与真实适配提供相同业务结构，由同一模拟模型维护实际值、质量和结果；不能用用户输入值回填实际值来证明操作成功。
- 编辑草稿不被连续采样覆盖，表单确认与键盘确认按项目含义区分。中文组合输入／候选回车不得误提交，空值不能转成零，超范围不能静默夹紧。
- 趋势按真实采样时间与质量展示，失效区间标缺数而不补零或连线；时间／质量未公开时不编造。跨页面的状态、报警与读数采用一致来源。

### 统一身份与权限

复用工程现有登录、会话和用户服务，不另建生产账号表或内置管理员。账号与角色分开，角色到页面／操作的含义由客户业务资料定义；不把某客户角色名称推广到全部工程。

受理请求的服务核验身份与权限，按钮隐藏不能替代服务端授权。任务涉及角色变更时沿用户库约束、服务返回、业务授权与页面核对，保留已有账号数据，不重新初始化数据库。纯业务 Mock 不表示可以绕过已有登录。

退出、失效、锁定或切换账号时按项目约定处理旧令牌、缓存、私人草稿与延迟响应；旧账号状态不能串给新账号。恢复认证后不自动重放设备写入，页面取消等待不代表设备动作取消。

### Vue 实现细节

Vue 工程按实际依赖与锁文件核实 API，沿用现有 Composition／Options API 和 JS／TS 约定，不为小任务迁移。派生状态保持无副作用，异步 watch 使用取消或请求代次，订阅与作用域成对清理，KeepAlive 页面核对停用／恢复。列表用稳定业务 ID，v-model 绑定草稿，复用 props／emits／插槽和已有类型检查。

React 继续使用本工程现有 hooks 与状态机制，不照搬 Vue API。实时 3D、运动与拾取任务另读 [HMI 3D 方法](hmi-3d.md)，普通 2D 页面不加载。

## 可选 HMI 组件读取时机

使用 HmiInput 屏幕输入法时并排迁移 `hmi-input/` 和完整的 `hmi-keyboard/`，保留内置拼音模块、`dicts/` 里的字典、词组和来源说明。复用项目兼容的 Vue、antdv-next 与 @floating-ui/dom，无需第三方键盘包及旧补丁。按目标部署路径核对词库加载、中文选词和取消草稿。

需要选择或复用输入与软键盘、互斥选项或持续按压等业务组件封装时，按需读取 `references/hmi-common-components/README.md` 及对应组件子目录的 README.md，然后只检查本次相关源码、主题、样式及依赖。目标为 React、其他框架或其他 UI 库时，先读取该索引的迁移规则，按实际组件 API、状态／生命周期、主题及依赖兼容性迁移，保留必要业务语义并验证目标实现，不为示例更换技术栈。每项的封装来源和安装依赖以该组件 README 为准；优先复用目标工程现有控件，不整包复制。组件测试可保留在本地开发环境，提交与发布参考不附测试或 Demo 工程；业务验证仍按目标工程要求执行。目录未随默认包提供时，不假定已安装或阻塞采用目标工程现有控件；可通过包含组件源码的完整包或助手仓库获取。组件只提供本地界面行为，不替代真实工艺、OD 数据、设备权限和 RT 联锁。
