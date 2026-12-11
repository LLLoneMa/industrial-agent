# Industrial Agent

面向自动化工程师的 AI 开发助手，根据真实工艺完成 HMI、RT 应用开发，以及相关服务集成与综合测试。支持在 WorkBuddy、GitHub Copilot、Codex 和 Claude Code 中使用。

- **HMI**：基于实际工艺深度设计画面、业务组件、操作交互与变量绑定。Vue 3 默认使用 antdv-next，React 默认使用 Ant Design（antd）；用户指定其他组件库时遵循其选择，已有工程优先沿用现有方案。
- **RT**：根据真实工艺使用 C／ST 开发控制逻辑、状态机、时序、联锁和故障恢复，沿用工程实际工具链。
- **配套服务**：网关、报警、用户、配方等模块服务默认开箱即用，助手按 workspace 中对应项目的 README 和现有接口接入 HMI／RT，默认不进行扩展开发。
- **测试**：覆盖方案符合性、HMI 界面与交互、功能与工程检查、RT 控制逻辑，以及相关模块联合验证。

## 安装：IDE 中的 GitHub Copilot

在支持 Agent Plugins 的 VS Code／code-server 中，打开 **Agent Customizations → Plugins → Workspace → `+`**，输入：

```text
https://github.com/LLLoneMa/industrial-agent
```

按提示确认安装，检查 **industrial-agent** 已启用（一个主入口、四个内部角色及 14 个 Skill），新建会话后，在 Agent 选择器中选择 **industrial-agent（主入口）**，直接描述任务；四个内部角色无需手动选择。也可选择 **User → `+`** 安装供个人使用；多根 workspace 无需逐项目安装。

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

## 准备项目资料

**把资料放在实际业务 workspace 中相关项目的 `docs/` 及任意子目录。** 安装插件后，你可以随时补充图纸、点位 Excel、工艺说明、操作手册、HMI 截图和界面风格参考，无需重新安装或打包进插件。已有资料在其他位置时，直接在聊天中指定路径即可。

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

助手在任务执行时按需递归查找相关 `docs/`，核实资料所属工程；多套 HMI／RT 目标不明确时会先询问。各种类型的文件均可作为参考，遇到无法解析的格式时会说明缺失工具或建议的导出格式。读取范围受宿主权限限制，VS Code／code-server 远程窗口中的路径指远程服务器或容器内路径。

**业务资料保存在你的工程中。** 插件的 `references/` 保存通用开发方法；安装、更新和卸载会保留业务代码、`docs/` 和补充资料。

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

## 设计技能

插件内置 frontend-design、ui-ux-pro-max 和 emil-design-eng，按页面设计、UI／UX 方案和交互细节需要选用，不会每次全部读取。你已在宿主安装适用的同名技能时，助手优先复用；你明确指定的来源优先。插件保留备用副本，不覆盖或升级你的技能，卸载也不会移除用户自行安装的副本。

## HMI 组件参考

提供 4 项可选的 [组件封装示例](references/hmi-common-components/README.md)：HmiInput（输入确认）、HmiKeyboard（触屏键盘）、HmiSegmented（分段选择）、HmiRepeatButton（长按触发），各附使用及依赖说明。

示例基于 Vue 3，默认安装不包含源码。React 或其他 UI 库工程可参考其交互，并按实际技术栈迁移与验证。

安装排错见 [接入说明](docs/setup.md)；项目维护见 [维护文档](docs/contributing.md)；外部资源来源与许可见 [说明](THIRD-PARTY-NOTICES.md)。
