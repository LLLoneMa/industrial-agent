# Industrial Agent

面向自动化工程师的 AI 开发助手，根据真实工艺完成 HMI、RT 应用开发，以及相关服务集成与综合测试。支持在 WorkBuddy、GitHub Copilot、Codex 和 Claude Code 中使用。

- **HMI**：基于实际工艺深度设计画面、业务组件、操作交互与变量绑定。Vue 3 默认使用 antdv-next，React 默认使用 Ant Design（antd）；用户指定其他组件库时遵循其选择，已有工程优先沿用现有方案。
- **RT**：根据真实工艺使用 C／ST 开发控制逻辑、状态机、时序、联锁和故障恢复，沿用工程实际工具链。
- **配套服务**：优先复用网关、报警、用户和配方的现有接口；业务任务确需跨项目修改时，核对影响后完成必要调整。
- **测试**：覆盖方案符合性、HMI 界面与交互、功能与工程检查、RT 控制逻辑，以及相关模块联合验证。

- **工程理解**：首次完整梳理所有实际项目，整理工程总览和各项目说明；后续开发自动更新受影响内容。
- **客户资料**：下一次任务检查相关新增资料，将提取的业务规则保存在该客户独立资料区的 references/，按需交给开发 Skills 使用。
- **工程操作**：发现实际 OD／构建入口，RT 修改后编译，按消费者同步映射，按任务选择隔离仿真；无法自动调用时由客户协助该步骤。

本版先贯通开发与隔离仿真，真实设备部署、设备重启和现场验证不进入自动流程。已有工业能力保留并按需调用。

## 安装：IDE 中的 GitHub Copilot

在支持 Agent Plugins 的 VS Code／code-server 中，打开 **Agent Customizations → Plugins → Workspace → `+`**，输入：

```text
https://github.com/LLLoneMa/industrial-agent
```

按提示确认安装，检查 **industrial-agent** 已启用（一个主入口、四个内部角色及 15 个 Skill），新建会话后，在 Agent 选择器中选择 **industrial-agent（主入口）**，直接描述任务；四个内部角色无需手动选择。也可选择 **User → `+`** 安装供个人使用；多根 workspace 无需逐项目安装。

找不到入口时，在命令面板搜索 `Chat: Open Customizations`，并检查 IDE／Copilot 是否支持插件。

## 卸载或停用

在 **Agent Customizations → Plugins** 中打开 **industrial-agent**，选择 **Uninstall**；临时停用则关闭插件开关。操作后新建会话。

卸载保留业务代码、`docs/` 及用户资料，无需手动删除 `.github` 等目录。

## 其他客户端

在对应客户端的 Agent 聊天中复制发送：

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明安装 industrial-agent。
```

也可通过对应客户端的插件入口安装：

| 客户端 | 安装方式 |
| --- | --- |
| Codex／ChatGPT | 在支持本地／仓库插件来源的客户端中，从 Plugins 添加对应来源并确认安装；Codex 工程同时核对项目角色是否可用。 |
| WorkBuddy | 通过原生插件页面添加对应插件包／本地市场并安装。 |
| Claude Code | 通过原生插件管理器添加本地市场并安装 Claude Code 对应包。 |

请按当前客户端提示完成安装确认，并核对插件已启用且可调用；卸载使用原插件管理器。详细步骤与排错见 [安装与验收](docs/setup.md)。

## 首次接入基础 Demo

客户首次使用时安装一套助手，然后在 IDE 内置 AI 中说明实际业务工程：

```text
请调用 industrial-agent，为当前业务工程完成首次接入。
先了解每个实际项目，再梳理它们的接口、数据流和影响关系。
在本客户独立资料区 docs/ 整理工程总览与各项目说明，链接现有资料，完成后运行工程预检。
核实 OD、编译和仿真工具的实际入口，本次只接入方法，不运行设备。
```

安装步骤与源码梳理由 Agent 继续衔接；需要宿主确认或无法自动调用的步骤，会给出具体操作，完成后检查并继续。仅安装成功不表示已经理解工程或验证 Demo 运行。已有接入记录后直接提开发任务，相关说明自动维护。

**更新由客户主动发起。** 提供指定新版来源并要求升级；保留工程资料和本地修改，有修改的 Skill 比较差异后处理，不静默覆盖。详见 [工程接入规则](references/engineering-onboarding.md)。

## 准备项目资料

**把原始资料放在 Demo 的 `documentation/`。** 安装时会复用或创建这个目录。Agent 将工程说明写到独立资料区的 `docs/`，业务参考写到其 `references/`。资料区默认与 Demo 同级，名为 `<Demo目录名>-agent-data/`。安装插件后，你可以随时补充图纸、点位 Excel、工艺说明、操作手册、HMI 截图和界面风格参考，无需重新安装或打包进插件。已有资料在其他位置时，直接在聊天中指定路径即可。

### 单根 workspace

打开业务根目录时，共用资料可放在根目录的 `docs/`，专属资料可放在各工程自己的 `docs/`：

```text
engineering/                    ← 当前打开的业务根
├── docs/                       ← 共用工艺与参考资料
│   ├── 工艺说明.docx
│   ├── IO点位.xlsx
│   ├── 电气图纸.pdf
│   └── 界面参考/
│       ├── 首页.png
│       └── 报警页.png
├── hmi/
│   └── docs/                   ← HMI 专属资料，可选
└── realtime/
    └── docs/                   ← RT 专属资料，可选
```

这些子目录只是示例，无需按固定结构整理。你可以说：“读取 docs 中的工艺说明和界面参考，为 hmi 开发操作画面，对应控制工程是 realtime。”

### 多根 workspace

HMI、RT 和共用资料可以来自不同磁盘路径，只要它们已加入当前 workspace，并且宿主允许访问：

```text
engineering（Workspace）
├── hmi-project/                ← /projects/hmi-project
│   └── docs/
│       └── 界面参考.png
├── rt-project/                 ← /control/rt-project
│   └── docs/
│       └── 控制流程.md
└── project-materials/          ← /shared/project-materials
    └── docs/
        ├── 工艺说明.pdf
        └── 点位表.xlsx
```

你可以说：“为 hmi-project 开发操作画面，对应 RT 是 rt-project，共用资料在 project-materials/docs。”多根 workspace 没有天然的共同资料根；请说明共用资料的位置。无需为了放资料而把业务父目录加入 workspace。

助手在下一次任务开始时检查相关资料变化，按需递归查找实际资料目录；没有后台上传监听。核实资料所属工程；多套 HMI／RT 目标不明确时会先询问。各种类型的文件均可作为参考，遇到无法解析的格式时会说明缺失工具或建议的导出格式。读取范围受宿主权限限制，VS Code／code-server 远程窗口中的路径指远程服务器或容器内路径。

工程总览链接到该客户资料区中的项目说明和业务参考。工艺职责维护设备与参数含义，前端按任务读取对应参考。插件升级和卸载保留客户原件与独立资料区。

## 开始使用

**统一主入口：`industrial-agent`。** 在 Copilot 中选择该 Agent 后直接描述任务；其他宿主可在提示词前加“请调用 industrial-agent”。无需先说“初始化”，也无需分别启动内部角色。以下项目名、路径和工艺均为示例，请替换成实际内容。

### 触屏 HMI

```text
请根据 docs 中的污水处理工艺说明，为 hmi 绘制并实现一套 1280×800 的触屏 HMI 界面。
参考 docs/界面参考 中的图片，包含工艺总览、设备操作和运行参数页面。
先核实实际工艺与现有工程，沿用现有技术栈，完成界面开发及验证。
```

### 大屏看板

```text
请在 hmi 中完成污水处理系统的 1920×1080 大屏看板。
根据 docs 中的工艺资料和实际可用数据，展示工艺流程、设备运行状态、关键指标及报警概况。
以远距离查看为主，突出异常；缺少的数据请列出，不编造生产数值。
```

### 报警界面

```text
我想要一个适合触屏操作的报警界面，请在 hmi 中实现。
根据 workspace 中 alarm-server、alarm-database 的 README 和现有接口接入，沿用已有服务。
先核实当前报警、历史查询和确认操作的支持情况，再完成页面、状态反馈与相关验证。
```

### 改进已有界面

```text
请优化 hmi 现有的设备操作页，参考 docs/界面参考 中的截图。
保留已有业务逻辑，改进触屏按钮尺寸、信息层级和设备状态显示。
先查看当前实现，再完成修改和验证。
```

### RT 控制逻辑

```text
请根据 realtime/docs 中的控制流程和 I/O 定义，在 realtime 中实现自动运行顺序、
超时报警与故障恢复。沿用工程现有的 C／ST 工具链，核实联锁条件，完成自测和控制代码审查。
```

### HMI／RT 联合验证

```text
请验证 hmi-project 与 rt-project 的命令反馈、断线恢复和报警链路。
共用工艺资料在 project-materials/docs。先核实两个工程的关联，
完成当前环境可执行的测试，提供实际证据并列出需要真实设备验证的项目。
```

### 先做设计方案

```text
请读取 docs 中的工艺说明，为 hmi 设计信息架构、主要画面和操作流程。
本次只输出方案，不修改业务代码；列出需要我补充的工艺信息和资料。
```

助手按任务影响选择流程：局部文案、样式和布局直接修改并做相关检查；新增功能读取必要工艺与接口；整套应用再展开完整规划与综合验证。涉及命令、权限、联锁或共享契约时仍核对相关控制语义。无需手动选择模式。

助手会按任务需要读取 workspace 中相关的 HMI、RT 和服务工程，修改前说明范围。缺少技能时会显示安装进度，完成后继续任务；缺少工艺、变量或环境时会说明受阻部分。跨工程读取遵守权限与工程规则，修改按本次授权执行；演示和软件测试不替代真实设备验收。

## 一个主入口，四个内部角色

| 入口／角色 | 职责 |
| --- | --- |
| **[industrial-agent（主入口）](agents/industrial-agent.md)** | 接收用户目标，识别工程与任务范围，直接处理小修改；复杂任务按需协调内部角色，核对产物与验证证据，统一交付结果和未验证项 |
| [工艺与方案工程师](agents/process-requirements-lead.md) | 梳理真实工艺、IT／OT 需求、功能方案、操作流程和验收条件 |
| [IT 工程师](agents/it-engineer.md) | 负责非实时应用，核心是 HMI 深度设计与实现，按配套项目 README 接入已有服务 |
| [OT 工程师](agents/ot-engineer.md) | 根据真实工艺深度开发 C／ST RT 应用，完成控制逻辑、联锁和恢复 |
| [测试工程师](agents/test-engineer.md) | 负责各类交付验收，覆盖 HMI 独立界面／交互／功能、RT、服务接入及联合回归，核对实际证据 |

你只需使用 **industrial-agent** 描述目标。主入口直接处理小修改，复杂任务再按需使用内部角色，不要求你分别选择或启动。技能仅在对应职责与本次任务都需要时读取，不按角色表整组加载。Copilot 的 Agent 选择器只展示主入口；插件管理页仍可能显示 5 个定义，这不表示同时运行 5 个 Agent。

HMI 能力覆盖工艺总览、设备详情、调试维护、参数、报警、趋势、配方作业和生产／质量看板，按项目需要选用。新界面无主题约定时默认浅色；工艺总览以大面积工艺流程为主体，可采用 2D、2.5D 或 3D 可视化，用户要求与既有工程设计体系优先。

## 设计技能

插件内置 frontend-design、ui-ux-pro-max 和 emil-design-eng，按页面设计、UI／UX 方案和交互细节需要选用，不会每次全部读取。你已在宿主安装适用的同名技能时，助手优先复用；你明确指定的来源优先。插件保留备用副本，不覆盖或升级你的技能，卸载也不会移除用户自行安装的副本。

## HMI 图片参考

可以直接说“用布局1和配色1做首页”“参考案例1做柔印机总览”或“参考大屏1做园区监测”。布局和配色可以自由组合。点击图片查看原图，或打开[布局与配色总览](references/hmi/overview.png)快速比较。已有项目的视觉规范和用户指定参考优先。

### 全局样式：字号、颜色、间距

HMI 沿用项目初始化选定的样式语言，在同一个全局入口（如 `index.scss`、`index.less` 或 `index.css`）统一管理字号、颜色和间距。页面和组件共用[样式变量](references/hmi/index.css)，触控尺寸、图标、圆角、边框、焦点和动效也能集中调整。默认正文 16px、输入与主要操作 18px、辅助文字 14px、标题 24px、关键读数 28px。

<!-- hmi-palette:start -->

**配色1 · 雾蓝银白（默认）**　画布 ![](references/hmi/swatches/EFF3F7.svg) `#EFF3F7`　面板 ![](references/hmi/swatches/FFFFFF.svg) `#FFFFFF`　主操作 ![](references/hmi/swatches/285EAB.svg) `#285EAB`

<!-- hmi-palette:end -->

面板默认留 16px 内边距，相邻面板间隔 12px，独立按钮间隔至少 8px。[全局样式说明](references/hmi.md#全局样式字号颜色间距)列出三套主题的色块、HEX 值和 CSS 变量。[离线预览](references/hmi/preview.html)可切换主题、比较字号与间距并复制色值。

### 通用布局参考

四种首页都把约三分之二的主工作区留给工艺流程。根据操作员最常做的事选布局，再用项目里的设备、路径和测点替换图中的通用节点。

| 布局1 · 横向通栏 | 布局2 · 中心辐射 |
| --- | --- |
| [![布局1 横向流程上方对齐测点，下方显示趋势、统计和事件](references/hmi/L1-inline.png)](references/hmi/L1-inline.png) | [![布局2 核心单元居中，周围连接多条支路](references/hmi/L2-radial.png)](references/hmi/L2-radial.png) |
| **顺着流程看进度。** 工序从输入端依次排到输出端，适合装配、输送和连续加工。 | **围绕核心看支路。** 中央显示核心单元，周边关联各支路，适合公用工程、分配系统和多工位设备。 |
| **布局3 · 右侧详情** | **布局4 · 并行对照** |
| [![布局3 左侧保留流程，右侧展示所选对象的读数和趋势](references/hmi/L3-inspector.png)](references/hmi/L3-inspector.png) | [![布局4 两组流程按环节上下对齐，底部对比相同指标](references/hmi/L4-parallel.png)](references/hmi/L4-parallel.png) |
| **看全局，也查单机。** 点选设备后，右侧切换读数、趋势和事件，左侧流程保持原位。 | **比较两组运行差异。** 同一环节上下对齐，适合双线生产、并联机组或多通道监测。 |

### 配色参考

以 **6∶3∶1** 分配画布、信息面板和强调色。下图使用相同的示例界面，便于比较导航、选中对象和读数的层次。[配色说明](references/hmi/README.md#配色板)列出了每种颜色的 HEX 值、用途和状态色搭配。

| 配色1 · 雾蓝银白 | 配色2 · 海军蓝与琥珀 | 配色3 · 石墨冰蓝 |
| --- | --- | --- |
| [![配色1 浅色画布、白色面板与蓝色选中项](references/hmi/P1-mist.png)](references/hmi/P1-mist.png) | [![配色2 深蓝导航与琥珀色选中项](references/hmi/P2-amber.png)](references/hmi/P2-amber.png) | [![配色3 石墨色画布与冰蓝色选中项](references/hmi/P3-graphite.png)](references/hmi/P3-graphite.png) |
| 日常触屏总览。浅色底衬托设备，蓝色突出当前选择。 | 多工位切换。用深色侧栏固定导航，琥珀底配深色字。 | 低照度值守。用深色背景和浅色文字，冰蓝标出当前对象。 |

### 大屏参考

[大屏1 · 园区能碳监测](references/hmi/large-screen/README.md)采用配色3（石墨冰蓝），中央用 60% 的屏宽展示园区。左栏看供电与储能，右栏查告警与趋势，底栏核对设备状态。点击下图查看原图，或打开[布局与配色图](references/hmi/large-screen/S1-guide.png)查看尺寸、字号和色值。

[![大屏1 园区能碳监测，中央标出负荷超限的 3 号厂房，右侧显示对应的 L3 馈线](references/hmi/large-screen/S1-campus.png)](references/hmi/large-screen/S1-campus.png)

### 印机项目参考

制作柔版印刷机总览时，先确认印刷单元的排列方式。两张图分别展示横向串联与共用中心滚筒的画面组织方式。详见[印机设备参考](references/hmi/printing/README.md)。

| 案例1 · 机组式柔印机 | 案例2 · 卫星式柔印机 |
| --- | --- |
| [![机组式印刷线的收放卷、四色单元和套准读数](references/hmi/printing/E1-print.png)](references/hmi/printing/E1-print.png) | [![卫星印刷机的中心压印滚筒、八个色组和黏度趋势](references/hmi/printing/E2-drum.png)](references/hmi/printing/E2-drum.png) |
| **布局1 + 配色1**　沿走料方向排列印刷单元，张力和套准读数贴近对应设备，下方集中查看趋势与事件。 | **布局2 + 配色2**　围绕中心压印滚筒布置色组，编号和色名对应实际工位，下方按编号比较黏度。 |

[案例3 · 供水泵站](references/hmi/E3-water.png)和[案例4 · 物流分拣线](references/hmi/E4-sorting.png)展示了另外两种组合。示例读数仅用于排版，实际画面以项目工艺和接口为准。

## HMI 组件参考

提供 4 项可选的 [Vue 3 组件示例](references/hmi-common-components/README.md)，包括带屏幕输入法的 [HmiInput](references/hmi-common-components/hmi-input/README.md)、独立触屏键盘 HmiKeyboard、分段选择 HmiSegmented 和长按触发 HmiRepeatButton。

使用 HmiInput 时，将 `hmi-input/` 与完整的 `hmi-keyboard/` 并排复制。拼音引擎、基础字典和词组词库已内置，无需安装第三方键盘、配置补丁或另放词库。已有 Vue 3.5、antdv-next 和 @floating-ui/dom 的 Vite 项目可直接复用这些依赖。

示例基于 Vue 3，默认安装不包含源码。React 或其他 UI 库工程可参考其交互，并按实际技术栈迁移与验证。

安装排错见 [接入说明](docs/setup.md)；项目维护见 [维护文档](docs/contributing.md)；外部资源来源与许可见 [说明](THIRD-PARTY-NOTICES.md)。
