# Industrial Agent

面向自动化工程师的 AI 开发助手，根据真实工艺完成 HMI、RT 应用开发，以及相关服务集成与综合测试。支持在 WorkBuddy、GitHub Copilot、Codex 和 Claude Code 中使用。

[安装](#安装与卸载) · [接入](#首次接入基础-demo) · [资料](#准备项目资料) · [示例](#开始使用) · [设计](#设计技能) · [参考图](#大屏与-hmi-参考图) · [组件](#hmi-组件参考)

- **HMI**　按实际工艺设计画面、业务组件和触屏交互，完成变量绑定。
- **RT**　用 C／ST 开发控制逻辑、状态机、时序、联锁和故障恢复，沿用项目工具链。
- **配套服务**　优先复用网关、报警、用户和配方接口。需要跨项目修改时，先核对影响范围。
- **测试**　核对方案、界面、交互和控制逻辑，执行工程检查与相关模块的联合验证。
- **工程理解与资料**　首次生成前核实工程和资料，将业务规则保存在业务根的 `.industrial-agent/references/`；开发完成后更新受影响的工程说明。

自动流程涵盖开发和隔离仿真，不执行真实设备部署、设备重启或现场验证。

&nbsp;

## 安装与卸载

### 安装核心插件

从维护者提供的发布目录取得当前宿主的 industrial-agent 核心 ZIP，核对对应的 SHA256SUMS 后解压。安装时只需要这一个包。开发仓库包含各行业源码，直接克隆会下载全部模板。客户应选择核心包或单独的核心发布仓库。

### 在线 VS Code 使用 Cline

使用 [Cline 工作区技能接入说明](docs/cline.md) 和独立的 `industrial-agent-cline.zip`。Cline 会话通过 Skills 加载统一入口。该路径与下方 Copilot 插件注册分开验证。

### 安装到 GitHub Copilot

在支持 Agent Plugins 的 VS Code／code-server 中，打开 **Agent Customizations → Plugins → Workspace → +**，选择解压后的 `plugin/` 目录。在线 IDE 使用服务端可访问的目录。

按提示确认安装，检查 **industrial-agent** 已启用（一个主入口、四个内部角色及 14 个通用 Skill），新建会话后，在 Agent 选择器中选择 **industrial-agent（主入口）**，直接描述任务；四个内部角色无需手动选择。

个人安装可以选择 **User → `+`**。即使 workspace 有多个根目录，也只需安装一套。

找不到入口时，在命令面板搜索 `Chat: Open Customizations`，并检查 IDE 和 Copilot 是否支持插件。

### 桌面Agent客户端

可以把这段话复制到对应客户端的 Agent 聊天中。

```text
请用我提供的当前宿主核心包安装 industrial-agent，先核对发布摘要，安装时不下载行业模板。
```

也可以从客户端的插件入口安装。

| 客户端 | 安装方式 |
| --- | --- |
| Codex／ChatGPT | 在支持本地或仓库插件来源的客户端中，从 Plugins 添加来源并确认安装。使用 Codex 时也要核对项目角色是否可用。 |
| WorkBuddy | 在原生插件页面添加对应插件包或本地市场。 |
| Claude Code | 在插件管理器中添加本地市场，安装 Claude Code 对应包。 |

按客户端提示确认安装，核对插件已启用且可调用。详细步骤与排错见 [安装与验收](docs/setup.md)。

### 卸载或停用

在 Copilot 的 **Agent Customizations → Plugins** 中打开 **industrial-agent**，选择 **Uninstall**。如需临时停用，关闭插件开关即可。其他客户端使用原插件管理器。操作后新建会话。

卸载保留业务代码、`docs/` 及用户资料，无需手动删除 `.github` 等目录。

&nbsp;

## 行业模板如何取得

客户直接说“生成一个凹版印刷项目”或“做一个园区三维示范”即可。Agent 根据需求和工程资料识别目标，只取相应的行业包。没有指定版本时优先复用工程已采用的版本，新工程使用受信清单的首选版本。相同版本和摘要命中缓存后可离线使用。安装、问答、改文案等不使用模板的任务不会触发下载。

完整项目按行业获取，当前有凹印、污水处理、转运和园区四个包。凹印支持七个独立模块，例如“做一个凹印套准监测页面”只取套准监测。只说“印刷机”且工程没有明确工艺时，Agent 会先核实。公开来源启用后，任何人都能下载已发布模板，无需登录或提供令牌。客户从 Plugins 安装一次核心，兼容模板通过独立的签名索引更新。本源码尚未指定正式地址和验签公钥，可使用离线目录。工程资料和客户修改保留在本地。模板更新不会自动覆盖已有项目。详见[资源获取规则](references/industry-planning.md)和[维护步骤](docs/contributing.md#外置行业资源维护)。

## 首次接入基础 Demo

支持在匹配的 Vue、C 和 Python 基础 Demo 内[接入凹印仿真](references/gravure-integration.md)。完整接入生成本机仿真与 Linux x64 厂商仿真入口。云端可在独立副本验证 Vue 组件、ServiceCom 与 RT 的命令和回读，生产接口需另按设备资料核对。

在 IDE Plugins 安装一套助手并打开基础 Demo 后，可以直接说“给我生成一个凹版印刷项目”。首次业务开发会自动接入工程。如果只想先梳理工程，可以使用下面的请求。

```text
请调用 industrial-agent，为当前业务工程完成首次接入。
先了解每个实际项目，再梳理它们的接口、数据流和影响关系。
在业务根的 .industrial-agent/docs/ 整理工程总览与各项目说明，链接现有资料，完成后运行工程预检。
核实 OD、编译和仿真工具的实际入口，本次只接入方法，不运行设备。
```

首次接入时，助手梳理全部实际项目、接口和数据流，生成工程总览与各项目说明，并记录 OD 导出、编译和仿真工具的入口。需要宿主确认或工具无法自动调用时，助手会说明具体操作，完成后再核对结果。

插件安装、工程接入和 Demo 运行验证是三个独立步骤。**已有接入记录时，可以直接提开发任务。** 助手会自动更新受影响的工程说明。

只想更新一项功能时可以说“只升级套准历史，保留六色机型和企业主题”。已登记原版的独立套准历史组件支持[差异比较、验收与恢复](references/industry-planning.md#选择性升级与恢复)。客户修改与新版冲突时，Agent 会先保留现状并指出需要核实的部分。

**升级由你发起。** 指定新版来源并要求升级。助手保留工程资料和本地修改，遇到改过的 Skill 会先比较差异。详见 [工程接入规则](references/engineering-onboarding.md)。

&nbsp;

## 准备项目资料

### 资料放置原则

**已有资料保留在原处，无需搬到助手安装目录。** 可按任务直接指定工艺说明、图纸、点位表、操作手册和界面参考的位置。安装时会为已确定的业务工程复用或创建 `documentation/`，已有 `docs/` 等目录中的资料也可以继续使用。

下面区分业务工程的资料原件与助手自带的通用资料。左图以一个 `Demo/` 为例；这种区分同样适用于单根和多根 workspace。助手的实际安装位置由客户端决定，只需安装一套。

| 用户提供的业务工程 | 助手自带的通用资料 |
| :--- | :--- |
| [![Demo 下的 hmi、realtime 和 docs 目录，docs 存放工艺说明、点位表、图纸和界面参考](docs/assets/business-project.svg)](docs/assets/business-project.svg) | [![industrial-agent 的助手角色、开发技能和通用参考，包括 HMI、RT、测试规范与界面图集](docs/assets/industrial-agent.svg)](docs/assets/industrial-agent.svg) |
| 本例用 `Demo/docs/` 存放原件。HMI 和 RT 的专属资料可放在各自项目下。 | 助手会按需查阅 [HMI 设计规范](references/hmi.md)、[RT 开发指南](references/rt.md)、[测试方法](references/testing.md)和[大屏与 HMI 图集](references/hmi/gallery.md)。 |

首次接入或开发时，助手在已确认业务根的 `.industrial-agent/` 维护 `project.json`、`docs/` 和 `references/`，仅安装不建档。知识库默认由 Git 忽略，团队可选择共享经过审核的知识文件。移动或复制后需核对资料适用性。多根 workspace 先明确各项目归属和可访问路径，不按显示名称或首个文件夹推定。

| 位置 | 保存内容 |
| --- | --- |
| 业务工程或明确指定的共用资料目录 | 你提供的资料原件，保留原有结构 |
| `.industrial-agent/docs/` | 工程总览和各项目说明 |
| `.industrial-agent/references/` | 从资料中提取的业务规则及来源，供开发时按需查阅 |

### 单根 workspace

打开一个业务根目录，其中包含 HMI、RT 等子项目。共用资料可放在业务根的 `docs/` 或 `documentation/`，专属资料放在对应子项目中。以下示例与上方左图对应：

```text
Demo/                          ← workspace 的业务根
├── docs/                      ← 共用工艺、点位表和界面参考
├── hmi/
│   └── docs/                  ← HMI 专属资料，可选
└── realtime/
    └── docs/                  ← RT 专属资料，可选
```

> 请读取 `Demo/docs/` 中的工艺说明和界面参考，为 `Demo/hmi` 开发操作画面。对应的控制工程是 `Demo/realtime`，其专属控制资料在 `Demo/realtime/docs/`。

### 多根 workspace

HMI、RT 可以位于不同磁盘路径，各自的专属资料保留在各自工程中。共用资料可作为独立文件夹加入同一 workspace，无需集中搬迁。确保宿主允许访问这些目录。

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

> 请为 `hmi-project` 开发操作画面。对应的 RT 是 `rt-project`，共用工艺和点位资料在 `/shared/project-materials/docs/`；界面参考在 `/projects/hmi-project/docs/`，控制流程在 `/control/rt-project/docs/`。

任务中明确目标 HMI、对应 RT 和共用资料的实际路径，避免混用不同工程的资料。多根 workspace 仍只安装一套助手，无需为每个根重复安装，也无需把业务父目录加入 workspace。使用远程 VS Code 或 code-server 时，路径指向远程服务器或容器。

**助手在首次生成前和后续相关任务开始时检查资料变化**，按需读取目录及子目录。遇到工程归属不清时先核实，无法解析时说明缺失的工具或建议的导出格式。

工程总览链接到项目说明和业务参考。工艺与方案工程师维护设备及参数含义，前端按任务查阅。升级和卸载均保留资料原件与工程知识库。

&nbsp;

## 开始使用

在 Copilot 中直接选择 **industrial-agent**。其他客户端可在提示词前加“请调用 industrial-agent”。无需先说“初始化”或分别启动内部角色。

选择符合任务的示例，把项目名、路径和工艺换成实际内容。

### 触屏 HMI

```text
请根据 docs 中的污水处理工艺说明，为 hmi 绘制并实现一套 1920×1080 的触屏 HMI 界面。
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

&nbsp;

## 一个主入口，四个内部角色

| 入口／角色 | 职责 |
| --- | --- |
| **[industrial-agent（主入口）](agents/industrial-agent.md)** | 接收用户目标，识别工程与任务范围，直接处理小修改；复杂任务按需协调内部角色，核对产物与验证证据，统一交付结果和未验证项 |
| [工艺与方案工程师](agents/process-requirements-lead.md) | 梳理真实工艺、IT／OT 需求、功能方案、操作流程和验收条件 |
| [IT 工程师](agents/it-engineer.md) | 负责非实时应用，核心是 HMI 深度设计与实现，按配套项目 README 接入已有服务 |
| [OT 工程师](agents/ot-engineer.md) | 根据真实工艺深度开发 C／ST RT 应用，完成控制逻辑、联锁和恢复 |
| [测试工程师](agents/test-engineer.md) | 负责各类交付验收，覆盖 HMI 独立界面／交互／功能、RT、服务接入及联合回归，核对实际证据 |

Copilot 的 Agent 选择器只展示主入口。插件管理页可能列出 5 个定义，主入口会根据任务选择角色和技能，无需手动切换。

- **局部调整**　直接修改文案、样式或布局，检查受影响的部分。
- **新增功能**　查阅相关工艺与接口。涉及命令、权限、联锁或共享契约时，核对控制语义和跨端影响。
- **整套应用**　规划工艺、设计、实现与综合验证。

修改 RT 后，助手会重新编译，向实际使用映射的项目同步变更，并按任务需要运行隔离仿真。工具无法自动调用时，助手会说明需要协助的步骤。

助手按宿主权限读取相关 HMI、RT 和服务工程，修改前说明范围，按授权执行。缺少技能时会显示安装进度，资料、变量或环境不足时会说明受阻部分。演示和软件测试不能替代真实设备验收。

&nbsp;

## 设计技能

HMI 支持工艺总览、设备详情、调试维护、参数、报警、趋势、配方作业和生产／质量看板。

插件内置 `frontend-design`、`ui-ux-pro-max` 和 `emil-design-eng`，按页面设计、UI／UX 方案和交互细节选用。

技能来源优先采用你指定的版本，其次复用宿主已安装的适用版本，最后使用插件内置副本。插件不会覆盖、升级或卸载你自行安装的技能。

### UI 设计原则

工艺总览把主要显示区域留给工艺流程，用 2D、2.5D 或 3D 画面呈现物料走向、设备状态和异常位置。排版前先确认实际操作视口，再确定字号、颜色和间距。

#### 全局样式：字号、颜色、间距

**优先遵循用户要求和项目已有的设计规范，未约定的部分采用以下默认值。** HMI 沿用项目初始化时选定的样式语言，在 `index.scss`、`index.less` 或 `index.css` 等全局入口统一管理[样式变量](references/hmi/index.css)。页面和组件共用字号、颜色、间距、触控尺寸、图标、圆角、边框、焦点和动效。

| 文字用途 | 默认字号 |
| --- | ---: |
| 辅助文字 | 14px |
| 正文 | 16px |
| 输入与主要操作 | 18px |
| 标题 | 24px |
| 关键读数 | 28px |

<!-- hmi-palette:start -->

**配色1 · 雾蓝银白（默认）**　画布 ![](references/hmi/swatches/EFF3F7.svg) `#EFF3F7`　面板 ![](references/hmi/swatches/FFFFFF.svg) `#FFFFFF`　主操作 ![](references/hmi/swatches/285EAB.svg) `#285EAB`

<!-- hmi-palette:end -->

新界面默认使用浅色主题，画布、面板和强调色的面积比例可参考 **6∶3∶1**。面板默认留 16px 内边距，相邻面板间隔 12px，独立按钮间隔至少 8px。

[全局样式说明](references/hmi.md#全局样式字号颜色间距)列出三套主题的色块、HEX 值和 CSS 变量。[离线预览](references/hmi/preview.html)可切换主题、比较字号与间距并复制色值。

### UX 设计原则

**交互保持克制，非必要不新增。** HMI 和大屏优先展示工艺与状态。[交互反馈](references/hmi.md#ux-设计原则)尽量就地呈现，例如选中工位时突出对应编号，输入越界时在字段旁提示允许范围。保留必要的操作确认和报警提示。

&nbsp;

## 大屏与 HMI 参考图

同一条晶圆清洗线，大屏放大水中的载篮 C-07，分两行展示载篮和漂洗水的流向。触屏通过透明槽体展示两级漂洗，方便核对当前槽的剩余时间、水温和电导率。

| 大屏12 · 晶圆清洗转运 | 触屏 HMI 案例25 · 整篮晶圆清洗 |
| :---: | :---: |
| [![载篮沿清洗线前进，漂洗水逆向流动](references/hmi/large-screen/S12-wafer-transfer.webp)](references/hmi/large-screen/S12-wafer-transfer.webp) | [![选中二级漂洗槽，查看剩余时间、水温和电导率](references/hmi/styles/basket-3d.webp)](references/hmi/styles/basket-3d.webp) |

**[查看更多 · 大屏与 HMI 完整图集](references/hmi/gallery.md)**　16 套大屏、29 个触屏案例及配套布局和配色。

想比较不同画法，可以[对照同一条检测环线的 2D、2.5D 和 3D 画面](references/hmi/gallery.md#同一工艺的三种画法)。

&nbsp;

## HMI 组件参考

优先沿用项目已有的组件库，或按用户指定的方案开发。Vue 3 新项目默认使用 antdv-next，React 默认使用 Ant Design（antd）。

提供 4 项可选的 [Vue 3 组件示例](references/hmi-common-components/README.md)，包括带屏幕输入法的 [HmiInput](references/hmi-common-components/hmi-input/README.md)、独立触屏键盘 HmiKeyboard、分段选择 HmiSegmented 和长按触发 HmiRepeatButton。

使用 HmiInput 时，将 `hmi-input/` 与完整的 `hmi-keyboard/` 并排复制。拼音引擎、基础字典和词组词库已内置，无需安装第三方键盘、配置补丁或另放词库。已有 Vue 3.5、antdv-next 和 @floating-ui/dom 的 Vite 项目可直接复用这些依赖。

示例基于 Vue 3，默认安装不包含源码。React 或其他 UI 库工程可参考其交互，并按实际技术栈迁移与验证。

---

[安装与排错](docs/setup.md) · [项目维护](docs/contributing.md) · [外部资源与许可](THIRD-PARTY-NOTICES.md) · [回到顶部](#industrial-agent)

## TODO

- [ ] 完善工程资料管理：支持只读检索与出处追溯、已有及自定义资料目录复用和跨会话登记，核对访问权限、保留原件，并完成各宿主打包与验证。
