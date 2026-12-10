# Industrial Agent

面向自动化工程师的 AI 开发助手，根据真实工艺完成 HMI、RT 应用开发，以及相关服务集成与综合测试。支持在 WorkBuddy、GitHub Copilot、Codex 和 Claude Code 中使用。

- **HMI**：基于实际工艺深度设计画面、业务组件、操作交互与变量绑定。Vue 3 默认使用 antdv-next，React 默认使用 Ant Design（antd）；用户指定其他组件库时遵循其选择，已有工程优先沿用现有方案。
- **RT**：根据真实工艺使用 C／ST 开发控制逻辑、状态机、时序、联锁和故障恢复，沿用工程实际工具链。
- **配套服务**：网关、报警、用户、配方等模块服务默认开箱即用，助手按 workspace 中对应项目的 README 和现有接口接入 HMI／RT，默认不进行扩展开发。
- **测试**：覆盖 HMI／RT 及相关模块联合验证。

## 安装

在当前业务项目的 WorkBuddy、GitHub Copilot、Codex 或 Claude Code **Agent 聊天**中发送：

```text
请按照 https://github.com/LLLoneMa/industrial-agent 的安装说明安装 industrial-agent。
```

**无需手动选择安装方式或执行脚本。** Agent 识别宿主和实际工作区，检查路径与 Python 环境，安装并报告结果；目标有歧义时才询问。

- **普通项目**：在业务根目录安装一套对应宿主配置，不新增 workspace 文件夹。
- **VS Code／code-server 多根工作区（使用 GitHub Copilot）**：保留原 HMI、RT 布局，仅将业务根目录的 `.github` 作为 `industrial-agent` 加入当前工作区，并配置发现路径，不添加整个父目录。

有明确共同业务根时安装在那里；项目分散在不同路径时，使用明确选定的工作区专用配置目录，位置不明确时只询问一次。多根工作区没有唯一磁盘根目录，也不默认安装到第一个项目。

两种情况均只安装一套，后续增减子工程无需重装。远程 IDE 安装到远程业务目录。完成后在同一项目新建或刷新聊天，直接描述任务，**不需要每次初始化**；实际加载需在宿主新会话中确认。

### 安装位置

以下路径相对于业务根目录或工作区专用配置目录，只生成当前宿主所需配置；已有用户指令会保留。

| 宿主 | 助手入口 | 角色与技能 |
| --- | --- | --- |
| WorkBuddy | `.codebuddy/rules/industrial-assistant.md` | `.codebuddy/agents/`、`.codebuddy/skills/` |
| GitHub Copilot | `.github/copilot-instructions.md` | `.github/agents/`、`.github/skills/` |
| Codex | `AGENTS.md` | `.codex/agents/`、`.agents/skills/` |
| Claude Code | `CLAUDE.md` | `.claude/agents/`、`.claude/skills/` |

VS Code／code-server 多根工作区使用 GitHub Copilot 时的显示效果：

```text
engineering (Workspace)
├── hmi
├── realtime
└── industrial-agent    → 安装目录/.github
```

运行环境及记录保存在 `.industrial-agent/`。**业务 `docs/` 用于你的文档和补充资料，不存放助手安装资源；安装、更新和卸载均不会删除用户资料或覆盖业务文档。** 开发任务可按需读取和更新已授权的资料。

安装细节与排错见 [接入说明](docs/setup.md)。已有本地安装包时，可将提示词中的仓库地址替换为包的实际路径。

## 卸载

在原宿主聊天中发送：

```text
请按 industrial-agent 的卸载说明卸载助手，保留业务代码、docs、补充资料、用户配置及修改过的助手文件。
```

仅移除未修改的受管技能、角色和入口段落，不整目录删除 `.github` 等配置目录。详细范围见 [卸载说明](docs/setup.md#卸载与资料保留)。

## 准备项目资料

资料放在你的业务项目中，已有路径可直接说明，无需搬迁。

| 资料 | 推荐位置 |
| --- | --- |
| HMI 截图、配色及交互参考 | `<业务根目录>/docs/references/hmi/` |
| 工艺流程、设备说明、操作与报警要求 | `<业务根目录>/docs/references/process/` |

参考图片可按风格分文件夹，配简短说明指出希望采用的布局、配色或交互。有资料再创建目录，无需提前准备整套文档。可跨项目共享的 HMI 风格和通用工艺参考，也可分别放到助手库的 `references/hmi/`、`references/process/`。

## 开始使用

直接描述目标，例如：

- **HMI**：“帮我实现污水处理系统的 HMI，工艺资料在 docs/references/process，界面参考在 docs/references/hmi。沿用现有技术栈，完成设计、实现和测试。”
- **RT**：“根据工艺和 I/O 定义，实现自动运行顺序、超时报警与故障恢复，完成自测及控制代码审查。”
- **联合测试**：“验证 HMI／RT 的命令反馈、断线恢复和报警链路，给出证据及未验证项。”
- **只做方案**：“先设计 HMI 信息架构和主要画面，不修改代码，列出工艺未知项。”

助手会按任务需要读取整个业务 workspace 中相关的 HMI、RT 和服务工程，不局限当前子目录。缺少技能时会显示安装进度，完成后继续任务；缺少工艺、变量或环境时会说明受阻部分。跨工程读取遵守权限与工程规则，修改按本次授权执行；演示和软件测试不替代真实设备验收。

workspace 中有多套 HMI／RT 时，建议说明项目名或路径，例如：“为 water-hmi 增加水泵画面，对应 RT 是 water-rt”。助手会核实工程关联，修改前说明范围；无法唯一确定目标时才询问，不默认修改第一个项目。

## 四个角色

| 角色 | 职责 |
| --- | --- |
| [工艺与需求负责人](agents/process-requirements-lead.md) | 整理真实工艺、IT／OT 需求、操作流程和验收条件 |
| [IT 工程师](agents/it-engineer.md) | 负责非实时应用，核心是 HMI 深度设计与实现，按配套项目 README 接入已有服务 |
| [OT 工程师](agents/ot-engineer.md) | 根据真实工艺深度开发 C／ST RT 应用，完成控制逻辑、联锁和恢复 |
| [测试工程师](agents/test-engineer.md) | 组织各模块、接口、HMI／RT 联合及回归测试，核对实际证据 |

助手按任务规模安排这些职责，小修改直接处理，无需你逐个指定角色。

## HMI 组件参考

提供 4 项可选的 [组件封装示例](references/hmi-common-components/README.md)：HmiInput（输入确认）、HmiKeyboard（触屏键盘）、HmiSegmented（分段选择）、HmiRepeatButton（长按触发），各附使用及依赖说明。

示例基于 Vue 3，默认安装不包含源码。React 或其他 UI 库工程可参考其交互，并按实际技术栈迁移与验证。

安装排错见 [接入说明](docs/setup.md)；项目维护见 [维护文档](docs/contributing.md)；外部资源来源与许可见 [说明](THIRD-PARTY-NOTICES.md)。
